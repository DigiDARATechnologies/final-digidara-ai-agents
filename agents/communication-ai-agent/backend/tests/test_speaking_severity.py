import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services import groq_speaking


def _mock_engine(monkeypatch, payload):
    monkeypatch.setattr(
        groq_speaking,
        "_chat",
        lambda *args, **kwargs: json.dumps(payload),
    )


def test_severity_none_suppresses_correction_and_preserves_scores(monkeypatch):
    _mock_engine(
        monkeypatch,
        {
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "Nice! Sounds like a productive day.",
            "severity": "none",
            "corrected_answer": None,
            "better_natural_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": "What did you work on?",
            "detected_new_topic": None,
            "scores": {"confidence": 85, "fluency": 88, "grammar": 92, "overall": 88},
        },
    )
    res = groq_speaking.process_speaking_turn_conversation_engine(
        mode="daily",
        difficulty="medium",
        topic_title="Daily Routine",
        current_question="What did you do yesterday?",
        answer="I went to the office yesterday.",
        history=[],
    )
    fb = res["feedback"]
    assert fb["severity"] == "none"
    assert fb["corrected_answer"] is None
    assert fb["better_natural_answer"] is None
    assert fb["has_errors"] is False
    assert fb["scores"]["overall"] == 88


def test_severity_minor_ignores_correction_and_preserves_scores(monkeypatch):
    _mock_engine(
        monkeypatch,
        {
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "That's great! Having siblings is wonderful.",
            "severity": "minor",
            "corrected_answer": "I have two brothers.",
            "better_natural_answer": "I have two brothers.",
            "explanation": "Use 'have' instead of 'am having'.",
            "mistake_points": ["Use 'have' for possession."],
            "next_question": "Are you close to them?",
            "detected_new_topic": None,
            "scores": {"confidence": 82, "fluency": 80, "grammar": 76, "overall": 79},
        },
    )
    res = groq_speaking.process_speaking_turn_conversation_engine(
        mode="daily",
        difficulty="medium",
        topic_title="Family",
        current_question="Tell me about your family.",
        answer="I am having two brothers.",
        history=[],
    )
    fb = res["feedback"]
    assert fb["severity"] == "minor"
    assert fb["corrected_answer"] is None
    assert fb["better_natural_answer"] is None
    assert fb["has_errors"] is False
    assert fb["explanation"] == ""
    assert fb["scores"]["grammar"] == 76


def test_severity_medium_returns_better_way_to_say_it(monkeypatch):
    _mock_engine(
        monkeypatch,
        {
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "Going to the office keeps things structured!",
            "severity": "medium",
            "corrected_answer": "Yesterday, I went to the office.",
            "better_natural_answer": "Yesterday, I went to the office.",
            "explanation": "Use past tense 'went' for yesterday.",
            "mistake_points": ["Use 'went' for a finished past action."],
            "next_question": "How was your commute?",
            "detected_new_topic": None,
            "scores": {"confidence": 78, "fluency": 75, "grammar": 68, "overall": 74},
        },
    )
    res = groq_speaking.process_speaking_turn_conversation_engine(
        mode="daily",
        difficulty="medium",
        topic_title="Work",
        current_question="What did you do yesterday?",
        answer="Yesterday I go to office.",
        history=[],
    )
    fb = res["feedback"]
    assert fb["severity"] == "medium"
    assert fb["corrected_answer"] == "Yesterday, I went to the office."
    assert fb["better_natural_answer"] == "Yesterday, I went to the office."
    assert fb["has_errors"] is True
    assert fb["scores"]["overall"] == 74


