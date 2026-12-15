"""Company Prep: a lesson's topics for Category Practice (optional `topics` on create_test)."""
from pathlib import Path

from backend.app.services.test_generation import CATEGORY_PRACTICE_QUESTION_COUNT, build_category_slots


ROOT = Path(__file__).resolve().parents[1]
LESSON = ["Pseudocode", "Output Prediction", "Code Tracing"]
ROLE = dict(technical_role="Data Analyst", technical_skills=["Python", "SQL", "React", "Flask"])


def test_lesson_topics_are_kept_for_a_learner_with_saved_skills():
    slots = build_category_slots("Technical Aptitude", "Beginner", list(LESSON), keep_topics=True, **ROLE)
    assert len(slots) == CATEGORY_PRACTICE_QUESTION_COUNT
    assert {slot["topic"] for slot in slots} == set(LESSON)


def test_without_keep_topics_saved_skills_still_drive_the_schedule():
    # The usual Category Practice: unchanged by the Company Prep option.
    usual = build_category_slots("Technical Aptitude", "Beginner", list(LESSON), **ROLE)
    explicit = build_category_slots("Technical Aptitude", "Beginner", list(LESSON), keep_topics=False, **ROLE)
    assert [slot["topic"] for slot in usual] == [slot["topic"] for slot in explicit]
    assert {slot["topic"] for slot in usual} != set(LESSON)


def test_other_categories_use_the_lesson_topics_in_order():
    topics = ["Percentages", "Profit & Loss"]
    slots = build_category_slots("Quantitative Aptitude", "Beginner", topics, keep_topics=True)
    assert [slot["topic"] for slot in slots[:4]] == ["Percentages", "Profit & Loss", "Percentages", "Profit & Loss"]


def test_create_test_reads_topics_only_for_category_practice():
    source = (ROOT / "app" / "routes" / "assessment.py").read_text(encoding="utf-8")
    creation = source[source.index("def create_test"):source.index("def status")]
    assert 'if mode=="category_practice" and isinstance(raw_topics,list) else []' in creation
    assert "eligible_topics=[topic for topic in eligible_topics if topic.casefold() in lesson_topic_pool]" in creation
    assert "topic_pool=eligible_topics,strict_topic_pool=True" in creation
    assert "keep_topics=bool(lesson_topics)" in creation
