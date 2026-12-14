import json
import time

from flask import Flask

from backend.app.services import test_generation, test_question_service
from backend.app.services.question_diversity import (
    assign_question_focuses,
    build_focus_pool,
    extract_lesson_concepts,
    rotate_slot_focus,
)
from backend.app.services.test_generation import build_category_slots


def _make_app():
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="gpt-4o-mini",
        ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=3,
        QUESTION_GENERATION_PARALLEL_CHUNKS=2,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        OPENAI_BATCH_TIMEOUT_SECONDS=15,
        QUESTION_GENERATION_MAX_COMPLETION_TOKENS=4096,
    )
    return app


def test_extracts_concepts_from_varied_lesson_structures():
    quant_source = {
        "title": "Percentages",
        "takeaways": [
            "Percent means out of 100: x% of y is x times y divided by 100",
            "Percentage change is change divided by the original value",
            "Successive changes multiply; they do not add",
        ],
        "formulas": "x% of y = (x * y) / 100 | Percentage change = (new - old) / old * 100",
        "example": "A price rises from 40 to 50. Change = 10, so 25%.",
    }
    verbal_source = {
        "title": "Subject-Verb Agreement",
        "takeaways": [
            "Singular subjects take singular verbs; plural subjects take plural verbs",
            "Collective nouns usually take a singular verb unless members act individually",
        ],
    }
    synthetic_source = {
        "title": "Custom Topic",
        "takeaways": ["Alpha rule governs beta output when gamma is constant"],
        "formulas": "Output = Alpha * Beta",
    }

    quant_concepts = extract_lesson_concepts(quant_source)
    verbal_concepts = extract_lesson_concepts(verbal_source)
    synthetic_concepts = extract_lesson_concepts(synthetic_source)

    assert len(quant_concepts) >= 4
    assert any("Successive changes multiply" in c for c in quant_concepts)
    assert len(verbal_concepts) == 2
    assert len(synthetic_concepts) == 2
    assert all("Custom Topic" not in c for c in synthetic_concepts)


def test_valid_lens_filtering_does_not_apply_reverse_lens_to_non_relational_concept():
    non_relational = {
        "title": "Vocabulary",
        "takeaways": ["Memorize root meanings"],
    }
    pool = build_focus_pool(non_relational)
    assert len(pool) == 2
    assert all("Reverse reasoning" not in item for item in pool)
    assert all("Comparison" not in item for item in pool)


def test_assign_question_focuses_distributes_distinct_focuses_across_ten_slots():
    source_context = {
        "title": "Percentages",
        "takeaways": [
            "Percent means out of 100: x% of y is x times y divided by 100",
            "Percentage change is change divided by the original value",
            "Successive changes multiply; they do not add",
        ],
        "formulas": "x% of y = (x * y) / 100 | Percentage change = (new - old) / old * 100",
        "example": "A price rises from 40 to 50. Percentage = 25%.",
    }
    slots = build_category_slots("Quantitative Aptitude", "Beginner", ["Percentages"], preserve_explicit_topic_schedule=True)
    for slot in slots:
        slot["source_context"] = dict(source_context)

    assign_question_focuses(slots)
    focuses = [slot["question_focus"] for slot in slots]
    assert len(focuses) == 10
    assert len(set(focuses)) == 10
    # Every focus refers to a source concept without copying lesson text into every slot.
    concepts = extract_lesson_concepts(source_context)
    assert all(len(focus) <= 90 for focus in focuses)
    assert all(any(f"lesson concept {i}" in focus for i in range(1, len(concepts) + 1)) for focus in focuses)
    assert all(not any(concept in focus for concept in concepts) for focus in focuses)


def test_insufficient_or_empty_source_content_is_handled_safely():
    assert extract_lesson_concepts(None) == []
    assert extract_lesson_concepts({}) == []
    assert extract_lesson_concepts({"title": "Only Title"}) == []
    assert build_focus_pool({"title": "Only Title"}) == []

    # Sparse 1-concept lesson reuses supported combinations safely without inventing concepts.
    sparse_slots = [{"category": "Verbal Ability", "topic": "Grammar", "difficulty": "Easy", "source_context": {"title": "T", "takeaways": ["Use active voice for clarity"]}} for _ in range(4)]
    assign_question_focuses(sparse_slots)
    assert all("lesson concept 1" in slot["question_focus"] for slot in sparse_slots)


