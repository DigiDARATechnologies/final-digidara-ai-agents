import json

from app import db
from app.models import SpeakingSession, SpeakingTurn
from app.routes import speaking
from app.services import groq_speaking


def _start_topic(client, auth_headers, monkeypatch):
    monkeypatch.setattr(speaking.groq_service, "generate_speaking_question", lambda *a, **k: "What do you enjoy learning?")
    res = client.post(
        "/api/speaking/start",
        json={
            "mode": "topic",
            "difficulty": "medium",
            "topic_title": "Technology",
            "topic_description": "Talk about modern technology.",
        },
        headers=auth_headers,
    )
    assert res.status_code == 201
    return res.get_json()["session_id"]


def test_user_question_gets_direct_answer_first(monkeypatch):
    def fake_chat(system_prompt, user_prompt, **kwargs):
        return json.dumps({
            "intent": "QUESTION",
            "should_end_session": False,
            "reaction": "Cloud computing means storing and running programs over the internet instead of just on your own computer.",
            "corrected_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": "Have you used any cloud apps like Google Drive before?",
            "detected_new_topic": None,
            "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
        })

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Technology", "What do you enjoy learning?", "What is cloud computing?", []
    )
    assert res["intent"] == "QUESTION"
    assert "internet" in res["feedback"]["reaction"].lower()
    assert res["next_question"] == "Have you used any cloud apps like Google Drive before?"
    assert res["feedback"]["corrected_answer"] is None


def test_followup_question_uses_previous_answer(monkeypatch):
    captured = {}

    def fake_chat(system_prompt, user_prompt, **kwargs):
        captured["user_prompt"] = user_prompt
        return json.dumps({
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "Cooking biryani with your grandmother sounds wonderful!",
            "corrected_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": "What spices did you use in the biryani?",
            "detected_new_topic": None,
            "scores": {"confidence": 85, "fluency": 82, "grammar": 84, "overall": 84},
        })

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic",
        "medium",
        "Food",
        "What did you do last weekend?",
        "I visited my grandmother and we cooked biryani together.",
        [],
    )
    assert "biryani" in captured["user_prompt"].lower()
    assert "biryani" in res["next_question"].lower()


def test_dont_know_receives_encouraging_response_and_easier_question(monkeypatch):
    def fake_chat(system_prompt, user_prompt, **kwargs):
        return json.dumps({
            "intent": "DONT_KNOW",
            "should_end_session": False,
            "reaction": "That is completely okay! Take your time.",
            "corrected_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": "What is one app you use every day on your phone?",
            "detected_new_topic": None,
            "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
        })

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Technology", "How do distributed databases shard data?", "I don't know", []
    )
    assert res["intent"] == "DONT_KNOW"
    assert "okay" in res["feedback"]["reaction"].lower()
    assert res["next_question"] == "What is one app you use every day on your phone?"
    assert res["feedback"]["corrected_answer"] is None
    assert res["feedback"]["scores"]["overall"] is None


def test_duplicate_question_detected_across_15_plus_history(monkeypatch):
    previous_questions = [f"Question number {i} about daily life?" for i in range(1, 17)]
    previous_questions[0] = "What is your favorite hobby?"

    calls = []

    def fake_chat(system_prompt, user_prompt, **kwargs):
        calls.append(kwargs.get("operation"))
        if len(calls) == 1:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "That sounds fun!",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "next_question": "What is your favorite hobby?",
                "detected_new_topic": None,
                "scores": {"confidence": 82, "fluency": 80, "grammar": 82, "overall": 81},
            })
        return "How did you first get interested in painting?"

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic",
        "medium",
        "Hobbies",
        "Do you enjoy weekends?",
        "Yes, I usually spend my weekends painting landscapes.",
        [],
        previous_questions=previous_questions,
    )
    assert res["next_question"] == "How did you first get interested in painting?"
    assert len(calls) == 2


def test_duplicate_regeneration_limited_to_one_retry(monkeypatch):
    previous_questions = ["What is your favorite hobby?", "Why do you like reading?"]
    calls = []

    def fake_chat(system_prompt, user_prompt, **kwargs):
        calls.append(kwargs.get("operation"))
        if len(calls) == 1:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "Nice!",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "next_question": "What is your favorite hobby?",
                "detected_new_topic": None,
                "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
            })
        return "What is your favorite hobby?"

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic",
        "medium",
        "Hobbies",
        "What do you do after work?",
        "I like reading mystery novels in the evening.",
        [],
        previous_questions=previous_questions,
    )
    assert len(calls) == 2
    assert res["next_question"]
    assert not groq_speaking._is_duplicate_question(res["next_question"], previous_questions)


