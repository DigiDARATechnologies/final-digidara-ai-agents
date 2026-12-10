"""Mocked, low-cost regression cases for question quality across all categories.

Strict xfails document semantic failures that the current deterministic
validator cannot detect yet. They turn into test failures if the validator
starts detecting those cases but the corpus is not updated accordingly.
"""

import pytest
from flask import Flask

from backend.app.services import test_generation
from backend.app.services.question_validation import validate_generated_item


def _slot(category, topic, **extra):
    return {"category": category, "topic": topic, "difficulty": extra.pop("difficulty", "Medium"), **extra}


def _item(slot, question, options, answer, explanation):
    return {
        **slot,
        "question": question,
        "options": options,
        "correct_answer": answer,
        "explanation": explanation,
    }


def _assert_rejected_by_current_validator(case):
    slot, generated, error = case
    with pytest.raises(ValueError, match=error):
        validate_generated_item(generated, slot)


@pytest.mark.parametrize(
    "slot,generated,uniquely_correct",
    [
        (
            _slot("Quantitative Aptitude", "Average"),
            _item(
                _slot("Quantitative Aptitude", "Average"),
                "What is the average of 12 and 8?",
                {"A": "8", "B": "10", "C": "12", "D": "20"},
                "B",
                "Step 1: 12 + 8 = 20. Step 2: 20 / 2 = 10. Step 3: Answer = 10.",
            ),
            ["B"],
        ),
        (
            _slot("Logical Reasoning", "Direction Sense"),
            _item(
                _slot("Logical Reasoning", "Direction Sense"),
                "A person faces north and turns 90 degrees right. Which way now?",
                {"A": "North", "B": "East", "C": "South", "D": "West"},
                "B",
                "Turning right from north points east. Answer = East.",
            ),
            ["B"],
        ),
        (
            _slot("Logical Reasoning", "Symbolic & Coded Inequalities"),
            _item(
                _slot("Logical Reasoning", "Symbolic & Coded Inequalities"),
                "Given A > B, B > C, and C = D, which conclusion must be true?",
                {"A": "A > D", "B": "A = D", "C": "A < D", "D": "Cannot be determined"},
                "A",
                "The premises show A exceeds B and B exceeds C, while C equals D. Therefore A exceeds D. Answer = A > D.",
            ),
            ["A"],
        ),
        (
            _slot("Verbal Ability", "Basic Grammar"),
            _item(
                _slot("Verbal Ability", "Basic Grammar"),
                "Choose the grammatically correct sentence.",
                {
                    "A": "She goes to school every day.",
                    "B": "She go to school every day.",
                    "C": "She going to school every day.",
                    "D": "She gone to school every day.",
                },
                "A",
                "The singular subject she takes the verb goes in the present tense. Answer = She goes to school every day.",
            ),
            ["A"],
        ),
        (
            _slot("Verbal Ability", "Synonyms"),
            _item(
                _slot("Verbal Ability", "Synonyms"),
                "Which word is closest in meaning to concise?",
                {"A": "Brief", "B": "Noisy", "C": "Ancient", "D": "Rapid"},
                "A",
                "Concise means expressed in few words, which is brief. Answer = Brief.",
            ),
            ["A"],
        ),
        (
            _slot("Analytical Reasoning", "Ranking Analysis"),
            _item(
                _slot("Analytical Reasoning", "Ranking Analysis"),
                "Ravi ranks 4th and Leena ranks 9th in the same race. How many runners are between them?",
                {"A": "4", "B": "5", "C": "3", "D": "6"},
                "A",
                "Subtract the positions and exclude both named runners, leaving four between them. Answer = 4.",
            ),
            ["A"],
        ),
        (
            _slot("Analytical Reasoning", "Simple Arrangements"),
            _item(
                _slot("Analytical Reasoning", "Simple Arrangements"),
                "In how many orders can three distinct books be arranged in one row?",
                {"A": "3", "B": "6", "C": "9", "D": "12"},
                "B",
                "There are three choices for first place, then two, then one, giving six orders. Answer = 6.",
            ),
            ["B"],
        ),
        (
            _slot("Analytical Reasoning", "Simple Data Analysis"),
            _item(
                _slot("Analytical Reasoning", "Simple Data Analysis"),
                "A class has 40 students; 25 passed math, 20 passed science, and 10 passed both. How many passed at least one?",
                {"A": "35", "B": "45", "C": "15", "D": "10"},
                "A",
                "Inclusion-exclusion gives 25 + 20 - 10 = 35 students passing at least one subject. Answer = 35.",
            ),
            ["A"],
        ),
        (
            _slot("Computer Fundamentals", "Computer Hardware"),
            _item(
                _slot("Computer Fundamentals", "Computer Hardware"),
                "Which component executes arithmetic and logical operations?",
                {"A": "CPU", "B": "RAM", "C": "SSD", "D": "Power supply"},
                "A",
                "The CPU's arithmetic logic unit performs arithmetic and logical operations. Answer = CPU.",
            ),
            ["A"],
        ),
        (
            _slot("Computer Fundamentals", "Memory & Storage"),
            _item(
                _slot("Computer Fundamentals", "Memory & Storage"),
                "Which component temporarily stores data that the CPU is actively using?",
                {"A": "RAM", "B": "ROM", "C": "SSD", "D": "Power supply"},
                "A",
                "RAM temporarily holds the data a CPU is actively using. Answer = RAM.",
            ),
            ["A"],
        ),
        (
            _slot("Technical Aptitude", "Programming Fundamentals", technical_language="Java"),
            _item(
                _slot("Technical Aptitude", "Programming Fundamentals", technical_language="Java"),
                "Which statement about Java int variables is correct?",
                {"A": "They store whole-number values.", "B": "They store only text.", "C": "They cannot be assigned.", "D": "They always store decimals."},
                "A",
                "Java int variables represent signed whole-number values. Answer = They store whole-number values.",
            ),
            ["A"],
        ),
    ],
    ids=[
        "quantitative-average",
        "logical-direction-control",
        "logical-established-inequality",
        "verbal-grammar",
        "verbal-vocabulary",
        "analytical-ranking",
        "analytical-arrangement",
        "analytical-data-interpretation",
        "computer-fundamentals",
        "computer-verified-ram-fact",
        "technical-concept",
    ],
)
def test_valid_quality_corpus_has_one_expected_answer_and_passes(slot, generated, uniquely_correct):
    # The expected answer list is the case's independent oracle. It protects
    # the valid controls from being made stricter without good reason.
    assert uniquely_correct == [generated["correct_answer"]]
    assert validate_generated_item(generated, slot)["correct_answer"] == generated["correct_answer"]