def test_within_chunk_duplicate_retry_rotates_focus_and_preserves_accepted(monkeypatch):
    app = _make_app()
    source_context = {
        "title": "Percentages",
        "takeaways": [
            "Percent means out of 100: x% of y is x times y divided by 100",
            "Percentage change is change divided by the original value",
            "Successive changes multiply; they do not add",
        ],
    }
    slots = [
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy", "source_context": dict(source_context)},
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy", "source_context": dict(source_context)},
    ]
    assign_question_focuses(slots)
    initial_slot2_focus = slots[1]["question_focus"]

    prompts_seen = []

    def fake_json_completion(system_prompt, prompt, *args, **kwargs):
        prompts_seen.append(prompt)
        if len(prompts_seen) == 1:
            # Slot 1 and Slot 2 return identical question -> triggers cross-check duplicate on slot 2.
            dup = {
                "question": "A jacket costs $100 and is discounted by 20%. What is the sale price?",
                "correct_option": "80",
                "distractors": ["75", "85", "90"],
                "reason": "",
                "calculation_step_1": "20% of 100 = 20",
                "calculation_step_2": "Final value = 100 - 20 = 80",
                "question_code": None,
                "correct_option_code": None,
                "distractor_codes": [None, None, None],
                "category": "Quantitative Aptitude",
                "topic": "Percentages",
                "difficulty": "Easy",
            }
            return {"questions": [dict(dup), dict(dup)]}, {"model": "gpt-4o-mini", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150}

        # Retry asks only for Slot 2 (1 slot) with rotated question_focus.
        replacement = {
            "question": "A town population grows by 10% and then drops by 10% from 1000. What is the final population?",
            "correct_option": "990",
            "distractors": ["1000", "980", "1010"],
            "reason": "",
            "calculation_step_1": "1000 * 1.1 = 1100",
            "calculation_step_2": "1100 * 0.9 = 990",
            "question_code": None,
            "correct_option_code": None,
            "distractor_codes": [None, None, None],
            "category": "Quantitative Aptitude",
            "topic": "Percentages",
            "difficulty": "Easy",
        }
        return {"questions": [replacement]}, {"model": "gpt-4o-mini", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150}

    monkeypatch.setattr(test_generation, "json_completion", fake_json_completion)

    with app.app_context():
        questions, _, _ = test_generation.generate_questions(slots, avoid_questions=[])

    assert len(questions) == 2
    assert len(prompts_seen) == 2
    # Slot 1 accepted question was preserved; retry only requested 1 slot.
    assert questions[0]["question"] == "A jacket costs $100 and is discounted by 20%. What is the sale price?"
    assert "Ordered slots (1 total):" in prompts_seen[1]
    assert slots[1]["question_focus"] != initial_slot2_focus
    assert slots[1]["question_focus"] in prompts_seen[1]
    # Internal question_focus metadata is not leaked onto stored/returned questions.
    assert all("question_focus" not in q for q in questions)


