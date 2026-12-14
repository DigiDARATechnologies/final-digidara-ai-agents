import pytest
from flask import Flask

from backend.app.services.question_validation import _validate_assumptions_and_scope, content_hash, missing_relation, normalize_question_text, questions_are_near_duplicates, validate_generated_item
from backend.app.services.test_generation import build_category_slots, demo_questions
from backend.app.utils.explanation import normalize_explanation
from backend.app.utils.security import clean_text


@pytest.mark.parametrize("first,second",[
    ("What is RAM?", "WHAT IS RAM?"),
    ("What is RAM?", "What   is   RAM?"),
    ("What is RAM?", "What is RAM"),
    ("Which OS component manages CPU scheduling? (Local practice abc123)", "Which OS component manages CPU scheduling? (Local practice xyz999)"),
])
def test_normalized_question_fingerprint_rejects_surface_variations(first,second):
    assert content_hash(first)==content_hash(second)
    assert questions_are_near_duplicates(first,second)


def test_near_duplicate_concept_is_rejected():
    assert questions_are_near_duplicates(
        "What is the purpose of RAM?",
        "What function does RAM perform in a computer?",
    )


def test_meaningfully_different_questions_remain_distinct():
    assert not questions_are_near_duplicates(
        "Which protocol automatically assigns IP addresses on a network?",
        "What is the main purpose of a database index?",
    )


def test_topic_alignment_rejects_oop_question_labeled_as_loops():
    with pytest.raises(ValueError, match="does not match"):
        _validate_assumptions_and_scope(
            "Which principle hides an object's internal state from callers?",
            {"A": "Encapsulation", "B": "Iteration", "C": "Sorting", "D": "Indexing"},
            "Technical Aptitude", "Loops",
        )


def test_topic_alignment_rejects_testing_question_labeled_as_variables():
    with pytest.raises(ValueError, match="does not match"):
        _validate_assumptions_and_scope(
            "Which practice checks a function in isolation with assertions?",
            {"A": "Unit testing", "B": "Variable assignment", "C": "Looping", "D": "Sorting"},
            "Technical Aptitude", "Variables & Data Types",
        )


def test_saved_skill_alignment_rejects_generic_question_with_skill_label():
    slot = {"category": "Technical Aptitude", "topic": "Programming Fundamentals", "difficulty": "Easy", "technical_skill": "Machine Learning"}
    item = {**slot, "question": "What does a function parameter provide?", "options": {"A": "Input", "B": "Output", "C": "A table", "D": "A file"}, "correct_answer": "A", "explanation": "A parameter provides input to a function."}
    with pytest.raises(ValueError, match="saved technical skill"):
        validate_generated_item(item, slot)


def test_saved_skill_alignment_rejects_power_bi_question_in_machine_learning_slot():
    slot = {"category": "Technical Aptitude", "topic": "Machine Learning Fundamentals", "difficulty": "Easy", "technical_skill": "Machine Learning", "technical_role_terms": ("python", "machine learning", "sql", "power bi")}
    item = {**slot, "question": "Which Power BI visualization best compares categories?", "options": {"A": "Bar chart", "B": "Slicer", "C": "Measure", "D": "Card"}, "correct_answer": "A", "explanation": "Machine learning is unrelated here; a bar chart is a Power BI visualization for comparing categories."}
    with pytest.raises(ValueError, match="does not match"):
        validate_generated_item(item, slot)


@pytest.mark.parametrize("category",[
    "Quantitative Aptitude", "Logical Reasoning", "Verbal Ability",
    "Analytical Reasoning", "Computer Fundamentals", "Technical Aptitude",
])
def test_local_category_fixture_produces_five_unique_sample_questions(category):
    app=Flask(__name__)
    with app.app_context():
        # The handcrafted demo fixture is a five-item validation sample. The
        # learner-facing Category Practice route uses live generation and does
        # not enable this local fallback.
        questions=demo_questions(build_category_slots(category,"Beginner")[:5])
    fingerprints=[content_hash(question["question"]) for question in questions]
    assert len(questions)==5
    assert len(fingerprints)==len(set(fingerprints))
    assert all("local practice" not in question["question"].casefold() for question in questions)


@pytest.mark.parametrize("topics",[
    # Random draws that used to fail: reworded fixtures stayed near duplicates.
    ["File Systems", "Network Topologies & Hardware Devices", "Computer Basics", "Software Types", "Cloud Computing Basics"],
    ["Computer Organization", "System Security", "Advanced OSI vs TCP/IP Models", "IP Addressing", "Advanced Networking"],
    ["CPU Scheduling Algorithms", "OSI vs TCP/IP Models", "Internet Basics", "Concurrency & Deadlocks", "Computer Basics"],
])
def test_alike_topics_still_get_five_different_sample_questions(topics):
    app=Flask(__name__)
    with app.app_context():
        questions=demo_questions(build_category_slots("Computer Fundamentals","Beginner",topics=topics)[:5])
    texts=[question["question"] for question in questions]
    assert len(texts)==5
    assert not any(questions_are_near_duplicates(first,second) for index,first in enumerate(texts) for second in texts[index+1:])


