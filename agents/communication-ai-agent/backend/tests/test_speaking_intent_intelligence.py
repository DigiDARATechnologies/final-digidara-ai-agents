import json

from app import db
from app.models import SpeakingSession
from app.routes import speaking
from app.services import groq_speaking


def _mock_engine_response(monkeypatch, payload):
    captured = {}

    def fake_chat(system_prompt, user_prompt, **kwargs):
        captured["system_prompt"] = system_prompt
        captured["user_prompt"] = user_prompt
        return json.dumps(payload)

    monkeypatch.setattr(groq_speaking, "_chat", fake_chat)
    return captured


def test_feedback_complaint_adapts_immediately_and_suppresses_question(monkeypatch):
    _mock_engine_response(monkeypatch, {
        "intent": "FEEDBACK_COMPLAINT",
        "should_end_session": False,
        "reaction": "You're right. Here's something fascinating: octopuses have three hearts, and two stop beating when they swim.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": "What topic would you like to discuss?",
        "detected_new_topic": None,
        "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
    })
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic",
        "medium",
        "General",
        "What do you like doing?",
        "Why are you asking? Everything you are asking is only questions.",
        [],
    )
    assert res["intent"] == "FEEDBACK_COMPLAINT"
    assert "octopuses" in res["feedback"]["reaction"].lower()
    assert res["next_question"] is None
    assert res["feedback"]["scores"]["overall"] is None


def test_info_request_and_ai_lead_do_not_force_question(monkeypatch):
    _mock_engine_response(monkeypatch, {
        "intent": "INFO_REQUEST",
        "should_end_session": False,
        "reaction": "Honey never spoils because its low moisture and acidity prevent bacteria from growing.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": "What else would you like to know?",
        "detected_new_topic": None,
        "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
    })
    res_info = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "General", "How can I help?", "Tell me something interesting.", []
    )
    assert res_info["intent"] == "INFO_REQUEST"
    assert res_info["next_question"] is None
    assert res_info["feedback"]["scores"]["overall"] is None

    _mock_engine_response(monkeypatch, {
        "intent": "AI_LEAD",
        "should_end_session": False,
        "reaction": "Let's explore how small daily habits shape productivity over time.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": None,
        "detected_new_topic": "Daily Habits",
        "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
    })
    res_lead = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "General", "What should we discuss?", "You start the conversation.", []
    )
    assert res_lead["intent"] == "AI_LEAD"
    assert res_lead["next_question"] is None
    assert res_lead["feedback"]["scores"]["overall"] is None


def test_direct_question_opinion_experience_and_short_answer_can_continue_without_question(monkeypatch):
    for intent_name, user_msg, reaction in (
        ("QUESTION", "Why is machine learning important?", "Machine learning helps software find patterns in large data, like spotting spam emails."),
        ("OPINION", "Technology is making our lives easier.", "That's true in many ways, though finding a balance with distractions is important."),
        ("EXPERIENCE", "Yesterday I went to the beach with my friends.", "That sounds refreshing! Spending time outdoors with friends is a great way to recharge."),
        ("SHORT_ANSWER", "Watching movies.", "Movies are a great way to relax across comedy, thrillers, and science fiction."),
    ):
        _mock_engine_response(monkeypatch, {
            "intent": intent_name,
            "should_end_session": False,
            "reaction": reaction,
            "corrected_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": None,
            "detected_new_topic": None,
            "scores": {"confidence": 84, "fluency": 82, "grammar": 85, "overall": 84},
        })
        res = groq_speaking.process_speaking_turn_conversation_engine(
            "topic", "medium", "Lifestyle", "What do you enjoy in your free time?", user_msg, []
        )
        assert res["intent"] == intent_name
        assert res["feedback"]["reaction"] == reaction
        assert res["next_question"] is None


def test_user_instruction_about_question_frequency_persists_across_turns(monkeypatch):
    captured = _mock_engine_response(monkeypatch, {
        "intent": "OPINION",
        "should_end_session": False,
        "reaction": "Renewable energy is growing fast, especially solar microgrids in rural communities.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": "What do you think about solar power?",
        "detected_new_topic": None,
        "scores": {"confidence": 85, "fluency": 84, "grammar": 86, "overall": 85},
    })
    history = [
        {
            "question": "What do you think?",
            "reaction": "Sure, I hear you.",
            "answer": "Don't keep asking questions.",
        }
    ]
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Technology", "", "Solar energy is very useful.", history
    )
    assert "ACTIVE USER PREFERENCE" in captured["user_prompt"]
    assert res["next_question"] is None
    assert res["feedback"]["scores"]["overall"] == 85