def test_severity_major_returns_corrected_sentence_only_without_explanation(monkeypatch):
    _mock_engine(
        monkeypatch,
        {
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "I understand what you mean!",
            "severity": "major",
            "corrected_answer": "I didn't go there because I didn't know.",
            "better_natural_answer": "Should be cleared",
            "explanation": "Should not be shown for major",
            "mistake_points": ["Should not be shown"],
            "next_question": "What happened next?",
            "detected_new_topic": None,
            "scores": {"confidence": 65, "fluency": 62, "grammar": 48, "overall": 58},
        },
    )
    res = groq_speaking.process_speaking_turn_conversation_engine(
        mode="daily",
        difficulty="medium",
        topic_title="Daily Life",
        current_question="Why didn't you go?",
        answer="I didn't went there because I was not know.",
        history=[],
    )
    fb = res["feedback"]
    assert fb["severity"] == "major"
    assert fb["corrected_answer"] == "I didn't go there because I didn't know."
    assert fb["better_natural_answer"] is None
    assert fb["explanation"] == ""
    assert fb["mistake_points"] == []
    assert fb["has_errors"] is True


def test_severity_suppressed_for_non_answer_intents(monkeypatch):
    for intent, msg in [
        ("QUESTION", "What is machine learning?"),
        ("DONT_KNOW", "I don't know."),
        ("SHORT_ANSWER", "Okay."),
    ]:
        _mock_engine(
            monkeypatch,
            {
                "intent": intent,
                "should_end_session": False,
                "reaction": "Sure, let's look at that simply.",
                "severity": "medium",
                "corrected_answer": "Something else",
                "next_question": None,
                "scores": {"confidence": 80, "fluency": 80, "grammar": 80, "overall": 80},
            },
        )
        res = groq_speaking.process_speaking_turn_conversation_engine(
            mode="daily",
            difficulty="medium",
            topic_title="Tech",
            current_question="Tell me about AI.",
            answer=msg,
            history=[],
        )
        fb = res["feedback"]
        assert fb["severity"] == "none"
        assert fb["corrected_answer"] is None
        assert fb["scores"]["overall"] is None


def test_normalize_feedback_respects_minor_and_major_severity():
    minor = groq_speaking._normalize_feedback(
        {
            "has_errors": True,
            "severity": "minor",
            "corrected_answer": "I have two brothers.",
            "explanation": "Minor wording note.",
            "mistakes": [{"incorrect": "am having", "correct": "have", "explanation": "Stative verb"}],
            "scores": {"confidence": 80, "fluency": 80, "grammar": 78, "overall": 79},
        },
        "daily",
        "I am having two brothers.",
    )
    assert minor["severity"] == "minor"
    assert minor["has_errors"] is False
    assert minor["corrected_answer"] is None

    major = groq_speaking._normalize_feedback(
        {
            "has_errors": True,
            "severity": "major",
            "corrected_answer": "I didn't go there because I didn't know.",
            "explanation": "Unused explanation",
            "mistakes": [],
            "scores": {"confidence": 65, "fluency": 62, "grammar": 48, "overall": 58},
        },
        "daily",
        "I didn't went there because I was not know.",
    )
    assert major["severity"] == "major"
    assert major["has_errors"] is True
    assert major["corrected_answer"] == "I didn't go there because I didn't know."
    assert major["explanation"] == ""
    assert major["mistake_points"] == []


