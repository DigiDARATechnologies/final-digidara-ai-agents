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


def test_general_learning_doubt_prompt_allows_python_guidance():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return "Start with Python basics like variables, loops, and functions."

    with patch("ai.chat_client.chat", side_effect=fake_chat):
        reply = chat_client.answer_interview_clarification(
            "What is a model in Django?",
            "Can you explain how to learn Python easily?",
            intent="doubt",
            focus="Full Stack Developer",
        )
    assert "Python basics" in reply
    assert "Do NOT refuse general technical or learning guidance" in captured["system"]


def test_closing_question_prompt_guards_against_garbled_acronym_guessing():
    from ai import chat_client

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return "Could you please repeat your question?"

    with patch("ai.chat_client.chat", side_effect=fake_chat):
        chat_client.answer_closing_question(
            "Okay, one more CD and my post. Okay, one more CD may be for. Not get.",
            focus="Full Stack Developer",
        )
    assert "do not guess technical acronyms" in captured["system"]


def test_evaluate_answer_prompt_distinguishes_spoken_off_topic_from_empty():
    from ai import answer_evaluation

    captured = {}

    def fake_chat(messages, **_kwargs):
        captured["system"] = messages[0]["content"]
        return '{"verdict": "wrong", "reason": "That describes the IT interview process rather than the HTML meta tag.", "ideal_answer": "The meta tag provides metadata about the HTML document."}'

    res = answer_evaluation.evaluate_answer(
        "What is the purpose of the <meta> tag in HTML?",
        "The interview process of IT job.",
        "beginner",
        "technical",
        chat_fn=fake_chat,
    )
    assert res["verdict"] == "wrong"
    assert "never claim that no answer was provided when they actually gave a response" in captured["system"]


def test_completion_progress_counts_revealed_and_skipped_main_questions():
    from policies import completion_progress

    rows = [
        {"is_followup": False, "verdict": "correct", "timed_out": False, "processing_status": "evaluated"},
        {"is_followup": False, "verdict": "correct", "timed_out": False, "processing_status": "evaluated"},
        {"is_followup": False, "verdict": "correct", "timed_out": False, "processing_status": "evaluated"},
        {"is_followup": False, "verdict": None, "timed_out": False, "processing_status": "revealed"},
        {"is_followup": False, "verdict": None, "timed_out": False, "processing_status": "skipped"},
    ]
    progress = completion_progress(rows, 5)
    assert progress == {"answered_main_questions": 5, "required_main_questions": 5, "complete": True}

    incomplete_rows = rows[:4] + [
        {"is_followup": False, "verdict": None, "timed_out": False, "processing_status": "pending"},
    ]
    assert completion_progress(incomplete_rows, 5)["complete"] is False


def test_evaluate_interview_accepts_fewer_or_more_than_two_to_four_points():
    import json
    from ai import answer_evaluation

    def single_weakness_chat(_messages, **_kwargs):
        return json.dumps({
            "overall_score": 8.5,
            "technical_accuracy": 8.5,
            "communication_clarity": 8.5,
            "confidence": 8.5,
            "strengths": ["Clear explanation of Python fundamentals.", "Good examples."],
            "weaknesses": ["Could mention edge cases when discussing list mutability."],
            "feedback": "Strong overall performance.",
        })

    res = answer_evaluation.evaluate_interview(
        "technical",
        "Python",
        "beginner",
        [{"question": "What is a list?", "answer": "An ordered mutable collection."}],
        chat_fn=single_weakness_chat,
    )
    assert json.loads(res["weaknesses"]) == ["Could mention edge cases when discussing list mutability."]

    def five_weaknesses_chat(_messages, **_kwargs):
        return json.dumps({
            "overall_score": 6.0,
            "technical_accuracy": 6.0,
            "communication_clarity": 6.0,
            "confidence": 6.0,
            "strengths": ["Good attempt."],
            "weaknesses": ["- Point 1", "Point 2", "Point 3", "Point 4", "Point 5"],
            "feedback": "Keep practising.",
        })

    res_five = answer_evaluation.evaluate_interview(
        "technical",
        "Python",
        "beginner",
        [{"question": "What is a list?", "answer": "A collection."}],
        chat_fn=five_weaknesses_chat,
    )
    assert json.loads(res_five["strengths"]) == ["Good attempt."]
    assert json.loads(res_five["weaknesses"]) == ["Point 1", "Point 2", "Point 3", "Point 4"]