def test_topic_change_updates_topic_description(client, auth_headers, monkeypatch):
    session_id = _start_topic(client, auth_headers, monkeypatch)
    monkeypatch.setitem(speaking.current_app.config, "TESTING", False)
    monkeypatch.setattr(
        speaking.groq_service,
        "process_speaking_turn_conversation_engine",
        lambda *a, **k: {
            "intent": "TOPIC_CHANGE",
            "should_end_session": False,
            "feedback": {
                "reaction": "Sure, let's talk about cricket!",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "has_errors": False,
                "correction_available": False,
                "source": "groq",
                "scores": {"confidence": 82, "fluency": 80, "grammar": 82, "overall": 81},
            },
            "next_question": "Who is your favorite cricket player?",
            "detected_new_topic": "Cricket",
        },
    )

    res = client.post(
        "/api/speaking/respond",
        json={"session_id": session_id, "answer": "Actually, can we talk about cricket instead?"},
        headers=auth_headers,
    )
    assert res.status_code == 200
    session = db.session.get(SpeakingSession, session_id)
    assert session.topic_title == "Cricket"
    assert "cricket" in (session.topic_description or "").lower()
    assert "modern technology" not in (session.topic_description or "").lower()


def test_yes_and_okay_do_not_receive_unnecessary_corrections(monkeypatch):
    for reply in ("Yes", "Okay"):
        monkeypatch.setattr(
            groq_speaking,
            "_chat",
            lambda *a, **k: json.dumps({
                "intent": "SHORT_ANSWER",
                "should_end_session": False,
                "reaction": "Got it!",
                "corrected_answer": f"{reply}, I do.",
                "explanation": "Use a full sentence.",
                "mistake_points": ["Too short"],
                "next_question": "Could you tell me a little more?",
                "detected_new_topic": None,
                "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
            }),
        )
        res = groq_speaking.process_speaking_turn_conversation_engine(
            "topic", "easy", "Daily Routine", "Do you wake up early?", reply, []
        )
        assert res["feedback"]["corrected_answer"] is None
        assert res["feedback"]["correction_available"] is False


def test_non_answer_turns_do_not_receive_fabricated_scores(monkeypatch):
    for intent_name, text in (
        ("QUESTION", "What does API mean?"),
        ("CLARIFICATION", "What do you mean?"),
        ("DONT_KNOW", "I don't know"),
        ("SHORT_ANSWER", "Okay"),
    ):
        monkeypatch.setattr(
            groq_speaking,
            "_chat",
            lambda *a, **k: json.dumps({
                "intent": intent_name,
                "should_end_session": False,
                "reaction": "No problem!",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "next_question": "What app do you like using?",
                "detected_new_topic": None,
                "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
            }),
        )
        res = groq_speaking.process_speaking_turn_conversation_engine(
            "topic", "medium", "Technology", "How do APIs work?", text, []
        )
        assert res["feedback"]["scores"] == {
            "confidence": None,
            "fluency": None,
            "grammar": None,
            "overall": None,
        }