def test_severity_prompt_includes_calibration_examples_and_five_examples(monkeypatch):
    captured_prompts = []

    def _fake_chat(system_prompt, user_msg, **kwargs):
        captured_prompts.append(system_prompt)
        if "My life is full, fully happy." in user_msg:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "I'm glad things feel happy for you!",
                "severity": "medium",
                "corrected_answer": "My life is full and very happy.",
                "better_natural_answer": "My life is full and very happy.",
                "explanation": "Use 'and very happy' instead of 'full, fully happy'.",
                "mistake_points": ["'Full, fully happy' sounds repetitive."],
                "next_question": "What made you happiest recently?",
                "scores": {"confidence": 80, "fluency": 76, "grammar": 72, "overall": 76},
            })
        if "I think will be the historical events." in user_msg:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "That sounds like a big moment to think about.",
                "severity": "major",
                "corrected_answer": "I think there will be historical events.",
                "better_natural_answer": None,
                "explanation": "",
                "mistake_points": [],
                "next_question": "What kind of events do you expect?",
                "scores": {"confidence": 70, "fluency": 65, "grammar": 52, "overall": 62},
            })
        return json.dumps({
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "Got it, thanks for sharing!",
            "severity": "none",
            "corrected_answer": None,
            "better_natural_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": "Can you tell me a little more?",
            "scores": {"confidence": 80, "fluency": 80, "grammar": 85, "overall": 82},
        })

    monkeypatch.setattr(groq_speaking, "_chat", _fake_chat)

    cases = [
        ("Everything.", "none", None, None),
        ("Some good, some bad.", "none", None, None),
        ("My life is full, fully happy.", "medium", "My life is full and very happy.", "My life is full and very happy."),
        ("I think will be the historical events.", "major", "I think there will be historical events.", None),
        ("Okay, okay.", "none", None, None),
    ]
    for ans, exp_sev, exp_corr, exp_better in cases:
        res = groq_speaking.process_speaking_turn_conversation_engine(
            mode="daily",
            difficulty="medium",
            topic_title="Daily Life",
            current_question="How are things going?",
            answer=ans,
            history=[],
        )
        fb = res["feedback"]
        assert fb["severity"] == exp_sev
        assert fb["corrected_answer"] == exp_corr
        assert fb["better_natural_answer"] == exp_better
        assert fb["scores"]["overall"] is not None

    assert captured_prompts
    assert '"My life is full, fully happy." -> medium' in captured_prompts[0]
    assert '"I think will be the historical events." -> major' in captured_prompts[0]


def test_sentence_by_sentence_prompt_and_long_multi_sentence_correction(monkeypatch):
    captured = []

    def _fake_chat(system_prompt, user_msg, **kwargs):
        captured.append((system_prompt, kwargs))
        return json.dumps({
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "You raise an important point about human empathy.",
            "severity": "medium",
            "corrected_answer": (
                "I understand what you are talking about. "
                "I know that requiring emotional understanding and personal passion is much more important. "
                "Mostly, humans have this sense."
            ),
            "better_natural_answer": (
                "I understand what you are talking about. "
                "I know that emotional understanding and personal passion are much more important. "
                "Humans naturally have this sense."
            ),
            "explanation": "Fixed agreement and phrasing across all three sentences.",
            "mistake_points": [
                "Use singular 'is' after 'requiring ...'.",
                "Use 'are much more important' or 'is much more important'.",
                "Use 'Humans have' instead of 'humans are having'.",
            ],
            "next_question": "How can people build more empathy at work?",
            "scores": {"confidence": 80, "fluency": 74, "grammar": 68, "overall": 74},
        })

    monkeypatch.setattr(groq_speaking, "_chat", _fake_chat)
    long_answer = (
        "I get it, what you are talking about. "
        "I know requiring the emotional understanding and personal passions are much important. "
        "Mostly the humans are having this sense."
    )
    res = groq_speaking.process_speaking_turn_conversation_engine(
        mode="topic",
        difficulty="medium",
        topic_title="AI and Robots",
        current_question="What human skills remain essential?",
        answer=long_answer,
        history=[],
    )
    fb = res["feedback"]
    assert fb["severity"] == "medium"
    assert fb["has_errors"] is True
    assert "I understand what you are talking about." in fb["better_natural_answer"]
    assert "much more important" in fb["better_natural_answer"]
    assert "Humans naturally have this sense." in fb["better_natural_answer"]
    assert fb["scores"] == {"confidence": 80, "fluency": 74, "grammar": 68, "overall": 74}

    system_prompt, kwargs = captured[0]
    assert "SENTENCE-BY-SENTENCE ANALYSIS" in system_prompt
    assert "Identify every sentence in the answer." in system_prompt or "Evaluate every sentence independently." in system_prompt
    assert kwargs.get("max_tokens") == 600
    assert kwargs.get("temperature") == 0.4


