"""Tests for Step 2 conversational evaluation and clarification endpoints."""

import json
import os
from contextlib import nullcontext
from unittest.mock import MagicMock, patch

os.environ["AGENT_SIGNATURE_MODE"] = "off"

with patch("mysql.connector.pooling.MySQLConnectionPool", return_value=MagicMock()), \
        patch("migrate.main", return_value=None):
    import app as app_module


def test_immediate_evaluation_persists_verdict_and_end_interview_reuses_it():
    rows = [
        {
            "id": 101,
            "interview_id": 88,
            "question_order": 1,
            "question": "What is a Python list?",
            "answer": None,
            "time_taken_sec": 0,
            "is_followup": 0,
            "answer_audio_path": None,
            "verdict": None,
            "verdict_reason": None,
            "ideal_answer": None,
            "subject_tag": "python",
            "topic_area": "Python basics",
            "timed_out": 0,
            "processing_status": "pending",
        }
    ]
    interview_row = {
        "id": 88,
        "student_id": 1,
        "round_type": "technical",
        "interview_mode": "role",
        "role_name": "Python Developer",
        "subject": "python",
        "difficulty": "beginner",
        "num_questions": 1,
        "status": "in_progress",
    }

    def fake_query(sql, params=None, fetch=False, fetchone=False):
        normalized = " ".join(sql.split()).lower()
        if normalized.startswith("select * from interview_details where interview_id = %s and question_order = %s"):
            return (dict(rows[0]), None) if fetchone else ([dict(rows[0])], None)
        if normalized.startswith("select * from interviews where id = %s"):
            return (dict(interview_row), None) if fetchone else ([dict(interview_row)], None)
        if "where interview_id = %s and question_order > %s" in normalized:
            return (None, None) if fetchone else ([], None)
        if "from interview_details" in normalized and "where interview_id = %s" in normalized:
            return ([dict(r) for r in rows], None)
        if normalized.startswith("update interview_details set verdict = %s"):
            rows[0]["verdict"] = params[0]
            rows[0]["verdict_reason"] = params[1]
            rows[0]["ideal_answer"] = params[2]
            rows[0]["processing_status"] = "evaluated"
            return (None, None)
        if normalized.startswith("update interviews set"):
            interview_row["status"] = "completed"
            return (None, None)
        if "from ai_usage_records" in normalized:
            return ([], None)
        return (None, None)

    def fake_save_answer(detail_id, student_id, usage_day, answer, time_taken_sec, limit, count_toward_daily_limit=True):
        rows[0]["answer"] = answer
        rows[0]["time_taken_sec"] = time_taken_sec
        return {"saved": True, "limit_reached": False, "answered_count": 1}

    client = app_module.app.test_client()
    eval_result = {
        "verdict": "correct",
        "reason": "A list is an ordered, mutable collection.",
        "ideal_answer": "A Python list is a mutable, ordered sequence of items.",
    }
    summary = {
        "overall_score": 9.0,
        "technical_accuracy": 9.0,
        "communication_clarity": 9.0,
        "confidence": 9.0,
        "strengths": json.dumps(["Clear"]),
        "weaknesses": json.dumps(["None"]),
        "feedback": "Great job.",
    }

    with (
        patch("routes.answers.db.query", side_effect=fake_query),
        patch("routes.answers.db.save_answer_with_optional_daily_usage", side_effect=fake_save_answer),
        patch("routes.answers.daily_answered_count", return_value=1),
        patch("routes.answers.groq_client.evaluate_answer", return_value=eval_result) as immediate_eval,
        patch("routes.answers.track_ai_usage", side_effect=lambda **_kw: nullcontext()),
        patch("routes.interviews.db.query", side_effect=fake_query),
        patch("routes.interviews.interview_evaluation_lock", return_value=nullcontext(True)),
        patch("routes.interviews._batch_evaluations_or_error") as batch_eval,
        patch("routes.interviews.groq_client.evaluate_interview", return_value=summary),
        patch("routes.interviews.finalize_open_focus_events", return_value={}),
        patch("routes.interviews.track_ai_usage", side_effect=lambda **_kw: nullcontext()),
        patch("routes.interviews.dashboard_cache.invalidate"),
    ):
        submit_res = client.post(
            "/api/submit_answer",
            json={
                "interview_id": 88,
                "question_order": 1,
                "answer": "A list is a mutable ordered sequence.",
                "time_taken_sec": 12,
                "immediate_evaluation": True,
            },
        )
        assert submit_res.status_code == 200
        body = submit_res.get_json()
        assert body["verdict"] == "correct"
        assert body["verdict_reason"] == "A list is an ordered, mutable collection."
        assert immediate_eval.call_count == 1

        end_res = client.post("/api/end_interview", json={"interview_id": 88})
        assert end_res.status_code == 200
        end_body = end_res.get_json()
        assert end_body["total_marks"] == 1
        assert end_body["max_marks"] == 1
        assert batch_eval.call_count == 0


