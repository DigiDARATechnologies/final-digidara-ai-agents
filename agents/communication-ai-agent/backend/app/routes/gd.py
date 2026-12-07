import base64
import json
from datetime import datetime
from io import BytesIO

from flask import Blueprint, current_app, jsonify, request, send_file
from flask_jwt_extended import get_jwt_identity, jwt_required
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..extensions import db, limiter
from ..models import GdSession, GdTurn, User
from ..services import gd_report, groq_gd
from ..services.groq_common import ALLOWED_DIFFICULTIES
from ..utils.score_utils import to_score10

gd_bp = Blueprint("gd", __name__)

DEFAULT_TOTAL_ROUNDS = 3
MIN_TOTAL_ROUNDS = 2
MAX_TOTAL_ROUNDS = 5
MAX_SUBMISSION_ID_LEN = 64


def _api_error(message, error_code, status=400):
    return jsonify({"success": False, "message": message, "error_code": error_code}), status


def _validate_difficulty(raw_value):
    if raw_value is None or raw_value == "":
        return "medium", None
    value = str(raw_value).strip().lower()
    if value == "beginner":
        return "easy", None
    if value not in ALLOWED_DIFFICULTIES:
        return None, _api_error("difficulty must be easy, medium or hard.", "INVALID_DIFFICULTY")
    return value, None


def _next_sequence_order(session_id: int) -> int:
    last_turn = (
        GdTurn.query.filter_by(session_id=session_id)
        .order_by(GdTurn.sequence_order.desc())
        .first()
    )
    return (last_turn.sequence_order + 1) if last_turn else 1


def _finalize_gd_session(session: GdSession, ended_by_user: bool = False) -> dict:
    turns = list(
        GdTurn.query.filter_by(session_id=session.id)
        .order_by(GdTurn.sequence_order.asc())
        .all()
    )
    human_turns = [t for t in turns if t.speaker == "human" and str(t.content or "").strip()]
    session.human_turns_count = len(human_turns)
    session.ended_by_user = bool(ended_by_user)
    session.completed_at = datetime.utcnow()

    evaluation = gd_report.evaluate_gd_human_performance(
        topic_title=session.topic_title,
        topic_description=session.topic_description,
        difficulty=session.difficulty,
        turns=turns,
        ended_by_user=ended_by_user,
    )
    session.status = evaluation["status"]

    scores = evaluation.get("scores") or {}
    session.grammar_score = scores.get("grammar")
    session.vocabulary_score = scores.get("vocabulary")
    session.fluency_score = scores.get("fluency")
    session.clarity_score = scores.get("clarity")
    session.relevance_score = scores.get("relevance")
    session.logical_thinking_score = scores.get("logical_thinking")
    session.confidence_score = scores.get("confidence")
    session.overall_score = scores.get("overall")

    session.summary_feedback = evaluation.get("summary_feedback")
    session.strengths_json = json.dumps(evaluation.get("strengths") or [])
    session.weaknesses_json = json.dumps(evaluation.get("weaknesses") or [])
    session.common_mistakes_json = json.dumps(evaluation.get("common_mistakes") or [])
    session.recommendation = evaluation.get("recommendation")
    return evaluation


def _summary_payload(session: GdSession, evaluation: dict | None = None) -> dict:
    detail = session.to_detail_dict()
    scores_100 = None
    if session.human_turns_count and session.overall_score is not None:
        scores_100 = {
            metric: int(round(float(val)))
            for metric, val in (
                ("overall", session.overall_score),
                ("grammar", session.grammar_score),
                ("vocabulary", session.vocabulary_score),
                ("fluency", session.fluency_score),
                ("clarity", session.clarity_score),
                ("relevance", session.relevance_score),
                ("logical_thinking", session.logical_thinking_score),
                ("confidence", session.confidence_score),
            )
            if val is not None
        }
    return {
        **detail,
        "has_evaluation": bool(evaluation.get("has_evaluation")) if evaluation else bool(session.human_turns_count),
        "evaluation_available": bool(evaluation.get("evaluation_available")) if evaluation else (session.overall_score is not None),
        "is_partial": bool(evaluation.get("is_partial")) if evaluation else (session.status == "early_ended"),
        "scores_100": scores_100,
    }


