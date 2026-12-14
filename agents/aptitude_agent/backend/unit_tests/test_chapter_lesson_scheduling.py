import pytest

from backend.app.utils.errors import APIError
from backend.app.routes.assessment import _schedule_chapter_lesson_slots
from backend.app.services.test_generation import CATEGORY_PRACTICE_QUESTION_COUNT, build_category_slots
from backend.app.topic_config import topic_definitions_for


def _known_topics(category="Quantitative Aptitude"):
    return {str(item["name"]).casefold(): str(item["name"]) for item in topic_definitions_for(category)}


def _lesson(title, topics):
    return {
        "agent_category": "Quantitative Aptitude",
        "agent_topics": topics,
        "title": title,
        "takeaways": [f"Key takeaway for {title}"],
    }


def test_six_lessons_with_five_multi_topic_lessons_cover_all_six_lessons():
    category = "Quantitative Aptitude"
    known = _known_topics(category)
    pool = list(known.values())
    assert len(pool) >= 11

    chapter_contexts = [
        _lesson("Lesson 1", [pool[0], pool[1]]),
        _lesson("Lesson 2", [pool[2], pool[3]]),
        _lesson("Lesson 3", [pool[4], pool[5]]),
        _lesson("Lesson 4", [pool[6], pool[7]]),
        _lesson("Lesson 5", [pool[8], pool[9]]),
        _lesson("Lesson 6", [pool[10]]),
    ]

    scheduled = _schedule_chapter_lesson_slots(chapter_contexts, known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert len(scheduled) == 10

    selected_topics = [topic for topic, _ in scheduled]
    slots = build_category_slots(
        category, "Beginner", selected_topics, preserve_explicit_topic_schedule=True
    )
    for slot, (_, source_context) in zip(slots, scheduled):
        slot["source_context"] = source_context

    assert len(slots) == 10
    titles_in_slots = [slot["source_context"]["title"] for slot in slots]
    assert set(titles_in_slots[:6]) == {f"Lesson {i}" for i in range(1, 7)}
    # Every slot retains its matching lesson source context and rotated topic.
    assert [slot["topic"] for slot in slots[:6]] == [pool[0], pool[2], pool[4], pool[6], pool[8], pool[10]]
    assert [slot["topic"] for slot in slots[6:]] == [pool[1], pool[3], pool[5], pool[7]]
    assert titles_in_slots[6:] == ["Lesson 1", "Lesson 2", "Lesson 3", "Lesson 4"]


def test_five_single_topic_lessons_all_receive_slots():
    category = "Quantitative Aptitude"
    known = _known_topics(category)
    pool = list(known.values())

    chapter_contexts = [
        _lesson(f"Lesson {i + 1}", [pool[i]]) for i in range(5)
    ]

    scheduled = _schedule_chapter_lesson_slots(chapter_contexts, known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert len(scheduled) == 10
    assert [ctx["title"] for _, ctx in scheduled] == [
        "Lesson 1", "Lesson 2", "Lesson 3", "Lesson 4", "Lesson 5",
        "Lesson 1", "Lesson 2", "Lesson 3", "Lesson 4", "Lesson 5",
    ]
    assert [topic for topic, _ in scheduled] == pool[:5] + pool[:5]


def test_multi_topic_lesson_rotates_through_all_its_topics():
    category = "Quantitative Aptitude"
    known = _known_topics(category)
    pool = list(known.values())

    chapter_contexts = [
        _lesson("Lesson A", [pool[0], pool[1], pool[2]]),
        _lesson("Lesson B", [pool[3], pool[4]]),
    ]

    scheduled = _schedule_chapter_lesson_slots(chapter_contexts, known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert len(scheduled) == 10

    lesson_a_topics = [topic for topic, ctx in scheduled if ctx["title"] == "Lesson A"]
    lesson_b_topics = [topic for topic, ctx in scheduled if ctx["title"] == "Lesson B"]
    assert lesson_a_topics == [pool[0], pool[1], pool[2], pool[0], pool[1]]
    assert lesson_b_topics == [pool[3], pool[4], pool[3], pool[4], pool[3]]


@pytest.mark.parametrize(
    "bad_contexts,expected_code",
    [
        ([], "chapter_source_unavailable"),
        (["not-a-dict"], "chapter_source_unmapped"),
        ([_lesson("No Topics", [])], "chapter_source_unmapped"),
        ([{"agent_category": "Quantitative Aptitude", "agent_topics": ["Percentages"]}], "chapter_source_unmapped"),
    ],
)
def test_empty_or_invalid_lesson_mappings_are_rejected(bad_contexts, expected_code):
    known = _known_topics("Quantitative Aptitude")
    with pytest.raises(APIError) as exc_info:
        _schedule_chapter_lesson_slots(bad_contexts, known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert exc_info.value.status == 409
    assert exc_info.value.code == expected_code


def test_new_uploaded_lesson_topic_is_accepted_when_source_grounded():
    from backend.app.services.question_validation import _validate_slot_metadata

    known = _known_topics("Quantitative Aptitude")
    custom_lesson = _lesson("Vedic Math", ["Vedic Math"])
    scheduled = _schedule_chapter_lesson_slots([custom_lesson], known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert len(scheduled) == 10
    assert all(topic == "Vedic Math" for topic, _ in scheduled)

    slot = {
        "category": "Quantitative Aptitude",
        "topic": "Vedic Math",
        "difficulty": "Easy",
        "source_context": scheduled[0][1],
    }
    _validate_slot_metadata(
        {"category": "Quantitative Aptitude", "topic": "Vedic Math", "difficulty": "Easy"},
        slot,
    )


def test_chapter_with_more_than_ten_lessons_rotates_uncovered_lessons_across_attempts():
    known = _known_topics("Quantitative Aptitude")
    contexts = [_lesson(f"Lesson {i}", [f"Topic {i}"]) for i in range(1, 13)]

    attempt_1 = _schedule_chapter_lesson_slots(contexts, known, CATEGORY_PRACTICE_QUESTION_COUNT)
    assert len(attempt_1) == 10
    assert [topic for topic, _ in attempt_1] == [f"Topic {i}" for i in range(1, 11)]

    attempt_2 = _schedule_chapter_lesson_slots(
        contexts,
        known,
        CATEGORY_PRACTICE_QUESTION_COUNT,
        recent_topics=[topic for topic, _ in attempt_1],
    )
    assert len(attempt_2) == 10
    topics_2 = [topic for topic, _ in attempt_2]
    assert topics_2[:2] == ["Topic 11", "Topic 12"]
    assert len(set(topics_2)) == 10
    for topic, source_context in attempt_2:
        lesson_num = topic.split()[-1]
        assert source_context["title"] == f"Lesson {lesson_num}"


def test_chapter_with_ten_or_fewer_lessons_ignores_recent_topics_and_covers_all():
    known = _known_topics("Quantitative Aptitude")
    contexts = [_lesson(f"Lesson {i}", [f"Topic {i}"]) for i in range(1, 6)]

    scheduled = _schedule_chapter_lesson_slots(
        contexts,
        known,
        CATEGORY_PRACTICE_QUESTION_COUNT,
        recent_topics=["Topic 1", "Topic 2", "Topic 3"],
    )
    assert len(scheduled) == 10
    assert [topic for topic, _ in scheduled[:5]] == [f"Topic {i}" for i in range(1, 6)]