def test_clarify_question_invoke_action_returns_reply_without_evaluating():
    client = app_module.app.test_client()
    with (
        patch("routes.invoke.student_id_from_token", return_value=1),
        patch("routes.invoke._owns_interview", return_value=True),
        patch("ai.chat_client.answer_interview_clarification", return_value="Automation uses software to run tasks with minimal manual effort.") as clarify_fn,
        patch("services.ai_usage.track_ai_usage", side_effect=lambda **_kw: nullcontext()),
    ):
        res = client.post(
            "/api/invoke",
            json={
                "action": "clarify_question",
                "payload": {
                    "sessionToken": "tok",
                    "interview_id": 88,
                    "current_question": "What is automation?",
                    "message": "What does automation mean?",
                    "intent": "doubt",
                    "focus": "Python Developer",
                },
            },
        )
        assert res.status_code == 200
        assert res.get_json() == {"reply": "Automation uses software to run tasks with minimal manual effort."}
        clarify_fn.assert_called_once_with(
            "What is automation?",
            "What does automation mean?",
            intent="doubt",
            focus="Python Developer",
        )


def test_transcription_prompt_echo_filters_tamil_silence_hallucination():
    from ai import chat_client

    assert chat_client._is_transcription_prompt_echo(
        "வணக்கம், நான் சுரேஷ். நான் புதனம்பட்டி கிராமத்தில் உள்ள நெக்ரு மெமோரியல் காலேஜில் படித்தேன்.",
        "Technical interview about Python.",
    ) is True


def test_transcription_prompt_echo_filters_candidate_name_greeting_hallucination():
    from ai import chat_client

    for hallucinated in ("Hello, Test.", "Hello Test", "Hi, Test!", "Test."):
        assert chat_client._is_transcription_prompt_echo(
            hallucinated,
            "Technical interview about Python. The candidate's name is Test; use that spelling only if the name is spoken.",
            candidate_name="Test",
        ) is True
    assert chat_client._is_transcription_prompt_echo(
        "Hello, I am Test.",
        "Technical interview about Python. The candidate's name is Test; use that spelling only if the name is spoken.",
        candidate_name="Test",
    ) is False
    assert chat_client._is_transcription_prompt_echo(
        "I am doing good. How do you do?",
        "Technical interview about Python. The candidate's name is Test; use that spelling only if the name is spoken.",
        candidate_name="Test",
    ) is False


def test_evaluate_answer_prompt_treats_continue_meta_phrase_as_wrong():
    from ai import answer_evaluation

    captured = {}

    def fake_chat(messages, json_mode=False):
        captured["system"] = messages[0]["content"]
        return '{"verdict": "wrong", "reason": "No answer to the question was provided.", "ideal_answer": "Lists are mutable while tuples are immutable."}'

    res = answer_evaluation.evaluate_answer(
        "What is the difference between a list and a tuple in Python?",
        "Continue your explanation and feedback.",
        "beginner",
        "technical",
        chat_fn=fake_chat,
    )
    assert res["verdict"] == "wrong"
    assert "continue your explanation and feedback" in captured["system"]


def test_clarification_prompt_forbids_giving_away_current_question_answer():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return "Key methods are built-in functions on objects such as lists or dictionaries."

    with patch("ai.chat_client.chat", side_effect=fake_chat):
        reply = chat_client.answer_interview_clarification(
            "What is the purpose of the append() method in Python lists?",
            "What is the purpose of key methods in Python?",
            intent="doubt",
            focus="python",
        )
    assert "Key methods" in reply
    assert "answering the Current interview question itself" in captured["system"]


def test_clarification_prompt_interprets_noisy_speech_in_current_question_context():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return "I am asking you to name and explain one core Python concept, such as data types or functions."

    with patch("ai.chat_client.chat", side_effect=fake_chat):
        reply = chat_client.answer_interview_clarification(
            "What is one core concept in Python?",
            "Wait, I have one doubt. Can you explain me your one skill for the IT company?",
            intent="doubt",
            focus="python",
        )
    assert "core Python concept" in reply
    assert "Never respond as if they are asking about your own personal skills" in captured["system"]


def test_clarification_prompt_explains_requested_topic_directly_without_deflecting():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return "Python features include simple syntax, dynamic typing, interpreted execution, and rich libraries."

    with patch("ai.chat_client.chat", side_effect=fake_chat):
        reply = chat_client.answer_interview_clarification(
            "What is one everyday use of Python?",
            "Tell me about the Python features, major features. Can you tell me?",
            intent="doubt",
            focus="python",
        )
    assert "simple syntax" in reply
    assert "directly explain that requested topic or question clearly without deflecting" in captured["system"]


def test_clarification_history_preserved_in_prompt_and_deduplicated():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["user"] = messages[1]["content"]
        return "For example, sending an auth token in every request."

    client = app_module.app.test_client()
    with (
        patch("routes.invoke.student_id_from_token", return_value=1),
        patch("routes.invoke._owns_interview", return_value=True),
        patch("ai.chat_client.chat", side_effect=fake_chat),
        patch("services.ai_usage.track_ai_usage", side_effect=lambda **_kw: nullcontext()),
    ):
        res = client.post(
            "/api/invoke",
            json={
                "action": "clarify_question",
                "payload": {
                    "sessionToken": "tok",
                    "interview_id": 88,
                    "current_question": "What is REST API?",
                    "message": "Can you give me an example?",
                    "intent": "doubt",
                    "focus": "web",
                    "history": [
                        {"role": "candidate", "text": "What does stateless mean?"},
                        {"role": "candidate", "text": "What does stateless mean?"},
                        {"role": "interviewer", "text": "Each request is independent."},
                    ],
                },
            },
        )
    assert res.status_code == 200
    assert "Previous clarification exchange:" in captured["user"]
    assert captured["user"].count("What does stateless mean?") == 1
    assert "Each request is independent." in captured["user"]