@gd_bp.get("/topics")
@jwt_required()
def list_topics():
    difficulty, err = _validate_difficulty(request.args.get("difficulty"))
    if err:
        return err
    include_ai = str(request.args.get("include_ai", "true")).strip().lower() not in {"0", "false", "no"}
    if include_ai:
        topics = groq_gd.generate_gd_topics(difficulty=difficulty, count=3, include_predefined=True)
    else:
        topics = groq_gd.get_predefined_gd_topics(difficulty=difficulty)
    return jsonify({
        "success": True,
        "difficulty": difficulty,
        "topics": topics,
    })


@gd_bp.post("/start")
@limiter.limit("12 per minute")
@jwt_required()
def start_gd_session():
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}

    difficulty, err = _validate_difficulty(data.get("difficulty"))
    if err:
        return err

    topic_title = str(data.get("topic_title") or "").strip()
    topic_description = str(data.get("topic_description") or "").strip() or None
    topic_source = str(data.get("topic_source") or "predefined").strip().lower()
    if topic_source not in {"predefined", "ai", "custom"}:
        topic_source = "predefined"

    if not topic_title:
        predefined = groq_gd.get_predefined_gd_topics(difficulty=difficulty)
        topic_title = predefined[0]["title"]
        topic_description = predefined[0]["description"]
        topic_source = "predefined"
    elif len(topic_title) > 200:
        return _api_error("topic_title must be 200 characters or fewer.", "INVALID_TOPIC")
    if topic_description and len(topic_description) > 500:
        return _api_error("topic_description must be 500 characters or fewer.", "INVALID_TOPIC")

    try:
        total_rounds = int(data.get("total_rounds") or DEFAULT_TOTAL_ROUNDS)
    except (TypeError, ValueError):
        return _api_error("total_rounds must be an integer.", "INVALID_ROUNDS")
    if total_rounds < MIN_TOTAL_ROUNDS or total_rounds > MAX_TOTAL_ROUNDS:
        return _api_error(
            f"total_rounds must be between {MIN_TOTAL_ROUNDS} and {MAX_TOTAL_ROUNDS}.",
            "INVALID_ROUNDS",
        )

    try:
        # Preserve older in-progress GD sessions safely as incomplete instead of deleting.
        stale_sessions = GdSession.query.filter_by(user_id=user_id, status="in_progress").all()
        for active in stale_sessions:
            active.status = "incomplete"
            active.completed_at = datetime.utcnow()

        session = GdSession(
            user_id=user_id,
            topic_title=topic_title,
            topic_description=topic_description,
            topic_source=topic_source,
            difficulty=difficulty,
            total_rounds=total_rounds,
            current_round=1,
            status="in_progress",
            ended_by_user=False,
            human_turns_count=0,
        )
        db.session.add(session)
        db.session.flush()

        agent1_text = groq_gd.generate_gd_agent1_turn(
            topic_title=session.topic_title,
            topic_description=session.topic_description,
            difficulty=session.difficulty,
            round_number=1,
            total_rounds=session.total_rounds,
            history_turns=[],
        )
        t1 = GdTurn(
            session_id=session.id,
            round_number=1,
            sequence_order=1,
            speaker="agent_1",
            content=agent1_text,
        )
        db.session.add(t1)
        db.session.flush()

        agent2_text = groq_gd.generate_gd_agent2_turn(
            topic_title=session.topic_title,
            topic_description=session.topic_description,
            difficulty=session.difficulty,
            round_number=1,
            total_rounds=session.total_rounds,
            history_turns=[t1],
        )
        t2 = GdTurn(
            session_id=session.id,
            round_number=1,
            sequence_order=2,
            speaker="agent_2",
            content=agent2_text,
        )
        db.session.add(t2)
        db.session.commit()
    except SQLAlchemyError as exc:
        db.session.rollback()
        current_app.logger.exception("Failed to start GD session: %s", exc)
        return _api_error("Could not start Group Discussion session.", "GD_START_FAILED", 500)

    return jsonify({
        "success": True,
        "session_id": session.id,
        "session": session.to_summary_dict(),
        "current_round": session.current_round,
        "total_rounds": session.total_rounds,
        "turns": [t1.to_dict(), t2.to_dict()],
    }), 201