def test_daily_conversation_uses_12_turn_history_and_tracks_vocabulary(client, auth_headers, monkeypatch):
    monkeypatch.setattr(
        speaking.groq_service,
        "generate_daily_conversation_set",
        lambda: (
            [{"number": i, "question": f"Daily Q{i}"} for i in range(1, 6)],
            ["grateful", "schedule"],
        ),
    )
    start_res = client.post(
        "/api/speaking/start",
        json={"mode": "daily", "difficulty": "daily"},
        headers=auth_headers,
    )
    assert start_res.status_code == 201
    session_id = start_res.get_json()["session_id"]

    session = db.session.get(SpeakingSession, session_id)
    # Add 8 answered historical turns + 1 current unanswered turn to verify >5 turns are passed (up to 12).
    session.turns.clear()
    db.session.flush()
    for i in range(1, 9):
        db.session.add(SpeakingTurn(
            session_id=session.id,
            turn_number=i,
            ai_question=f"History Q{i}",
            user_answer=f"History A{i}",
            overall_score=80,
        ))
    db.session.add(SpeakingTurn(session_id=session.id, turn_number=9, ai_question="Current Q9"))
    db.session.add(SpeakingTurn(session_id=session.id, turn_number=10, ai_question="Placeholder Q10"))
    db.session.commit()

    captured = {}

    def fake_gen(mode, difficulty, topic_title, turn_number, history, **kwargs):
        captured["history_len"] = len(history)
        return "How do you plan your schedule for tomorrow?"

    def fake_eval(question, answer, previous_turns, next_question, vocabulary):
        captured["vocab"] = vocabulary
        return {
            "reaction": "Sounds like a well-organized day!",
            "corrected_answer": None,
            "natural_version": None,
            "short_tip": "",
            "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "clarity": 80, "overall": 80},
            "vocabulary_used": ["schedule"],
            "transition": "",
            "source": "groq",
        }

    monkeypatch.setattr(speaking.groq_service, "generate_speaking_question", fake_gen)
    monkeypatch.setattr(speaking.groq_service, "evaluate_daily_answer", fake_eval)

    res = client.post(
        "/api/speaking/respond",
        json={"session_id": session_id, "answer": "I follow a busy schedule every morning."},
        headers=auth_headers,
    )
    assert res.status_code == 200
    payload = res.get_json()
    assert captured["history_len"] == 9
    assert captured["vocab"] == ["grateful", "schedule"]
    assert payload["daily_vocab_used"] == ["schedule"]


def test_fallback_preserves_question_and_dont_know_intent(monkeypatch):
    monkeypatch.setattr(groq_speaking, "_chat", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("LLM down")))
    monkeypatch.setattr(
        groq_speaking,
        "generate_speaking_question",
        lambda *a, **k: "Do you use any apps on your phone?",
    )

    q_res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Tech", "What do you think?", "What is a microservice?", []
    )
    assert q_res["intent"] == "QUESTION"
    assert q_res["feedback"]["scores"]["overall"] is None
    assert q_res["feedback"]["corrected_answer"] is None

    dk_res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Tech", "How does consensus work?", "I don't know", []
    )
    assert dk_res["intent"] == "DONT_KNOW"
    assert dk_res["feedback"]["scores"]["overall"] is None
    assert dk_res["feedback"]["corrected_answer"] is None


def test_session_finalization_safe_when_some_turn_scores_are_none(client, auth_headers, monkeypatch):
    session_id = _start_topic(client, auth_headers, monkeypatch)
    monkeypatch.setitem(speaking.current_app.config, "TESTING", False)

    turns_iter = iter([
        {
            "intent": "QUESTION",
            "should_end_session": False,
            "feedback": {
                "reaction": "Python is a programming language.",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "has_errors": False,
                "correction_available": False,
                "source": "groq",
                "scores": {"confidence": None, "fluency": None, "grammar": None, "overall": None},
            },
            "next_question": "Have you tried Python yet?",
            "detected_new_topic": None,
        },
        {
            "intent": "ANSWER",
            "should_end_session": False,
            "feedback": {
                "reaction": "Nice!",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "has_errors": False,
                "correction_available": False,
                "source": "groq",
                "scores": {"confidence": 80, "fluency": 70, "grammar": 90, "overall": 80},
            },
            "next_question": "What did you build with it?",
            "detected_new_topic": None,
        },
    ])
    monkeypatch.setattr(speaking.groq_service, "process_speaking_turn_conversation_engine", lambda *a, **k: next(turns_iter))
    monkeypatch.setattr(speaking.groq_service, "summarize_speaking_session", lambda *a, **k: {
        "summary_feedback": "Good practice!",
        "strengths": ["Clear answers"],
        "areas_to_improve": [],
        "scores_breakdown": {"vocabulary": 78},
    })

    r1 = client.post("/api/speaking/respond", json={"session_id": session_id, "answer": "What is Python?"}, headers=auth_headers)
    assert r1.status_code == 200
    r2 = client.post("/api/speaking/respond", json={"session_id": session_id, "answer": "Yes, I built a small script."}, headers=auth_headers)
    assert r2.status_code == 200

    end_res = client.post("/api/speaking/end", json={"session_id": session_id}, headers=auth_headers)
    assert end_res.status_code == 200
    summary = end_res.get_json()["summary"]
    assert summary["overall_score"] == 8.0
    assert summary["confidence_score"] == 8.0
    assert summary["fluency_score"] == 7.0
    assert summary["grammar_score"] == 9.0
