from unittest.mock import patch

import pytest
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models import GdSession, GdTurn, User
from app.services import gd_report, groq_gd


def _create_user(email: str, name: str = "GD Learner") -> User:
    user = User(name=name, email=email)
    user.set_password("phase1-test-password")
    db.session.add(user)
    db.session.commit()
    return user


def test_gd_model_relationships_and_no_ai_turn_scores(app):
    with app.app_context():
        user = _create_user("gd_rel@example.com")
        session = GdSession(
            user_id=user.id,
            topic_title="AI in Education",
            topic_source="predefined",
            difficulty="medium",
            total_rounds=2,
            current_round=1,
        )
        db.session.add(session)
        db.session.commit()

        t1 = GdTurn(session_id=session.id, round_number=1, sequence_order=1, speaker="agent_1", content="Opening")
        t2 = GdTurn(session_id=session.id, round_number=1, sequence_order=2, speaker="agent_2", content="Counter")
        t3 = GdTurn(
            session_id=session.id,
            round_number=1,
            sequence_order=3,
            speaker="human",
            content="My view",
            submission_id="sub-1",
        )
        db.session.add_all([t1, t2, t3])
        db.session.commit()

        loaded = db.session.get(GdSession, session.id)
        assert [t.speaker for t in loaded.turns] == ["agent_1", "agent_2", "human"]
        assert loaded.overall_score is None
        assert not hasattr(GdTurn, "overall_score")

        db.session.delete(loaded)
        db.session.commit()
        assert GdTurn.query.filter_by(session_id=session.id).count() == 0


def test_gd_session_ownership_isolated_by_user(app):
    with app.app_context():
        owner = _create_user("owner@example.com")
        other = _create_user("other@example.com")
        session = GdSession(user_id=owner.id, topic_title="Remote Work", difficulty="easy", total_rounds=2)
        db.session.add(session)
        db.session.commit()

        assert GdSession.query.filter_by(id=session.id, user_id=owner.id).first() is not None
        assert GdSession.query.filter_by(id=session.id, user_id=other.id).first() is None


def test_gd_duplicate_submission_and_sequence_constraints(app):
    with app.app_context():
        user = _create_user("dup@example.com")
        session = GdSession(user_id=user.id, topic_title="Skills vs Degrees", difficulty="medium", total_rounds=2)
        db.session.add(session)
        db.session.commit()

        db.session.add(GdTurn(
            session_id=session.id, round_number=1, sequence_order=1, speaker="human", content="First", submission_id="dup-1"
        ))
        db.session.commit()

        db.session.add(GdTurn(
            session_id=session.id, round_number=1, sequence_order=2, speaker="human", content="Duplicate", submission_id="dup-1"
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()

        db.session.add(GdTurn(
            session_id=session.id, round_number=1, sequence_order=1, speaker="agent_1", content="Seq conflict"
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_gd_topics_and_difficulty_handling(app):
    with app.app_context():
        with patch("app.services.groq_gd._chat", side_effect=RuntimeError("offline")):
            easy_topics = groq_gd.generate_gd_topics("easy")
            hard_topics = groq_gd.generate_gd_topics("hard")
        assert easy_topics and all(t["difficulty"] == "easy" for t in easy_topics)
        assert hard_topics and all(t["difficulty"] == "hard" for t in hard_topics)
        assert groq_gd.normalize_gd_difficulty("beginner") == "easy"


def test_gd_agent_context_passed_across_rounds(app):
    captured = []

    def fake_chat(system_prompt, user_prompt, **_kwargs):
        captured.append(user_prompt)
        return "Contextual debate response."

    with app.app_context():
        prior = [
            {"round_number": 1, "speaker": "agent_1", "content": "Remote work boosts flexibility."},
            {"round_number": 1, "speaker": "agent_2", "content": "Office mentoring is harder remotely."},
            {"round_number": 1, "speaker": "human", "content": "Hybrid models balance both needs."},
        ]
        with patch("app.services.groq_gd._chat", side_effect=fake_chat):
            a1 = groq_gd.generate_gd_agent1_turn("Remote Work", None, "medium", 2, 3, prior)
            prior_with_a1 = prior + [{"round_number": 2, "speaker": "agent_1", "content": a1}]
            groq_gd.generate_gd_agent2_turn("Remote Work", None, "medium", 2, 3, prior_with_a1)

        assert len(captured) == 2
        assert "Hybrid models balance both needs." in captured[0]
        assert "Hybrid models balance both needs." in captured[1]
        assert "[Round 2] Agent 1 (Proponent):" in captured[1]


def test_gd_report_no_human_responses_returns_no_scores(app):
    with app.app_context():
        turns = [
            {"round_number": 1, "speaker": "agent_1", "content": "Agent 1 opening."},
            {"round_number": 1, "speaker": "agent_2", "content": "Agent 2 counter."},
        ]
        with patch("app.services.gd_report._chat") as mock_chat:
            result = gd_report.evaluate_gd_human_performance("AI Ethics", None, "hard", turns, ended_by_user=True)
        mock_chat.assert_not_called()
        assert result["has_evaluation"] is False
        assert result["status"] == "incomplete"
        assert result["scores"] is None
        assert result["summary_feedback"] is None


def test_gd_report_evaluates_only_human_and_supports_early_exit(app):
    captured_prompts = []

    def fake_chat(_sys, user_prompt, **_kwargs):
        captured_prompts.append(user_prompt)
        return (
            '{"scores":{"grammar":82,"vocabulary":78,"fluency":80,"clarity":85,'
            '"relevance":88,"logical_thinking":84,"confidence":79,"overall":82},'
            '"summary_feedback":"Strong reasoning and clear examples.",'
            '"strengths":["Clear structure"],"weaknesses":["Vary transitions"],'
            '"common_mistakes":["Minor article slip"],"recommendation":"Add more data points."}'
        )

    with app.app_context():
        turns = [
            {"round_number": 1, "speaker": "agent_1", "content": "Agent 1 point."},
            {"round_number": 1, "speaker": "agent_2", "content": "Agent 2 counter."},
            {"round_number": 1, "speaker": "human", "content": "I think balanced regulation helps."},
        ]
        with patch("app.services.gd_report._chat", side_effect=fake_chat):
            result = gd_report.evaluate_gd_human_performance("AI Regulation", None, "hard", turns, ended_by_user=True)

        assert result["has_evaluation"] is True
        assert result["evaluation_available"] is True
        assert result["is_partial"] is True
        assert result["status"] == "early_ended"
        assert result["human_turns_count"] == 1
        assert result["scores"]["overall"] == 82.0
        assert result["scores"]["logical_thinking"] == 84.0
        assert "Human Responses to Evaluate (1 turn(s)):" in captured_prompts[0]
        assert "I think balanced regulation helps." in captured_prompts[0]


def test_gd_report_handles_llm_error_safely_without_fake_scores(app):
    with app.app_context():
        turns = [
            {"round_number": 1, "speaker": "agent_1", "content": "A1"},
            {"round_number": 1, "speaker": "agent_2", "content": "A2"},
            {"round_number": 1, "speaker": "human", "content": "Human response."},
        ]
        with patch("app.services.gd_report._chat", side_effect=RuntimeError("provider down")):
            result = gd_report.evaluate_gd_human_performance("AI", None, "medium", turns, ended_by_user=False)

        assert result["has_evaluation"] is True
        assert result["evaluation_available"] is False
        assert result["status"] == "completed"
        assert all(v is None for v in result["scores"].values())