def test_a_question_needs_the_passage_or_data_it_refers_to():
    import pytest
    from backend.app.services.question_validation import missing_material

    for question in (
        "What tone does the author use in the passage?",
        "What is the main idea of the passage about climate change?",
        "In the passage, the author emphasizes teamwork. What is the main idea?",
        "Using the following table, which company grew fastest?",
    ):
        assert missing_material(question), question
    for question in (
        "Read the following passage: 'The cat sat on the mat. It was a sunny day.' What is the main idea?",
        "Identify the tone of the following passage: 'The sun set behind the mountains, casting a golden hue.'",
        "From the following table: Company A sold 120 units in Jan, 150 in Feb. Which grew?",
        "If 'CAT' is coded as '3120', what is the code for 'DOG'?",
        "Which of the following sentences uses the article correctly?",
        "In a pie chart, if 40% of the chart represents sales, what is the angle?",
    ):
        assert not missing_material(question), question


@pytest.mark.parametrize("text",[
    "If A > B, B < C, C > D, which of the following is true?",
    "If x < 5 and y > 3, what is true?",
    "If x<y and y>z, which holds?",
    "Is A<B>C possible?",
    "Which call creates a List<String> in Java?",
    "A <B, C> D",
])
def test_comparisons_are_not_mistaken_for_html_tags(text):
    assert clean_text(text)==text


@pytest.mark.parametrize("text,cleaned",[
    ("<b>Bold</b> word","Bold word"),
    ("Line<br/>break","Line<br/>break"),
    ("Line <br/> break","Line break"),
    ('<a href="https://x.test" target=_blank>link</a>',"link"),
    ("<script>alert(1)</script>x","alert(1)x"),
    ("<img src=x onerror=alert(1)>y","y"),
    ("<svg/onload=alert(1)>y","y"),
])
def test_real_html_tags_are_still_removed(text,cleaned):
    assert clean_text(text)==cleaned


def test_explanation_keeps_comparisons():
    assert normalize_explanation("Step 1: B < C and C > D. Step 2: so B < C.")=="Step 1: B < C and C > D.\nStep 2: so B < C."


def test_a_comparison_question_must_state_every_relation():
    for question in ("If A > B, B D, which of the following is true?","If P < Q, Q 5, which is true?"):
        assert missing_relation(question), question
    for question in (
        "If A > B, B < C, C > D, which of the following is true?",
        "If A > B, B >= D, which of the following is true?",
        "Which of A B C D is largest?",
        "In a pie chart, if 40% of the chart represents sales, what is the angle?",
    ):
        assert not missing_relation(question), question


def test_a_saved_question_with_a_lost_relation_is_rejected():
    slot={"category":"Logical Reasoning","topic":"Symbolic & Coded Inequalities","difficulty":"Medium"}
    item={**slot,"question":"If A > B, B D, which of the following is true?","options":{"A":"A > D","B":"B > D","C":"C < A","D":"D < B"},"correct_answer":"A","explanation":"A is greater than B, which is greater than D."}
    with pytest.raises(ValueError,match="no relation"):
        validate_generated_item(item,slot)


def test_terminating_decimal_rejects_unsimplified_terminating_distractor():
    from backend.app.services.question_validation import _validate_terminating_decimal_answer

    with pytest.raises(ValueError, match="unique valid fraction"):
        _validate_terminating_decimal_answer(
            "Which of the following fractions has a terminating decimal representation?",
            {"A": "3/40", "B": "7/28", "C": "5/12", "D": "11/14"},
            "A",
        )


def test_terminating_decimal_accepts_unique_simplified_terminating_fraction():
    from backend.app.services.question_validation import _validate_terminating_decimal_answer

    _validate_terminating_decimal_answer(
        "Which fraction will terminate as a decimal when expressed in simplest form?",
        {"A": "3/40", "B": "7/45", "C": "5/12", "D": "9/28"},
        "A",
    )


def test_non_terminating_decimal_validates_unique_repeating_fraction():
    from backend.app.services.question_validation import _validate_terminating_decimal_answer

    _validate_terminating_decimal_answer(
        "Which of the following fractions has a non-terminating repeating decimal?",
        {"A": "1/4", "B": "7/28", "C": "5/12", "D": "3/8"},
        "C",
    )