def test_skipped_and_revealed_questions_are_knowledge_gaps_and_counted_separately():
    import json
    from unittest.mock import patch
    import scoring
    from ai import answer_evaluation
    from policies import completion_progress
    from services.role_interviews import subject_breakdown

    rows = [
        {"id": 1, "question_order": 1, "question": "What is a Python list?", "answer": "An ordered mutable sequence.", "time_taken_sec": 20, "is_followup": False, "verdict": "correct", "verdict_reason": "Accurate.", "ideal_answer": None, "subject_tag": "python", "topic_area": "Python lists", "timed_out": False, "processing_status": "evaluated"},
        {"id": 2, "question_order": 2, "question": "What is a Python decorator?", "answer": "Wraps a function.", "time_taken_sec": 25, "is_followup": False, "verdict": "partial", "verdict_reason": "Needs detail.", "ideal_answer": None, "subject_tag": "python", "topic_area": "Python decorators", "timed_out": False, "processing_status": "evaluated"},
        {"id": 3, "question_order": 3, "question": "What is GIL in Python?", "answer": None, "time_taken_sec": 0, "is_followup": False, "verdict": None, "verdict_reason": "Question skipped by candidate.", "ideal_answer": "Global Interpreter Lock.", "subject_tag": "python", "topic_area": "Python GIL", "timed_out": False, "processing_status": "skipped"},
        {"id": 4, "question_order": 4, "question": "What is a Python generator?", "answer": None, "time_taken_sec": 0, "is_followup": False, "verdict": None, "verdict_reason": "Answer revealed by interviewer.", "ideal_answer": "Yields items lazily.", "subject_tag": "python", "topic_area": "Python generators", "timed_out": False, "processing_status": "revealed"},
        {"id": 5, "question_order": 5, "question": "What is a SQL JOIN?", "answer": "A loop in Python.", "time_taken_sec": 15, "is_followup": False, "verdict": "wrong", "verdict_reason": "Incorrect.", "ideal_answer": None, "subject_tag": "sql", "topic_area": "SQL joins", "timed_out": False, "processing_status": "evaluated"},
    ]

    # 1. Completion treats skipped & revealed as completed
    assert completion_progress(rows, 5)["complete"] is True

    # 2. Scorecard awards 0 marks for skipped & revealed and counts each status separately
    scorecard, total_marks, max_marks = scoring.build_scorecard(rows)
    assert (total_marks, max_marks) == (1.5, 5)
    assert scoring.summarize_scorecard_counts(scorecard) == {
        "correct": 1,
        "partially_correct": 1,
        "incorrect": 1,
        "skipped": 1,
        "revealed": 1,
        "timed_out": 0,
    }

    # 3. Role subject_breakdown places skipped & revealed topics in weak_subjects (not strong or unassessed),
    #    while a topic answered correctly (even after a doubt) stays in strong_subjects.
    breakdown = subject_breakdown(rows)
    assert "Python lists" in breakdown["strong_subjects"]
    assert "Python GIL" in breakdown["weak_subjects"]
    assert "Python generators" in breakdown["weak_subjects"]
    assert "SQL joins" in breakdown["weak_subjects"]
    assert breakdown["not_assessed_subjects"] == []

    # 4. /api/end_interview passes skipped & revealed questions in qa_pairs to evaluate_interview
    #    and includes status_counts in the response.
    interview = {
        "id": 99,
        "student_id": 5,
        "round_type": "technical",
        "subject": "Python",
        "difficulty": "beginner",
        "num_questions": 5,
        "status": "in_progress",
        "interview_mode": "course",
        "interview_style": "conversational",
    }
    captured_qa = {}

    def fake_eval(_round_type, _subject, _difficulty, qa_pairs, **_kwargs):
        captured_qa["pairs"] = qa_pairs
        return {
            "overall_score": 3.0,
            "technical_accuracy": 3.0,
            "communication_clarity": 5.0,
            "confidence": 5.0,
            "strengths": json.dumps(["Good understanding of Python lists."]),
            "weaknesses": json.dumps(["Review Python GIL (skipped).", "Review Python generators (answer revealed)."]),
            "feedback": "Good start on lists; review GIL and generators.",
        }

    def query_result(sql, _params=None, fetch=False, fetchone=False):
        compact = " ".join(sql.split())
        if compact.startswith("SELECT * FROM interviews"):
            return interview.copy(), 1
        if compact.startswith("SELECT question_order") or compact.startswith("SELECT id, question_order"):
            return [r.copy() for r in rows], len(rows)
        if "FROM ai_usage_records" in compact and fetch:
            return [], 0
        return None, 0

    client = app_module.app.test_client()
    with (
        patch("routes.interviews.db.query", side_effect=query_result),
        patch("routes.interviews.interview_evaluation_lock", return_value=nullcontext(True)),
        patch("routes.interviews.db.execute_update", return_value=1),
        patch("routes.interviews.groq_client.evaluate_interview", side_effect=fake_eval),
        patch("routes.interviews.finalize_open_focus_events", return_value={}),
        patch("routes.interviews.track_ai_usage", side_effect=lambda **_kw: nullcontext()),
        patch("routes.interviews.dashboard_cache.invalidate"),
    ):
        resp = client.post("/api/end_interview", json={"interview_id": 99})

    assert resp.status_code == 200
    payload = resp.get_json()
    assert payload["status_counts"] == {
        "correct": 1,
        "partially_correct": 1,
        "incorrect": 1,
        "skipped": 1,
        "revealed": 1,
        "timed_out": 0,
    }
    statuses_sent = [p["status"] for p in captured_qa["pairs"]]
    assert statuses_sent == ["answered", "answered", "skipped", "revealed", "answered"]

    # 5. Clarification-then-correct-answer prompt guidance does not penalize doubts
    captured_prompt = {}

    def capture_prompt(messages, **_kwargs):
        captured_prompt["system"] = messages[0]["content"]
        return json.dumps({
            "overall_score": 9.0,
            "technical_accuracy": 9.0,
            "communication_clarity": 9.0,
            "confidence": 9.0,
            "strengths": ["Clear explanation after clarifying the question."],
            "weaknesses": ["Continue practising timed explanations."],
            "feedback": "Strong answer.",
        })

    answer_evaluation.evaluate_interview(
        "technical",
        "Python",
        "beginner",
        [{"question": "What is a list?", "answer": "An ordered mutable sequence.", "status": "answered"}],
        chat_fn=capture_prompt,
        conversation=[
            {"speaker": "Interviewer", "text": "What is a list?"},
            {"speaker": "Candidate", "text": "Wait, do you mean Python lists?"},
            {"speaker": "Interviewer", "text": "Yes, Python lists."},
            {"speaker": "Candidate", "text": "An ordered mutable sequence."},
        ],
    )
    assert "never a weakness" in captured_prompt["system"]
    assert "subsequently answered correctly" in captured_prompt["system"]