def test_cross_chunk_duplicate_repair_rotates_focus_while_preserving_grounding(monkeypatch):
    app = _make_app()
    source_context = {
        "title": "Percentages",
        "takeaways": [
            "Percent means out of 100: x% of y is x times y divided by 100",
            "Percentage change is change divided by the original value",
            "Successive changes multiply; they do not add",
        ],
    }
    slots = [
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy", "source_context": dict(source_context)}
        for _ in range(4)
    ]
    assign_question_focuses(slots)
    initial_chunk2_focus = slots[3]["question_focus"]
    repair_slots_seen = []

    def fake_generate_questions(chunk_slots, **kwargs):
        purpose = kwargs.get("generation_purpose")
        if purpose == "duplicate_repair":
            repair_slots_seen.append(dict(chunk_slots[0]))
            return [{
                "question": "A price increases by 25% from 80 to what value?",
                "content_hash": "hash-repair",
                "options": {"A": "95", "B": "100", "C": "105", "D": "110"},
                "correct_answer": "B",
                "explanation": "25% of 80 = 20. Final value = 100",
                "category": "Quantitative Aptitude",
                "topic": "Percentages",
                "difficulty": "Easy",
            }], "gpt-4o-mini", {}

        if len(chunk_slots) == 3:
            return [
                {"question": "What is 15 percent of 200 in a classroom survey?", "content_hash": "hash-1", "options": {"A": "1", "B": "2", "C": "3", "D": "4"}, "correct_answer": "A", "explanation": "x", "category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"},
                {"question": "A town population grew from 1000 to 1250 over one year. Find the percentage increase.", "content_hash": "hash-2", "options": {"A": "1", "B": "2", "C": "3", "D": "4"}, "correct_answer": "A", "explanation": "x", "category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"},
                {"question": "Repeated across chunks in a store discount problem.", "content_hash": "hash-dup", "options": {"A": "1", "B": "2", "C": "3", "D": "4"}, "correct_answer": "A", "explanation": "x", "category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"},
            ], "gpt-4o-mini", {}

        return [
            {"question": "Repeated across chunks in a store discount problem.", "content_hash": "hash-dup", "options": {"A": "1", "B": "2", "C": "3", "D": "4"}, "correct_answer": "A", "explanation": "x", "category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"},
        ], "gpt-4o-mini", {}

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate_questions)

    with app.app_context():
        questions, _, _ = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 30
        )

    assert len(questions) == 4
    assert len(repair_slots_seen) == 1
    assert repair_slots_seen[0]["question_focus"] != initial_chunk2_focus
    assert repair_slots_seen[0]["category"] == "Quantitative Aptitude"
    assert repair_slots_seen[0]["topic"] == "Percentages"
    assert repair_slots_seen[0]["source_context"] == source_context
    assert questions[0]["question"] == "What is 15 percent of 200 in a classroom survey?"
    assert questions[1]["question"] == "A town population grew from 1000 to 1250 over one year. Find the percentage increase."


def test_prompt_sends_only_latest_ten_exclusions_while_local_validation_uses_full_history(monkeypatch):
    app = _make_app()
    source_context = {
        "title": "Percentages",
        "takeaways": [
            "Percent means out of 100: x% of y is x times y divided by 100",
            "Percentage change is change divided by the original value",
        ],
    }
    slots = [
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy", "source_context": dict(source_context)}
    ]
    assign_question_focuses(slots)

    # 25 historical questions: item #15 (index 14, beyond the latest 10) is repeated on attempt 1.
    history = [f"Historical percentage question number {i} about a store discount?" for i in range(25)]
    old_history_question = "A bicycle costs $300 and is discounted by 10%. What is the sale price?"
    history[14] = old_history_question

    prompts_seen = []

    def fake_json_completion(system_prompt, prompt, *args, **kwargs):
        prompts_seen.append(prompt)
        if len(prompts_seen) == 1:
            # Matches history[14], which was NOT sent in the prompt's latest-10 list!
            return {"questions": [{
                "question": old_history_question,
                "correct_option": "270",
                "distractors": ["260", "280", "250"],
                "reason": "",
                "calculation_step_1": "10% of 300 = 30",
                "calculation_step_2": "Final value = 300 - 30 = 270",
                "question_code": None,
                "correct_option_code": None,
                "distractor_codes": [None, None, None],
                "category": "Quantitative Aptitude",
                "topic": "Percentages",
                "difficulty": "Easy",
            }]}, {"model": "gpt-4o-mini", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150}

        return {"questions": [{
            "question": "A town population rises from 500 to 600. What is the percentage increase?",
            "correct_option": "20%",
            "distractors": ["10%", "15%", "25%"],
            "reason": "",
            "calculation_step_1": "100 / 500 * 100 = 20%",
            "calculation_step_2": "Final value = 20%",
            "question_code": None,
            "correct_option_code": None,
            "distractor_codes": [None, None, None],
            "category": "Quantitative Aptitude",
            "topic": "Percentages",
            "difficulty": "Easy",
        }]}, {"model": "gpt-4o-mini", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150}

    monkeypatch.setattr(test_generation, "json_completion", fake_json_completion)

    with app.app_context():
        questions, _, _ = test_generation.generate_questions(slots, avoid_questions=history)

    assert len(prompts_seen) == 2
    # Prompt contains only the latest 10 exclusions (history[0..9]), not history[14].
    assert history[0] in prompts_seen[0]
    assert history[9] in prompts_seen[0]
    assert old_history_question not in prompts_seen[0]
    # All source records remain in the prompt.
    assert "Learning Hub source records" in prompts_seen[0]
    assert "Percent means out of 100" in prompts_seen[0]
    # Local validation still caught history[14] and forced a retry.
    assert questions[0]["question"] == "A town population rises from 500 to 600. What is the percentage increase?"