def test_matrix_dimension_is_not_treated_as_arithmetic_multiplication():
    from backend.app.services.question_validation import _validate_explicit_arithmetic_answer

    _validate_explicit_arithmetic_answer(
        "In a 3x3 matrix, each row contains a unique shape: circle, square, triangle. What is the missing shape?",
        {"A": "circle", "B": "square", "C": "triangle", "D": "hexagon"},
        "C",
    )


def test_inline_option_labels_in_question_stem_are_rejected():
    slot = {
        "category": "Analytical Reasoning",
        "topic": "Classification and rule matching",
        "difficulty": "Easy",
        "source_context": {"title": "Classification and rule matching", "takeaways": ["Group items by a shared rule"]},
    }
    item = {
        **slot,
        "question": "Which animal does not belong? A. Dolphin B. Shark C. Eagle D. Whale",
        "options": {"A": "Dolphin", "B": "Shark", "C": "Eagle", "D": "Whale"},
        "correct_answer": "C",
        "explanation": "Eagle is a bird, while the others live in water. Answer = Eagle.",
    }
    with pytest.raises(ValueError, match="inline option labels"):
        validate_generated_item(item, slot)


def test_redundant_letter_prefixes_are_stripped_when_all_options_have_them():
    slot = {
        "category": "Analytical Reasoning",
        "topic": "Classification and rule matching",
        "difficulty": "Easy",
        "source_context": {"title": "Classification and rule matching", "takeaways": ["Group items by a shared rule"]},
    }
    item = {
        **slot,
        "question": "Which of the following animals does not belong based on habitat?",
        "options": {"A": "A. Dolphin", "B": "C. Eagle", "C": "B. Shark", "D": "D. Whale"},
        "correct_answer": "B",
        "explanation": "Eagle is a bird, while the others live in water. Answer = Eagle.",
    }
    validated = validate_generated_item(item, slot)
    assert validated["options"] == {"A": "Dolphin", "B": "Eagle", "C": "Shark", "D": "Whale"}


@pytest.mark.parametrize(
    "question_text",
    [
        "Change the following sentence to indirect speech: \"She said, 'I will come tomorrow.'\"",
        "Convert the following sentence to reported speech: \"She said, 'I am going to the market.'\"",
    ],
)
def test_imperative_verbal_stems_ending_with_period_are_accepted(question_text):
    slot = {"category": "Verbal Ability", "topic": "Direct & Indirect Speech", "difficulty": "Easy"}
    item = {
        **slot,
        "question": question_text,
        "options": {
            "A": "She said that she would come the next day.",
            "B": "She said that she will come tomorrow.",
            "C": "She said that she comes tomorrow.",
            "D": "She said that she came tomorrow.",
        },
        "correct_answer": "A",
        "explanation": "The reporting verb is in the past tense, so the tense and time word shift. Answer = She said that she would come the next day.",
    }
    validated = validate_generated_item(item, slot)
    assert validated["correct_answer"] == "A"


def test_normal_english_word_something_is_not_rejected_as_placeholder():
    slot = {"category": "Verbal Ability", "topic": "Vocabulary in Context", "difficulty": "Easy"}
    item = {
        **slot,
        "question": "Which of the following words means 'to make something less severe'?",
        "options": {"A": "Exacerbate", "B": "Mitigate", "C": "Aggravate", "D": "Intensify"},
        "correct_answer": "B",
        "explanation": "Mitigate means to lessen the severity of a problem. Answer = Mitigate.",
    }
    validated = validate_generated_item(item, slot)
    assert validated["correct_answer"] == "B"


def test_coded_operator_question_skips_literal_arithmetic_check():
    from backend.app.services.question_validation import _validate_explicit_arithmetic_answer

    _validate_explicit_arithmetic_answer(
        "If + means -, - means x, x means /, and / means +, what is the value of 10 + 5 - 2 x 4 / 2?",
        {"A": "8", "B": "10", "C": "12", "D": "14"},
        "C",
    )


def test_explanation_percentage_multiplication_is_evaluated_correctly():
    from backend.app.services.question_validation import _validate_explanation_arithmetic

    _validate_explanation_arithmetic(
        "Step 1: Initial salt = 100 * 30% = 30. Salt after replacement = 30 * (90/100) = 27.\n"
        "Step 2: New concentration = (27 / 100) * 100% = 27%.\nStep 3: Answer = 27%.",
        {"A": "30%", "B": "33%", "C": "25%", "D": "27%"},
        "D",
    )


def test_explanation_integer_division_with_remainder_is_not_rejected():
    from backend.app.services.question_validation import _validate_explanation_arithmetic

    _validate_explanation_arithmetic(
        "45 ÷ 2 = 22 remainder 1. 22 ÷ 2 = 11 remainder 0. Reading remainders gives 101101. Answer = 101101.",
        {"A": "101101", "B": "101100", "C": "100101", "D": "110101"},
        "A",
    )