@gd_bp.post("/respond")
@limiter.limit("30 per minute")
@jwt_required()
def respond_gd():
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}

    session_id = data.get("session_id")
    if not session_id:
        return _api_error("session_id is required.", "MISSING_SESSION_ID")

    answer = str(data.get("answer") or "").strip()
    if not answer:
        return _api_error("Please enter or speak your response before submitting.", "EMPTY_ANSWER")
    if len(answer) > 5000:
        return _api_error("Response is too long. Please keep it under 5000 characters.", "ANSWER_TOO_LONG")

    raw_submission_id = data.get("submission_id")
    submission_id = str(raw_submission_id).strip() if raw_submission_id is not None else ""
    if len(submission_id) > MAX_SUBMISSION_ID_LEN:
        return _api_error(
            f"submission_id must be at most {MAX_SUBMISSION_ID_LEN} characters.",
            "INVALID_SUBMISSION_ID",
        )
    submission_id = submission_id or None

    session = (
        GdSession.query.filter_by(id=session_id, user_id=user_id)
        .with_for_update()
        .first_or_404()
    )

    if submission_id:
        existing_turn = GdTurn.query.filter_by(
            session_id=session.id,
            submission_id=submission_id,
        ).first()
        if existing_turn:
            if existing_turn.submission_response_json:
                try:
                    return jsonify(json.loads(existing_turn.submission_response_json))
                except json.JSONDecodeError:
                    pass
            return _api_error("This submission has already been processed.", "DUPLICATE_SUBMISSION", 409)

    if session.status != "in_progress":
        return jsonify({
            "success": False,
            "message": "This Group Discussion session has already ended.",
            "error_code": "SESSION_ALREADY_ENDED",
            "status": session.status,
            "summary": _summary_payload(session),
        }), 409

    try:
        seq = _next_sequence_order(session.id)
        human_turn = GdTurn(
            session_id=session.id,
            round_number=session.current_round,
            sequence_order=seq,
            speaker="human",
            content=answer,
            submission_id=submission_id,
        )
        db.session.add(human_turn)
        db.session.flush()
        session.human_turns_count = (session.human_turns_count or 0) + 1

        new_turns = [human_turn]
        if session.current_round >= session.total_rounds:
            evaluation = _finalize_gd_session(session, ended_by_user=False)
            payload = {
                "success": True,
                "done": True,
                "session_id": session.id,
                "status": session.status,
                "current_round": session.current_round,
                "total_rounds": session.total_rounds,
                "new_turns": [t.to_dict() for t in new_turns],
                "summary": _summary_payload(session, evaluation),
            }
        else:
            session.current_round += 1
            prior_turns = list(
                GdTurn.query.filter_by(session_id=session.id)
                .order_by(GdTurn.sequence_order.asc())
                .all()
            )
            agent1_text = groq_gd.generate_gd_agent1_turn(
                topic_title=session.topic_title,
                topic_description=session.topic_description,
                difficulty=session.difficulty,
                round_number=session.current_round,
                total_rounds=session.total_rounds,
                history_turns=prior_turns,
            )
            t1 = GdTurn(
                session_id=session.id,
                round_number=session.current_round,
                sequence_order=seq + 1,
                speaker="agent_1",
                content=agent1_text,
            )
            db.session.add(t1)
            db.session.flush()

            agent2_text = groq_gd.generate_gd_agent2_turn(
                topic_title=session.topic_title,
                topic_description=session.topic_description,
                difficulty=session.difficulty,
                round_number=session.current_round,
                total_rounds=session.total_rounds,
                history_turns=prior_turns + [t1],
            )
            t2 = GdTurn(
                session_id=session.id,
                round_number=session.current_round,
                sequence_order=seq + 2,
                speaker="agent_2",
                content=agent2_text,
            )
            db.session.add(t2)
            new_turns.extend([t1, t2])
            payload = {
                "success": True,
                "done": False,
                "session_id": session.id,
                "status": session.status,
                "current_round": session.current_round,
                "total_rounds": session.total_rounds,
                "new_turns": [t.to_dict() for t in new_turns],
            }

        human_turn.submission_response_json = json.dumps(payload)
        db.session.commit()
        return jsonify(payload)
    except IntegrityError:
        db.session.rollback()
        if submission_id:
            existing_turn = GdTurn.query.filter_by(
                session_id=session.id,
                submission_id=submission_id,
            ).first()
            if existing_turn and existing_turn.submission_response_json:
                try:
                    return jsonify(json.loads(existing_turn.submission_response_json))
                except json.JSONDecodeError:
                    pass
        return _api_error("Duplicate or concurrent submission detected.", "DUPLICATE_SUBMISSION", 409)
    except SQLAlchemyError as exc:
        db.session.rollback()
        current_app.logger.exception("Failed to process GD turn: %s", exc)
        return _api_error("Could not process your Group Discussion turn.", "GD_RESPOND_FAILED", 500)


