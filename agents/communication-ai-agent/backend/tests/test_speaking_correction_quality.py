from unittest.mock import patch

from app.services import groq_speaking


def test_1_genuine_grammar_mistake_returns_correction(app):
    llm_reply = (
        '{"intent":"ANSWER","should_end_session":false,'
        '"reaction":"Nice! What did you do there?",'
        '"corrected_answer":"Yesterday, I went to the office.",'
        '"explanation":"Use past tense went for yesterday.",'
        '"mistake_points":["go -> went"],'
        '"next_question":"What did you do there?",'
        '"scores":{"confidence":80,"fluency":80,"grammar":70,"overall":77}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=llm_reply):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Work", "What did you do yesterday?", "Yesterday I go to office.", []
            )
    assert res["feedback"]["corrected_answer"] == "Yesterday, I went to the office."
    assert res["feedback"]["has_errors"] is True
    assert res["feedback"]["correction_available"] is True


def test_2_already_correct_sentence_has_no_unnecessary_correction(app):
    llm_reply = (
        '{"intent":"ANSWER","should_end_session":false,'
        '"reaction":"Nice! Was it a busy day?",'
        '"corrected_answer":"I went to the office yesterday.",'
        '"explanation":"Added period.","mistake_points":[],'
        '"next_question":"Was it a busy day?",'
        '"scores":{"confidence":85,"fluency":85,"grammar":90,"overall":87}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=llm_reply):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Work", "How was yesterday?", "i went to the office yesterday", []
            )
    assert res["feedback"]["corrected_answer"] is None
    assert res["feedback"]["has_errors"] is False
    assert res["feedback"]["correction_available"] is False


def test_3_stylistic_rewrite_suppressed_for_grammatically_correct_sentence(app):
    captured = {}

    def fake_chat(system_prompt, _user_prompt, **_kwargs):
        captured["system_prompt"] = system_prompt
        return (
            '{"intent":"ANSWER","should_end_session":false,'
            '"reaction":"Great job! How did it feel to finish?",'
            '"corrected_answer":null,"explanation":"","mistake_points":[],'
            '"next_question":"How did it feel to finish?",'
            '"scores":{"confidence":90,"fluency":90,"grammar":90,"overall":90}}'
        )

    with app.app_context():
        with patch("app.services.groq_speaking._chat", side_effect=fake_chat):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Work", "Did you finish your task?", "I completed my work yesterday.", []
            )
    assert "NEVER generate stylistic rewrites" in captured["system_prompt"]
    assert res["feedback"]["corrected_answer"] is None
    assert res["feedback"]["has_errors"] is False


def test_4_trivial_short_acknowledgement_okay_has_no_correction(app):
    llm_reply = (
        '{"intent":"SHORT_ANSWER","should_end_session":false,'
        '"reaction":"Great! Let us keep going.",'
        '"corrected_answer":"Okay, I understand.",'
        '"explanation":"Expanded.","mistake_points":[],'
        '"next_question":"What did you do next?",'
        '"scores":{"confidence":80,"fluency":80,"grammar":85,"overall":82}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=llm_reply):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "easy", "Routine", "Shall we continue?", "Okay.", []
            )
    assert res["should_end_session"] is False
    assert res["feedback"]["corrected_answer"] is None
    assert res["feedback"]["has_errors"] is False


def test_5_short_answer_with_genuine_grammar_mistake_keeps_correction(app):
    llm_reply = (
        '{"intent":"SHORT_ANSWER","should_end_session":false,'
        '"reaction":"Got it!",'
        '"corrected_answer":"He goes.",'
        '"explanation":"Use goes with third-person singular he.",'
        '"mistake_points":["go -> goes"],'
        '"next_question":"Where does he go?",'
        '"scores":{"confidence":75,"fluency":75,"grammar":65,"overall":72}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=llm_reply):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "easy", "Family", "Does your brother go to college?", "He go.", []
            )
    assert res["feedback"]["corrected_answer"] == "He goes."
    assert res["feedback"]["has_errors"] is True


def test_6_question_intent_suppresses_correction_and_preserves_intent(app):
    llm_reply = (
        '{"intent":"QUESTION","should_end_session":false,'
        '"reaction":"Machine learning is a way computers learn patterns from data.",'
        '"corrected_answer":"Could you tell me what machine learning is?",'
        '"explanation":"Unneeded rewrite.","mistake_points":["style"],'
        '"next_question":"Have you ever used any ML tools?",'
        '"scores":{"confidence":80,"fluency":80,"grammar":80,"overall":80}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=llm_reply):
            res = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Tech", "What are you studying?", "What is machine learning?", []
            )
    assert res["intent"] == "QUESTION"
    assert res["feedback"]["corrected_answer"] is None
    assert res["feedback"]["has_errors"] is False


def test_7_8_9_clarification_dont_know_goodbye_suppress_correction(app):
    for intent, user_text in [
        ("CLARIFICATION", "What does routine mean?"),
        ("DONT_KNOW", "I do not know really."),
        ("GOODBYE", "I have to go now, bye."),
    ]:
        llm_reply = (
            f'{{"intent":"{intent}","should_end_session":{str(intent == "GOODBYE").lower()},'
            '"reaction":"Sure!","corrected_answer":"Some unnecessary rewrite.",'
            '"explanation":"Unneeded.","mistake_points":["x"],'
            '"next_question":"Shall we continue?",'
            '"scores":{"confidence":80,"fluency":80,"grammar":80,"overall":80}}'
        )
        with app.app_context():
            with patch("app.services.groq_speaking._chat", return_value=llm_reply):
                res = groq_speaking.process_speaking_turn_conversation_engine(
                    "topic", "medium", "Work", "Tell me more.", user_text, []
                )
        assert res["intent"] == intent
        assert res["feedback"]["corrected_answer"] is None
        assert res["feedback"]["has_errors"] is False


def test_10_completion_command_and_hallucinated_correction_rejected(app):
    completion_reply = (
        '{"intent":"ANSWER","should_end_session":false,'
        '"reaction":"Thanks!",'
        '"corrected_answer":"I went to the park, that is all.",'
        '"explanation":"Fixed.","mistake_points":[],'
        '"next_question":"Did you enjoy it?",'
        '"scores":{"confidence":80,"fluency":80,"grammar":80,"overall":80}}'
    )
    hallucinated_reply = (
        '{"intent":"ANSWER","should_end_session":false,'
        '"reaction":"Thanks!",'
        '"corrected_answer":"Quantum physics explains subatomic particles clearly.",'
        '"explanation":"Unrelated.","mistake_points":[],'
        '"next_question":"Did you enjoy it?",'
        '"scores":{"confidence":80,"fluency":80,"grammar":80,"overall":80}}'
    )
    with app.app_context():
        with patch("app.services.groq_speaking._chat", return_value=completion_reply):
            res_comp = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Park", "Where did you go?", "I go to park.", []
            )
        assert res_comp["feedback"]["corrected_answer"] is None

        with patch("app.services.groq_speaking._chat", return_value=hallucinated_reply):
            res_hal = groq_speaking.process_speaking_turn_conversation_engine(
                "topic", "medium", "Park", "Where did you go?", "I go to the park yesterday.", []
            )
        assert res_hal["feedback"]["corrected_answer"] is None
