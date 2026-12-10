"""Batch question preparation and persisted difficulty reporting."""

import time
import uuid
from decimal import Decimal
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy.orm import Session

from flask import current_app
from sqlalchemy import case, func

from ..extensions import db
from ..models import AptitudeTest, AptitudeTestQuestion, RecentQuestionHash, AuditEvent
from .audit_service import record_event
from .question_timing import question_time_seconds
from .ai_service import empty_usage, merge_usage
from .question_validation import questions_are_near_duplicates, questions_share_template, validate_generated_item
from .question_diversity import rotate_slot_focus
from .test_generation import _swap_topics, generate_questions
from .usage_service import record_usage


DIFFICULTIES = ("Easy", "Medium", "Hard")
DIFFICULTY_LEVEL = {"Easy": 1, "Medium": 2, "Hard": 3}


def _chunks(items, size):
    return [items[start:start + size] for start in range(0, len(items), size)]


def _usage_from_calls(calls):
    calls = list(calls or [])
    return {
        "input_tokens": sum(int(call.get("input_tokens", 0) or 0) for call in calls),
        "output_tokens": sum(int(call.get("output_tokens", 0) or 0) for call in calls),
        "total_tokens": sum(int(call.get("total_tokens", 0) or 0) for call in calls),
        "cached_input_tokens": sum(int(call.get("cached_input_tokens", 0) or 0) for call in calls),
        "provider_attempt_count": sum(int(call.get("provider_attempt_count", 0) or 0) for call in calls),
        "provider_retry_count": sum(int(call.get("provider_retry_count", 0) or 0) for call in calls),
        "model": next((call.get("model") for call in reversed(calls) if call.get("model")), None),
        "generation_calls": calls,
    }


def _cross_chunk_duplicates(generated, *, templates=False):
    """Positions of questions repeating an earlier one from another chunk;
    with templates, also the same problem with other numbers or nouns."""
    duplicates = []
    for index, item in enumerate(generated):
        for earlier in generated[:index]:
            if item["content_hash"] == earlier["content_hash"] or questions_are_near_duplicates(item["question"], earlier["question"]) or (templates and questions_share_template(item["question"], earlier["question"])):
                duplicates.append(index)
                break
    return duplicates