@gd_bp.post("/end")
@jwt_required()
def end_gd_session():
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    session_id = data.get("session_id")
    if not session_id:
        return _api_error("session_id is required.", "MISSING_SESSION_ID")

    session = (
        GdSession.query.filter_by(id=session_id, user_id=user_id)
        .with_for_update()
        .first_or_404()
    )
    if session.status in {"completed", "early_ended", "incomplete"} and session.completed_at:
        return jsonify({
            "success": True,
            "done": True,
            "session_id": session.id,
            "status": session.status,
            "summary": _summary_payload(session),
        })

    try:
        evaluation = _finalize_gd_session(session, ended_by_user=True)
        db.session.commit()
    except SQLAlchemyError as exc:
        db.session.rollback()
        current_app.logger.exception("Failed to end GD session: %s", exc)
        return _api_error("Could not finalize Group Discussion session.", "GD_END_FAILED", 500)

    return jsonify({
        "success": True,
        "done": True,
        "session_id": session.id,
        "status": session.status,
        "summary": _summary_payload(session, evaluation),
    })


@gd_bp.get("/session/<int:session_id>")
@jwt_required()
def get_gd_session(session_id):
    user_id = int(get_jwt_identity())
    session = GdSession.query.filter_by(id=session_id, user_id=user_id).first_or_404()
    return jsonify({
        "success": True,
        "session": _summary_payload(session),
    })


@gd_bp.get("/report/<int:session_id>/pdf")
@jwt_required()
def download_gd_report_pdf(session_id):
    user_id = int(get_jwt_identity())
    session = GdSession.query.filter_by(id=session_id, user_id=user_id).first_or_404()
    user = db.session.get(User, user_id)
    learner_name = user.name if user and user.name else "Learner"
    try:
        pdf_bytes = gd_report.generate_gd_report_pdf(session, learner_name=learner_name)
    except Exception as exc:
        current_app.logger.exception("Failed to generate GD report PDF: %s", exc)
        return _api_error("Could not generate the Group Discussion report PDF.", "PDF_GENERATION_FAILED", 500)

    if request.args.get("format") == "json" or request.headers.get("Accept") == "application/json":
        return jsonify({
            "success": True,
            "session_id": session.id,
            "filename": f"GD_Report_{session.id}.pdf",
            "pdf_base64": base64.b64encode(pdf_bytes).decode("ascii"),
        })

    return send_file(
        BytesIO(pdf_bytes),
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"GD_Report_{session.id}.pdf",
    )