def test_generate_ideal_answer_completes_sql_python_coding_and_truncated_responses():
    from ai import answer_evaluation
    import scoring

    # 1. SQL SELECT explanation (>35 words) is NOT truncated mid-sentence with "..."
    sql_explanation = (
        "A SQL SELECT statement is used to retrieve data from one or more tables in a database. "
        "It lets you choose specific columns or all columns using an asterisk, and filter rows with WHERE. "
        "For example, SELECT name, email FROM users WHERE active = 1; fetches active users. "
        "This makes SELECT the foundation for querying relational data."
    )
    sql_out = answer_evaluation.generate_ideal_answer(
        "What is a SQL SELECT statement used for?",
        "beginner",
        "technical",
        chat_fn=lambda _msgs: sql_explanation,
    )
    assert sql_out == sql_explanation
    assert not sql_out.endswith("...")

    # 2. Python concept explanation (>35 words) is not truncated
    py_explanation = (
        "A Python decorator is a function that takes another function and extends its behavior without modifying its source code. "
        "You apply it with the @decorator_name syntax above a function definition. "
        "For example, a logging decorator can print when a function starts and finishes. "
        "This keeps cross-cutting logic clean and reusable."
    )
    py_out = answer_evaluation.generate_ideal_answer(
        "What is a decorator in Python?",
        "beginner",
        "technical",
        chat_fn=lambda _msgs: py_explanation,
    )
    assert py_out == py_explanation

    # 3. Coding explanation preserves complete code blocks
    coding_explanation = (
        "You can reverse a list in Python using slicing.\n"
        "```python\n"
        "nums = [1, 2, 3]\n"
        "rev = nums[::-1]\n"
        "```\n"
        "This creates a new reversed list without mutating the original."
    )
    coding_out = answer_evaluation.generate_ideal_answer(
        "How do you reverse a list in Python?",
        "beginner",
        "technical",
        chat_fn=lambda _msgs: coding_explanation,
    )
    assert coding_out.count("```") == 2
    assert coding_out.endswith("original.")

    # 4. Incomplete/truncated LLM response triggers controlled continuation and finishes cleanly
    calls = []

    def truncated_then_completed(msgs):
        calls.append(msgs)
        if len(calls) == 1:
            return "A SQL SELECT statement retrieves data from a database. For example, if you want to"
        return "fetch all student names, you can write SELECT name FROM students; to read only that column."

    continued = answer_evaluation.generate_ideal_answer(
        "What is a SQL SELECT statement used for?",
        "beginner",
        "technical",
        chat_fn=truncated_then_completed,
    )
    assert len(calls) == 2
    assert continued.endswith("column.")
    assert "SELECT name FROM students;" in continued

    # 5. Revealed question is marked 'revealed' with 0 marks, not 'correct'
    scorecard, total_marks, max_marks = scoring.build_scorecard([
        {
            "id": 10,
            "question_order": 1,
            "question": "What is a SQL SELECT statement used for?",
            "answer": None,
            "is_followup": False,
            "verdict": None,
            "verdict_reason": "Answer revealed by interviewer.",
            "ideal_answer": sql_out,
            "timed_out": False,
            "processing_status": "revealed",
        }
    ])
    assert scorecard[0]["status"] == "revealed"
    assert scorecard[0]["verdict"] is None
    assert (total_marks, max_marks) == (0, 1)