def generate_question_set(slots, *, avoid_questions, deadline, fill_missing=None, test_id=None):
    """Generate every slot's question; large tests as parallel chunks.

    A test of up to QUESTION_GENERATION_CHUNK_SIZE questions keeps the single
    request. A larger one is split into chunks generated side by side, so no
    single provider request has to write a whole 60-question test before its
    timeout; a chunk that still fails is tried once more while the deadline
    allows; and a question that repeats one from another chunk is replaced.
    Returns (questions in slot order, model, merged usage)."""
    config = current_app.config
    source_grounded = any(slot.get("source_context") for slot in slots)
    options = {
        "allow_demo_fallback": config["ALLOW_DEMO_QUESTIONS"] and not source_grounded,
        "deadline": deadline,
        "max_validation_attempts": config["BATCH_GENERATION_MAX_ATTEMPTS"],
        "request_timeout": config["OPENAI_BATCH_TIMEOUT_SECONDS"],
        "fill_missing": None if source_grounded else fill_missing,
    }
    size = config["QUESTION_GENERATION_CHUNK_SIZE"]
    if len(slots) <= size:
        return generate_questions(slots, avoid_questions=avoid_questions, test_id=test_id,
                                  chunk_id="chunk-0001", generation_purpose="initial", **options)

    app = current_app._get_current_object()

    def run(chunk, avoid, chunk_number, purpose):
        with app.app_context():
            return generate_questions(chunk, avoid_questions=avoid, test_id=test_id,
                                      chunk_id=f"chunk-{chunk_number:04d}",
                                      generation_purpose=purpose, **options)

    chunks = _chunks(list(slots), size)
    workers = min(len(chunks), config["QUESTION_GENERATION_PARALLEL_CHUNKS"])
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="aptitude-chunk") as pool:
        futures = [pool.submit(run, chunk, avoid_questions, index, "initial") for index, chunk in enumerate(chunks, 1)]
        outcomes = []
        for future in futures:
            try:
                outcomes.append(future.result())
            except Exception as exc:  # noqa: BLE001 - retried below, then re-raised
                outcomes.append(exc)

    generated, model, usage = [], None, empty_usage()
    for chunk_index, (chunk, outcome) in enumerate(zip(chunks, outcomes), 1):
        if isinstance(outcome, Exception):
            usage = merge_usage(usage, _usage_from_calls(getattr(outcome, "generation_calls", [])))
            if time.monotonic() >= deadline:
                outcome.generation_calls = usage.get("generation_calls", [])
                raise outcome
            current_app.logger.warning("Question chunk of %s failed (%s); retrying it once", len(chunk), outcome)
            try:
                outcome = run(chunk, list(avoid_questions) + [item["question"] for item in generated], chunk_index, "chunk_retry")
            except Exception as retry_error:
                usage = merge_usage(usage, _usage_from_calls(getattr(retry_error, "generation_calls", [])))
                retry_error.generation_calls = usage.get("generation_calls", [])
                raise
        questions, chunk_model, chunk_usage = outcome
        if len(questions) != len(chunk):
            raise ValueError(f"Expected {len(chunk)} generated questions in a chunk")
        generated.extend(questions)
        model = model or chunk_model
        usage = merge_usage(usage, chunk_usage)

    # Chunks are written independently, so two can land on the same question.
    # A replacement can itself resemble another question, so repair up to
    # three rounds before giving up (one round failed ~5% of tests under load).
    # From the second round the slot moves to another topic of its category:
    # the same topic tends to produce the same question again.
    tried_repair_focuses = {}
    for repair_round in range(3):
        duplicates = _cross_chunk_duplicates(generated, templates=True)
        if not duplicates or time.monotonic() >= deadline:
            break
        exact = set(_cross_chunk_duplicates(generated))
        for index in duplicates:
            others = [item["question"] for position, item in enumerate(generated) if position != index]
            slot = slots[index] if repair_round == 0 or slots[index].get("source_context") else _swap_topics([slots[index]], [item["topic"] for item in generated])[0]
            if slot.get("source_context"):
                slot = dict(slot)
                tried = tried_repair_focuses.setdefault(index, set())
                if slot.get("question_focus"):
                    tried.add(slot["question_focus"])
                other_focuses = {
                    s.get("question_focus") for pos, s in enumerate(slots)
                    if pos != index and s.get("question_focus")
                }
                rotate_slot_focus(slot, used_focuses=tried | other_focuses)
                slots[index] = slot
            try:
                replacement, _, repair_usage = run([slot], list(avoid_questions) + others, (index // size) + 1, "duplicate_repair")
            except Exception as exc:  # noqa: BLE001 - a reused template alone never fails a test
                usage = merge_usage(usage, _usage_from_calls(getattr(exc, "generation_calls", [])))
                if index in exact:
                    exc.generation_calls = usage.get("generation_calls", [])
                    raise
                current_app.logger.warning("Could not replace a question reusing a template (%s); keeping it", exc)
                continue
            generated[index] = replacement[0]
            usage = merge_usage(usage, repair_usage)
    if _cross_chunk_duplicates(generated):
        error = ValueError("Generated chunks still contain a repeated question")
        error.generation_calls = usage.get("generation_calls", [])
        raise error
    current_app.logger.info("Generated %s questions in %s parallel chunk(s)", len(generated), len(chunks))
    return generated, model, usage


def _recent_question_texts(student_id):
    rows = (
        RecentQuestionHash.query.filter_by(student_id=student_id)
        .order_by(RecentQuestionHash.created_at.desc())
        .limit(current_app.config["RECENT_QUESTION_HISTORY_LIMIT"])
        .all()
    )
    hashes = {row.content_hash for row in rows}
    if not hashes:
        return []
    return [
        row.question_text
        for row in (
            AptitudeTestQuestion.query.filter(AptitudeTestQuestion.content_hash.in_(hashes))
            .order_by(AptitudeTestQuestion.generated_at.desc())
            .limit(60)
            .all()
        )
    ]


def stored_question_filler(student_id):
    """The last resort for a slot the model could not write a valid question
    for: an already-validated question from an earlier test, in the same
    category and difficulty (same topic and language preferred), that this
    learner has not seen. Returns None unless every slot gets one."""

    def fill(slots, keep_texts):
        seen = {
            row.content_hash
            for row in RecentQuestionHash.query.filter_by(student_id=student_id)
            .order_by(RecentQuestionHash.created_at.desc()).limit(1000).all()
        }
        texts, chosen, used = list(keep_texts), [], set()
        for slot in slots:
            query = (
                db.session.query(AptitudeTestQuestion)
                .join(AptitudeTest, AptitudeTest.id == AptitudeTestQuestion.test_id)
                .filter(
                    AptitudeTestQuestion.category == slot["category"],
                    AptitudeTestQuestion.difficulty == slot["difficulty"],
                    AptitudeTest.student_id != student_id,
                )
            )
            if seen:
                query = query.filter(~AptitudeTestQuestion.content_hash.in_(seen))
            language = slot.get("technical_language")
            if slot["category"] == "Technical Aptitude" and language:
                query = query.filter(AptitudeTest.technical_language == language)
            rows = (
                query.order_by(case((AptitudeTestQuestion.topic == slot["topic"], 0), else_=1), func.rand())
                .limit(40).all()
            )
            pick = None
            for row in rows:
                if row.content_hash in used or any(questions_are_near_duplicates(row.question_text, text) for text in texts):
                    continue
                own_slot = {key: value for key, value in slot.items() if key not in ("topic", "technical_skill")}
                own_slot["topic"] = row.topic
                try:
                    pick = validate_generated_item({
                        **own_slot, "question": row.question_text,
                        "options": {"A": row.option_a, "B": row.option_b, "C": row.option_c, "D": row.option_d},
                        "correct_answer": row.correct_answer, "explanation": row.explanation,
                    }, own_slot)
                except ValueError:
                    continue
                break
            if pick is None:
                return None
            chosen.append(pick)
            used.add(pick["content_hash"])
            texts.append(pick["question"])
        return chosen

    return fill


def generate_and_store_question_batch(test, slots):
    """Generate, validate, and stage a complete test in one provider request.

    The caller owns the transaction. No question is committed until every
    generated item and its audit/usage records have been staged successfully.
    Validation retries inside ``generate_questions`` are bounded recovery;
    the successful path performs one provider request for the complete batch.
    """
    if len(slots) != test.total_questions:
        raise ValueError("Question blueprint does not match the test question count")

    started = time.perf_counter()
    deadline = time.monotonic() + current_app.config["BATCH_GENERATION_DEADLINE_SECONDS"]
    try:
        generated, model, usage = generate_question_set(
            slots, avoid_questions=_recent_question_texts(test.student_id), deadline=deadline,
            fill_missing=stored_question_filler(test.student_id),
            test_id=test.id,
        )
        _persist_generation_calls(test.id, usage.get("generation_calls", []))
        if len(generated) != len(slots):
            raise ValueError(f"Expected {len(slots)} generated questions")

        questions = []
        fixed_reason = (
            "fixed mixed-test difficulty distribution"
            if test.test_mode == "mixed"
            else "fixed category-practice difficulty"
        )
        for sequence, item in enumerate(generated, start=1):
            question = AptitudeTestQuestion(
                id=str(uuid.uuid4()),
                test_id=test.id,
                sequence_no=sequence,
                category=item["category"],
                topic=item["topic"],
                difficulty=item["difficulty"],
                difficulty_reason=fixed_reason,
                question_text=item["question"],
                option_a=item["options"]["A"],
                option_b=item["options"]["B"],
                option_c=item["options"]["C"],
                option_d=item["options"]["D"],
                correct_answer=item["correct_answer"],
                explanation=item["explanation"],
                allowed_time_seconds=question_time_seconds(item["difficulty"]),
                generation_model=model,
                hint_text=None,
                prompt_version="batch-v1",
                content_hash=item["content_hash"],
                structural_hash=item["structural_hash"],
                source_bank_item_id=None,
            )
            questions.append(question)
            db.session.add(question)
            db.session.add(
                RecentQuestionHash(
                    student_id=test.student_id,
                    test_id=test.id,
                    category=question.category,
                    topic=question.topic,
                    content_hash=question.content_hash,
                    structural_hash=question.structural_hash,
                    bank_question_id=None,
                )
            )

        # A single usage row represents the single batch call accurately.
        call_costs=[call.get("cost_usd") for call in usage.get("generation_calls", [])]
        if call_costs:
            usage["estimated_cost_usd"] = (
                sum((Decimal(str(cost)) for cost in call_costs), Decimal("0"))
                if all(cost is not None for cost in call_costs) else None
            )
        record_usage(test.student_id, "question_batch_generation", model, usage, test.id)
        record_event(
            "question_batch_generated",
            test.student_id,
            test.id,
            {
                "mode": test.test_mode,
                "question_count": len(questions),
                "model": model,
                "prompt_tokens": int(usage.get("input_tokens", 0) or 0),
                "completion_tokens": int(usage.get("output_tokens", 0) or 0),
                "total_tokens": int(usage.get("total_tokens", 0) or 0),
                "provider_attempts": int(usage.get("provider_attempt_count", 0) or 0),
                "validation_attempts": int(usage.get("validation_attempt_count", 1) or 1),
                "finish_reason": usage.get("finish_reason"),
                "response_truncated": bool(usage.get("response_truncated", False)),
            },
        )
        db.session.flush()
        current_app.logger.info(
            "Question batch test_id=%s test_type=%s operation=question_batch_generation "
            "model=%s prompt_tokens=%s completion_tokens=%s total_tokens=%s "
            "provider_attempts=%s validation_attempts=%s finish_reason=%s response_truncated=%s status=success questions=%s duration_ms=%.2f",
            test.id,
            test.test_mode,
            model,
            usage.get("input_tokens", 0),
            usage.get("output_tokens", 0),
            usage.get("total_tokens", 0),
            usage.get("provider_attempt_count", 0),
            usage.get("validation_attempt_count", 1),
            usage.get("finish_reason"),
            usage.get("response_truncated", False),
            len(questions),
            (time.perf_counter() - started) * 1000,
        )
        return questions, model, usage
    except Exception as exc:
        _persist_generation_calls(test.id, getattr(exc, "generation_calls", []))
        current_app.logger.warning(
            "Question batch test_id=%s test_type=%s operation=question_batch_generation "
            "status=failed error_type=%s error=%s duration_ms=%.2f",
            test.id,
            test.test_mode,
            type(exc).__name__,
            str(exc)[:300],
            (time.perf_counter() - started) * 1000,
        )
        raise


def _persist_generation_calls(test_id, calls):
    """Persist allow-listed token metadata independently of the test transaction."""
    if not calls:
        return
    allowed = (
        "chunk_id", "generation_purpose", "provider", "model", "input_tokens",
        "output_tokens", "total_tokens", "cached_input_tokens", "provider_attempt_count",
        "provider_attempt_number", "provider_retry_count", "status", "cost_usd", "cost_status",
    )
    try:
        with Session(db.engine) as session:
            for call in calls:
                metadata = {key: call.get(key) for key in allowed}
                session.add(AuditEvent(
                    student_id=None, test_id=test_id,
                    event_type="question_generation_call", metadata_json=metadata,
                ))
            session.commit()
    except Exception:
        current_app.logger.exception("Could not persist question-generation usage telemetry test_id=%s", test_id)


def _average_label(value):
    if value < 1.5:
        return "Easy"
    if value < 2.5:
        return "Medium"
    return "Hard"


def difficulty_metrics(test):
    """Summarize persisted fixed difficulties for result compatibility."""
    by_category = {}
    for question in test.questions:
        by_category.setdefault(question.category, []).append(question)
    categories = []
    for category, questions in by_category.items():
        levels = [DIFFICULTY_LEVEL[question.difficulty] for question in questions]
        average = sum(levels) / len(levels)
        peak = max(questions, key=lambda question: DIFFICULTY_LEVEL[question.difficulty]).difficulty
        answered = [question for question in questions if question.answer]
        correct = sum(int(question.answer.is_correct) for question in answered)
        categories.append(
            {
                "category": category,
                "questions": len(questions),
                "accuracy": round(correct / len(answered) * 100, 1) if answered else 0,
                "average_level": round(average, 2),
                "average_difficulty": _average_label(average),
                "peak_difficulty": peak,
            }
        )
    all_levels = [DIFFICULTY_LEVEL[question.difficulty] for question in test.questions]
    if not all_levels:
        return {
            "average_difficulty": None,
            "average_level": 0,
            "peak_difficulty": None,
            "peak_categories": [],
            "difficulty_by_category": [],
        }
    overall = sum(all_levels) / len(all_levels)
    peak = DIFFICULTIES[max(all_levels) - 1]
    return {
        "average_difficulty": _average_label(overall),
        "average_level": round(overall, 2),
        "peak_difficulty": peak,
        "peak_categories": [row["category"] for row in categories if row["peak_difficulty"] == peak],
        "difficulty_by_category": categories,
    }
