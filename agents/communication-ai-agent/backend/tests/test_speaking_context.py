from unittest.mock import patch

from app.services import groq_speaking


def test_engine_retains_last_12_turns_and_previous_questions(app):
    captured = {}

    def fake_chat(_sys, user_prompt, **_kwargs):
        captured["user_prompt"] = user_prompt
        return (
            '{"intent":"ANSWER","should_end_session":false,'
            '"reaction":"That sounds great!","corrected_answer":null,"explanation":"",'
            '"mistake_points":[],"next_question":"What did you enjoy most?","detected_new_topic":null,'
            '"scores":{"confidence":80,"fluency":80,"grammar":80,"overall":80}}'
        )

    history = [{"question": f"Q{i}", "answer": f"TurnMarker_{i}"} for i in range(14)]
    prev_qs = [f"PrevQuestion_{i}" for i in range(14)]

    with app.app_context():
        with patch("app.services.groq_speaking._chat", side_effect=fake_chat):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic",
                "medium",
                "Work",
                "Q14",
                "I finished my project.",
                history,
                previous_questions=prev_qs,
            )

    assert res["next_question"] == "What did you enjoy most?"
    prompt = captured["user_prompt"]
    # Turns 2..13 (last 12) retained; turns 0..1 trimmed
    assert "TurnMarker_2" in prompt
    assert "TurnMarker_13" in prompt
    assert "TurnMarker_1\n" not in prompt
    # Previous questions included to avoid repetition
    assert "PrevQuestion_2" in prompt
    assert "PrevQuestion_13" in prompt


def test_speaking_respond_fallback_includes_current_answer_in_history(client, auth_headers):
    with patch("app.routes.speaking.groq_service.generate_speaking_question", return_value="How was your morning?"):
        start_res = client.post(
            "/api/speaking/start",
            json={
                "mode": "topic",
                "difficulty": "medium",
                "topic_source": "custom",
                "topic_title": "Daily Routine",
                "topic_description": "Talk about your daily routine",
            },
            headers=auth_headers,
        )
    assert start_res.status_code == 201
    session_id = start_res.get_json()["session_id"]

    captured = {}

    def fake_next_question(mode, difficulty, topic_title, next_turn_number, history, **_kwargs):
        captured["history"] = history
        return "What did you work on at the office?"

    eval_payload = {
        "reaction": "Nice!",
        "corrected_answer": None,
        "explanation": "",
        "mistake_points": [],
        "has_errors": False,
        "correction_available": False,
        "source": "groq",
        "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "knowledge": 80, "overall": 80},
    }

    with (
        patch("app.routes.speaking.groq_service.evaluate_speaking_answer", return_value=eval_payload),
        patch("app.routes.speaking.groq_service.generate_speaking_question", side_effect=fake_next_question),
    ):
        resp = client.post(
            "/api/speaking/respond",
            json={"session_id": session_id, "submission_id": "ctx-sub-1", "answer": "I went to the office early."},
            headers=auth_headers,
        )

    assert resp.status_code == 200
    assert any(h.get("answer") == "I went to the office early." for h in captured["history"])