def test_quantitative_incorrect_answer_and_explanation_are_rejected():
    slot = _slot("Quantitative Aptitude", "Average")
    generated = _item(
        slot,
        "What is 12 plus 8?",
        {"A": "18", "B": "19", "C": "20", "D": "21"},
        "A",
        "Step 1: 12 + 8 = 20. Step 2: The sum is 20. Step 3: Answer = 18.",
    )
    with pytest.raises(ValueError, match="calculable question result|does not derive correct option"):
        validate_generated_item(generated, slot)


def test_quantitative_ambiguous_missing_rate_is_a_known_validator_gap():
    slot = _slot("Quantitative Aptitude", "Time & Distance")
    generated = _item(
        slot,
        "A car travels 60 kilometers. How long does the trip take?",
        {"A": "1 hour", "B": "2 hours", "C": "3 hours", "D": "4 hours"},
        "A",
        "The trip duration is one hour based on the stated travel information. Answer = 1 hour.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_logical_wrong_direction_calculation_should_be_rejected():
    slot = _slot("Logical Reasoning", "Direction Sense")
    generated = _item(
        slot,
        "A person faces north, turns 90 degrees right, then 180 degrees left. Which way now?",
        {"A": "North", "B": "East", "C": "South", "D": "West"},
        "C",
        "The right turn reaches east and the left turn results in south. Answer = South.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_logical_direction_validator_accepts_correct_chained_turns():
    slot = _slot("Logical Reasoning", "Direction Sense")
    generated = _item(
        slot,
        "A person faces north, turns 90 degrees right, then 180 degrees left. Which way now?",
        {"A": "North", "B": "East", "C": "South", "D": "West"},
        "D",
        "The right turn reaches east, then a 180-degree left turn points west. Answer = West.",
    )
    assert validate_generated_item(generated, slot)["correct_answer"] == "D"


@pytest.mark.xfail(strict=True, reason="Current validator cannot determine the odd item from overlapping vehicle attributes")
def test_logical_ambiguous_odd_one_out_should_be_rejected():
    slot = _slot("Logical Reasoning", "Odd One Out")
    generated = _item(
        slot,
        "Which vehicle does not belong with the other vehicles?",
        {"A": "Bicycle", "B": "Car", "C": "Motorcycle", "D": "Truck"},
        "B",
        "A car is enclosed and has four wheels, unlike the other vehicles. Answer = Car.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_inequality_rejects_unsupported_and_accepts_established_conclusion():
    slot = _slot("Logical Reasoning", "Symbolic & Coded Inequalities")
    question = "Given A > B, B < C, and C = D, which conclusion must be true?"
    options = {"A": "A > D", "B": "A = D", "C": "A < D", "D": "Cannot be determined"}
    unsupported = _item(slot, question, options, "A", "The premises compare each pair but do not establish a relation between A and D. Therefore A exceeds D. Answer = A > D.")
    established = _item(
        slot,
        "Given A > B, B > C, and C = D, which conclusion must be true?",
        options,
        "A",
        "The premises show A exceeds B and B exceeds C, while C equals D. Therefore A exceeds D. Answer = A > D.",
    )
    with pytest.raises(ValueError, match="not established"):
        validate_generated_item(unsupported, slot)
    assert validate_generated_item(established, slot)["correct_answer"] == "A"


@pytest.mark.xfail(strict=True, reason="Current validator checks option uniqueness textually, not semantic overlap")
def test_verbal_synonym_question_with_multiple_correct_options_should_be_rejected():
    slot = _slot("Verbal Ability", "Synonyms")
    generated = _item(
        slot,
        "Which word is closest in meaning to quick?",
        {"A": "Fast", "B": "Rapid", "C": "Swift", "D": "Careful"},
        "A",
        "Fast, rapid, and swift all describe quick movement, so fast is the selected answer. Answer = Fast.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_analytical_data_interpretation_rejects_wrong_key_and_explanation():
    slot = _slot("Analytical Reasoning", "Simple Data Analysis")
    generated = _item(
        slot,
        "A class has 40 students; 25 passed math, 20 passed science, and 10 passed both. How many passed at least one?",
        {"A": "35", "B": "45", "C": "15", "D": "10"},
        "D",
        "Inclusion-exclusion gives 25 + 20 - 10 = 35 students passing at least one subject. Answer = 10.",
    )
    with pytest.raises(ValueError, match="two-set result"):
        validate_generated_item(generated, slot)


def test_computer_fundamentals_wrong_factual_key_should_be_rejected():
    slot = _slot("Computer Fundamentals", "Memory & Storage")
    generated = _item(
        slot,
        "Which component temporarily stores data that the CPU is actively using?",
        {"A": "RAM", "B": "ROM", "C": "SSD", "D": "Power supply"},
        "C",
        "An SSD temporarily stores the data actively used by the CPU. Answer = SSD.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_technical_code_output_question_with_valid_java_syntax_is_accepted():
    slot = _slot("Technical Aptitude", "Output Prediction", technical_language="Java", difficulty="Easy")
    generated = _item(
        slot,
        "What does this Java program print?\n```java\npublic class Main {\n  public static void main(String[] args) {\n    int x = 2;\n    int y = 3;\n    System.out.println(x + y);\n  }\n}\n```",
        {"A": "5", "B": "6", "C": "23", "D": "Compilation error"},
        "A",
        "The addition is evaluated before println displays the result. Answer = 5.",
    )
    assert validate_generated_item(generated, slot)["correct_answer"] == "A"


def test_technical_code_with_wrong_language_fence_is_rejected():
    slot = _slot("Technical Aptitude", "Output Prediction", technical_language="Java", difficulty="Easy")
    generated = _item(
        slot,
        "What does this program print?\n```python\nprint(2 + 3)\n```",
        {"A": "5", "B": "6", "C": "23", "D": "An error"},
        "A",
        "The addition is evaluated before the output is displayed. Answer = 5.",
    )
    with pytest.raises(ValueError, match="language must be java"):
        validate_generated_item(generated, slot)


def test_technical_invalid_java_syntax_should_be_rejected():
    slot = _slot("Technical Aptitude", "Output Prediction", technical_language="Java", difficulty="Easy")
    generated = _item(
        slot,
        "What does this Java program print?\n```java\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(2 + );\n  }\n}\n```",
        {"A": "5", "B": "6", "C": "23", "D": "Compilation error"},
        "D",
        "The addition expression is incomplete, so this Java program does not compile. Answer = Compilation error.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_technical_code_with_incorrect_output_key_should_be_rejected():
    slot = _slot("Technical Aptitude", "Output Prediction", technical_language="Java", difficulty="Easy")
    generated = _item(
        slot,
        "What does this Java program print?\n```java\npublic class Main {\n  public static void main(String[] args) {\n    int x = 2;\n    int y = 3;\n    System.out.println(x + y);\n  }\n}\n```",
        {"A": "5", "B": "6", "C": "23", "D": "Compilation error"},
        "B",
        "Adding two and three produces six, which the program prints. Answer = 6.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def test_supported_java_expression_subset_skips_unrecognized_valid_constructs():
    slot = _slot("Technical Aptitude", "Output Prediction", technical_language="Java", difficulty="Easy")
    generated = _item(
        slot,
        "What does this Java program print?\n```java\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(Math.max(2, 3));\n  }\n}\n```",
        {"A": "2", "B": "3", "C": "5", "D": "Compilation error"},
        "B",
        "Math.max returns the larger of its two arguments, which is three. Answer = 3.",
    )
    assert validate_generated_item(generated, slot)["correct_answer"] == "B"


def test_duplicate_options_are_rejected_but_valid_distinct_options_pass():
    slot = _slot("Verbal Ability", "Synonyms")
    generated = _item(
        slot,
        "Which word is closest in meaning to concise?",
        {"A": "Brief", "B": "brief!", "C": "Noisy", "D": "Ancient"},
        "A",
        "Concise means expressed in few words, which is brief. Answer = Brief.",
    )
    with pytest.raises(ValueError, match="unique and non-empty"):
        validate_generated_item(generated, slot)


@pytest.mark.xfail(strict=True, reason="Current validator does not detect semantically overlapping but textually distinct choices")
def test_overlapping_options_with_more_than_one_correct_answer_should_be_rejected():
    slot = _slot("Computer Fundamentals", "Computer Basics")
    generated = _item(
        slot,
        "Which of these are input devices?",
        {"A": "Keyboard", "B": "Mouse", "C": "Keyboard and mouse", "D": "Monitor"},
        "C",
        "Both keyboard and mouse are input devices, so their combined choice is correct. Answer = Keyboard and mouse.",
    )
    with pytest.raises(ValueError):
        validate_generated_item(generated, slot)


def _batch_item(question, correct, distractors, step_1, step_2):
    return {
        "question": question,
        "correct_option": correct,
        "distractors": distractors,
        "reason": "",
        "calculation_step_1": step_1,
        "calculation_step_2": step_2,
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
    }


def test_source_grounded_retry_keeps_valid_slot_and_original_source_assignment(monkeypatch):
    slots = [
        {
            **_slot("Quantitative Aptitude", "Average"),
            "source_context": {"title": "Average lesson", "takeaways": ["Mean equals sum divided by count"]},
        },
        {
            **_slot("Quantitative Aptitude", "Percentages"),
            "source_context": {"title": "Percentages lesson", "takeaways": ["Percent means per hundred"]},
        },
    ]
    prompts = []
    responses = [
        {
            "questions": [
                _batch_item("What is the average of 12 and 8?", "10", ["8", "12", "20"], "12 + 8 = 20", "20 / 2 = 10"),
                _batch_item("What is 25% of 80?", "18", ["20", "15", "25"], "25% of 80 = 20", "The value is 20"),
            ]
        },
        {
            "questions": [
                _batch_item("What is 25% of 80?", "20", ["18", "15", "25"], "25% of 80 = 20", "The value is 20"),
            ]
        },
    ]

    def fake_completion(_system, prompt, *_args, **_kwargs):
        prompts.append(prompt)
        return responses.pop(0), {"model": "mock", "input_tokens": 2, "output_tokens": 2, "total_tokens": 4}

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="mock-key",
        OPENAI_MODEL="mock",
        ALLOW_DEMO_QUESTIONS=True,
        OPENAI_TIMEOUT_SECONDS=1,
        QUESTION_GENERATION_MAX_COMPLETION_TOKENS=4096,
    )
    with app.app_context():
        questions, model, _usage = test_generation.generate_questions(
            slots, max_validation_attempts=2,
        )

    source_ids = [source["source_id"] for source in test_generation._prompt_source_representation(slots)[1]]
    assert len(questions) == 2 and model == "mock"
    assert questions[0]["question"] == "What is the average of 12 and 8?"
    assert questions[1]["question"] == "What is 25% of 80?"
    assert len(prompts) == 2
    assert source_ids[0] in prompts[0] and source_ids[1] in prompts[0]
    assert source_ids[1] in prompts[1] and source_ids[0] not in prompts[1]
    assert "Average lesson" not in prompts[1]
    assert "Percentages lesson" in prompts[1]


def test_source_grounded_invalid_output_does_not_use_generic_fallback(monkeypatch):
    slot = {
        **_slot("Quantitative Aptitude", "Percentages"),
        "source_context": {"title": "Percentages lesson", "takeaways": ["Percent means per hundred"]},
    }
    calls = []

    def invalid_completion(*_args, **_kwargs):
        calls.append(True)
        return {
            "questions": [
                _batch_item("What is 25% of 80?", "18", ["20", "15", "25"], "25% of 80 = 20", "The value is 20")
            ]
        }, {"model": "mock", "input_tokens": 1, "output_tokens": 1, "total_tokens": 2}

    monkeypatch.setattr(test_generation, "json_completion", invalid_completion)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="mock-key", OPENAI_MODEL="mock", ALLOW_DEMO_QUESTIONS=True)
    with app.app_context(), pytest.raises(ValueError, match="failed validation"):
        test_generation.generate_questions([slot], max_validation_attempts=1)
    assert len(calls) == 1