def test_context_retention_includes_prior_ai_reactions_and_topic_change(monkeypatch):
    captured = _mock_engine_response(monkeypatch, {
        "intent": "TOPIC_CHANGE",
        "should_end_session": False,
        "reaction": "Artificial intelligence is reshaping healthcare diagnostics and everyday tools.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": None,
        "detected_new_topic": "Artificial Intelligence",
        "scores": {"confidence": 82, "fluency": 82, "grammar": 84, "overall": 83},
    })
    history = [
        {"question": "", "reaction": "Octopuses have three hearts.", "answer": "That is cool."}
    ]
    res = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Nature", "", "Let's talk about artificial intelligence.", history
    )
    assert "Octopuses have three hearts." in captured["user_prompt"]
    assert res["detected_new_topic"] == "Artificial Intelligence"
    assert res["next_question"] is None


def test_dont_know_goodbye_and_grammar_correction_preserved(monkeypatch):
    _mock_engine_response(monkeypatch, {
        "intent": "DONT_KNOW",
        "should_end_session": False,
        "reaction": "No problem at all! Simply put, cloud storage saves files on secure internet servers instead of your phone.",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": None,
        "detected_new_topic": None,
        "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
    })
    dk = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Tech", "How does cloud storage work?", "I don't know.", []
    )
    assert dk["intent"] == "DONT_KNOW"
    assert dk["next_question"] is None
    assert dk["feedback"]["scores"]["overall"] is None

    _mock_engine_response(monkeypatch, {
        "intent": "GOODBYE",
        "should_end_session": True,
        "reaction": "Okay, goodbye! Have a great day!",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "next_question": None,
        "detected_new_topic": None,
        "scores": {"confidence": None, "fluency": None, "grammar": None, "overall": None},
    })
    gb = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Tech", "Anything else?", "That's enough for today, goodbye.", []
    )
    assert gb["intent"] == "GOODBYE"
    assert gb["should_end_session"] is True
    assert gb["next_question"] is None

    _mock_engine_response(monkeypatch, {
        "intent": "ANSWER",
        "should_end_session": False,
        "reaction": "Going to the office sounds productive.",
        "corrected_answer": "Yesterday I went to the office.",
        "explanation": "Use past tense 'went'.",
        "mistake_points": ["go -> went"],
        "next_question": None,
        "detected_new_topic": None,
        "scores": {"confidence": 82, "fluency": 80, "grammar": 70, "overall": 77},
    })
    corr = groq_speaking.process_speaking_turn_conversation_engine(
        "topic", "medium", "Work", "What did you do?", "Yesterday I go to office.", []
    )
    assert corr["feedback"]["corrected_answer"] == "Yesterday I went to the office."
    assert corr["feedback"]["scores"]["overall"] == 77


def test_speaking_respond_route_handles_statement_only_turn_without_db_error(client, auth_headers, monkeypatch):
    monkeypatch.setattr(speaking.groq_service, "generate_speaking_question", lambda *a, **k: "What would you like to talk about?")
    start = client.post(
        "/api/speaking/start",
        json={"mode": "topic", "difficulty": "medium", "topic_title": "General", "topic_description": "Chat naturally."},
        headers=auth_headers,
    )
    assert start.status_code == 201
    sid = start.get_json()["session_id"]

    monkeypatch.setitem(speaking.current_app.config, "TESTING", False)
    monkeypatch.setattr(
        speaking.groq_service,
        "process_speaking_turn_conversation_engine",
        lambda *a, **k: {
            "intent": "INFO_REQUEST",
            "should_end_session": False,
            "feedback": {
                "reaction": "Octopuses have three hearts and blue blood.",
                "corrected_answer": None,
                "explanation": "",
                "mistake_points": [],
                "has_errors": False,
                "correction_available": False,
                "source": "groq",
                "scores": {"confidence": None, "fluency": None, "grammar": None, "overall": None},
            },
            "next_question": None,
            "detected_new_topic": None,
        },
    )

    res = client.post(
        "/api/speaking/respond",
        json={"session_id": sid, "answer": "Tell me something interesting."},
        headers=auth_headers,
    )
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["done"] is False
    assert payload["next_question"] is None
    assert "Octopuses" in payload["feedback"]["reaction"]
    session = db.session.get(SpeakingSession, sid)
    assert len(session.turns) == 2
    assert session.turns[1].ai_question == ""