def test_session_52_failed_utterances_and_prompt_refinement(monkeypatch):
    captured = []

    def _fake_chat(system_prompt, user_msg, **kwargs):
        captured.append((system_prompt, kwargs))
        if "And this please have some emotions also." in user_msg:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "Food really brings out warm memories and feelings!",
                "severity": "major",
                "corrected_answer": (
                    "How did you feel connected to the food? "
                    "Please include some emotions as well. "
                    "What did you think about the food?"
                ),
                "better_natural_answer": None,
                "explanation": "",
                "mistake_points": [],
                "next_question": "What dish reminds you of home?",
                "scores": {"confidence": 78, "fluency": 72, "grammar": 56, "overall": 69},
            })
        if "Colors, flavors, transport to different place." in user_msg:
            return json.dumps({
                "intent": "ANSWER",
                "should_end_session": False,
                "reaction": "Vibrant colors and flavors really do take you somewhere special.",
                "severity": "medium",
                "corrected_answer": (
                    "Colors and flavors transport you to a different place. "
                    "What did you think about that unique experience? "
                    "Of course, feel it deeply."
                ),
                "better_natural_answer": (
                    "Colors and flavors transport you to a different place. "
                    "What did you think about that unique experience? "
                    "Of course, experience it deeply with emotion."
                ),
                "explanation": "Add missing subject/article in the first sentence.",
                "mistake_points": ["Use 'transport you to a different place'."],
                "next_question": "Which flavor stands out most to you?",
                "scores": {"confidence": 80, "fluency": 76, "grammar": 72, "overall": 76},
            })
        return json.dumps({
            "intent": "ANSWER",
            "should_end_session": False,
            "reaction": "Got it!",
            "severity": "none",
            "corrected_answer": None,
            "better_natural_answer": None,
            "explanation": "",
            "mistake_points": [],
            "next_question": None,
            "scores": {"confidence": 82, "fluency": 82, "grammar": 85, "overall": 83},
        })

    monkeypatch.setattr(groq_speaking, "_chat", _fake_chat)

    res_major = groq_speaking.process_speaking_turn_conversation_engine(
        mode="topic",
        difficulty="medium",
        topic_title="playful roles in conversation",
        current_question="Tell me about the food.",
        answer="So what did you feel connected with the food? And this please have some emotions also. What did you think about the food?",
        history=[],
    )
    fb_major = res_major["feedback"]
    assert fb_major["severity"] == "major"
    assert fb_major["corrected_answer"] == (
        "How did you feel connected to the food? "
        "Please include some emotions as well. "
        "What did you think about the food?"
    )
    assert fb_major["better_natural_answer"] is None
    assert fb_major["explanation"] == ""
    assert fb_major["scores"] == {"confidence": 78, "fluency": 72, "grammar": 56, "overall": 69}

    res_medium = groq_speaking.process_speaking_turn_conversation_engine(
        mode="topic",
        difficulty="medium",
        topic_title="playful roles in conversation",
        current_question="What makes it special?",
        answer="Colors, flavors, transport to different place. What did you think about a unique experience? Of course, deeply with feelings.",
        history=[],
    )
    fb_medium = res_medium["feedback"]
    assert fb_medium["severity"] == "medium"
    assert "Colors and flavors transport you to a different place." in fb_medium["better_natural_answer"]
    assert fb_medium["scores"] == {"confidence": 80, "fluency": 76, "grammar": 72, "overall": 76}

    system_prompt, kwargs = captured[0]
    assert "Evaluate every sentence independently." in system_prompt
    assert "articles" in system_prompt
    assert '"severity":"none|minor|medium|major"' in system_prompt
    assert kwargs.get("max_tokens") == 600
    assert kwargs.get("temperature") == 0.4
