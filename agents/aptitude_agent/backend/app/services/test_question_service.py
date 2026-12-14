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
from .ai_service import AIProviderError as ProviderError, empty_usage, merge_usage
from .question_validation import questions_are_near_duplicates, questions_share_template, validate_generated_item
from .question_diversity import rotate_slot_focus
from .test_generation import ProviderCallBudget, _swap_topics, generate_questions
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
    call_budget = ProviderCallBudget(config.get("QUESTION_GENERATION_MAX_PROVIDER_CALLS", 20))
    options = {
        "allow_demo_fallback": config["ALLOW_DEMO_QUESTIONS"] and not source_grounded,
        "deadline": deadline,
        "max_validation_attempts": config.get("SLOT_FALLBACK_MAX_FAILURES", config["BATCH_GENERATION_MAX_ATTEMPTS"]),
        "request_timeout": config["OPENAI_BATCH_TIMEOUT_SECONDS"],
        "fill_missing": None if source_grounded else fill_missing,
        "call_budget": call_budget,
    }
    size = config["QUESTION_GENERATION_CHUNK_SIZE"]
    max_dropped = int(config.get("PARTIAL_TEST_MAX_DROPPED", 2)) if config.get("ALLOW_PARTIAL_TEST", True) else 0
    if len(slots) <= size:
        try:
            return generate_questions(slots, avoid_questions=avoid_questions, test_id=test_id,
                                      chunk_id="chunk-0001", generation_purpose="initial", **options)
        except ProviderError as exc:
            kept = dict(getattr(exc, "accepted_questions", {}) or {})
            if getattr(exc, "kind", None) in ("rate_limit", "provider_call_cap"):
                partial_usage = getattr(exc, "accumulated_usage", None) or empty_usage()
                partial_model = getattr(exc, "last_model", None) or config["OPENAI_MODEL"]
                missing = [idx for idx in range(len(slots)) if idx not in kept]
                if missing and fill_missing is not None and not source_grounded:
                    try:
                        filled = fill_missing([slots[idx] for idx in missing], [kept[idx]["question"] for idx in sorted(kept)])
                        for idx, question in zip(missing, filled or []):
                            kept[idx] = question
                        missing = [idx for idx in range(len(slots)) if idx not in kept]
                    except Exception:
                        pass
                if len(missing) <= max_dropped and kept:
                    current_app.logger.warning(
                        "Single-chunk fallback internal_code=%s kept=%s/%s fallback=%s",
                        getattr(exc, "error_code", None) or getattr(exc, "kind", "provider_error"),
                        len(kept), len(slots), "stored_question_filler" if not missing else "partial_test",
                    )
                    return [kept[idx] for idx in sorted(kept)], partial_model, partial_usage
            raise

    app = current_app._get_current_object()

    def run(chunk, avoid, chunk_number, purpose, in_test_exclusions=None, in_test_questions=None):
        with app.app_context():
            kwargs = {}
            if in_test_exclusions:
                kwargs["in_test_exclusions"] = in_test_exclusions
            if in_test_questions:
                kwargs["in_test_questions"] = in_test_questions
            return generate_questions(chunk, avoid_questions=avoid, test_id=test_id,
                                      chunk_id=f"chunk-{chunk_number:04d}",
                                      generation_purpose=purpose, **options, **kwargs)

    def _in_test_concept_keys(items, chunk_slots):
        keys = []
        for idx, item in enumerate(items):
            if not isinstance(item, dict) or not item.get("question"):
                continue
            slot_meta = chunk_slots[idx] if idx < len(chunk_slots) else {}
            topic = item.get("topic") or slot_meta.get("topic") or ""
            focus = slot_meta.get("question_focus") or ""
            stem = " ".join(str(item["question"]).split())[:80]
            label = f"{topic} [{focus}]" if focus else topic
            keys.append(f"{label}: {stem}" if label else stem)
        return keys

    chunks = _chunks(list(slots), size)
    workers = min(len(chunks), config["QUESTION_GENERATION_PARALLEL_CHUNKS"])
    chunk_gap = float(config.get("DEV_CHUNK_GAP_SECONDS", 0) or 0)
    if workers == 1:
        outcomes = []
        prior_in_test_keys = []
        prior_in_test_questions = []
        for index, chunk in enumerate(chunks, 1):
            if index > 1 and chunk_gap > 0:
                remaining = deadline - time.monotonic()
                wait_for = min(chunk_gap, max(0.0, remaining - 1.0))
                if wait_for > 0:
                    current_app.logger.info(
                        "Waiting %.1fs before chunk %s/%s to stay under Groq TPM cap",
                        wait_for, index, len(chunks),
                    )
                    time.sleep(wait_for)
            try:
                outcome = run(
                    chunk, avoid_questions, index, "initial",
                    in_test_exclusions=prior_in_test_keys or None,
                    in_test_questions=prior_in_test_questions or None,
                )
                outcomes.append(outcome)
                chunk_items = outcome[0] if isinstance(outcome, tuple) else []
                prior_in_test_keys.extend(_in_test_concept_keys(chunk_items, chunk))
                prior_in_test_questions.extend(item["question"] for item in chunk_items if isinstance(item, dict) and item.get("question"))
            except Exception as exc:  # noqa: BLE001 - retried below, then re-raised
                outcomes.append(exc)
                kept_map = getattr(exc, "accepted_questions", {}) or {}
                kept_items = [kept_map[k] for k in sorted(kept_map)]
                kept_slots = [chunk[k] for k in sorted(kept_map) if k < len(chunk)]
                prior_in_test_keys.extend(_in_test_concept_keys(kept_items, kept_slots))
                prior_in_test_questions.extend(item["question"] for item in kept_items if isinstance(item, dict) and item.get("question"))
    else:
        with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="aptitude-chunk") as pool:
            futures = [pool.submit(run, chunk, avoid_questions, index, "initial") for index, chunk in enumerate(chunks, 1)]
            outcomes = []
            for future in futures:
                try:
                    outcomes.append(future.result())
                except Exception as exc:  # noqa: BLE001 - retried below, then re-raised
                    outcomes.append(exc)

    generated, active_slots, model, usage = [], [], None, empty_usage()
    dropped_slots = 0
    max_dropped = int(config.get("PARTIAL_TEST_MAX_DROPPED", 2)) if config.get("ALLOW_PARTIAL_TEST", True) else 0
    for chunk_index, (chunk, outcome) in enumerate(zip(chunks, outcomes), 1):
        if isinstance(outcome, Exception):
            partial_usage = getattr(outcome, "accumulated_usage", None)
            if partial_usage:
                usage = merge_usage(usage, partial_usage)
            else:
                usage = merge_usage(usage, _usage_from_calls(getattr(outcome, "generation_calls", [])))
            model = model or getattr(outcome, "last_model", None)
            kept = dict(getattr(outcome, "accepted_questions", {}) or {})
            missing_indices = [idx for idx in range(len(chunk)) if idx not in kept]
            if time.monotonic() >= deadline or getattr(outcome, "kind", None) == "provider_call_cap" or call_budget.exhausted():
                still_missing = list(missing_indices)
                in_test_texts = [item["question"] for item in generated] + [kept[k]["question"] for k in sorted(kept)]
                if still_missing and fill_missing is not None and not source_grounded:
                    try:
                        filled = fill_missing([chunk[idx] for idx in still_missing], in_test_texts)
                        for idx, question in zip(still_missing, filled or []):
                            kept[idx] = question
                        still_missing = [idx for idx in range(len(chunk)) if idx not in kept]
                    except Exception:
                        pass
                if not still_missing:
                    questions = [kept[idx] for idx in range(len(chunk))]
                    chunk_slots = list(chunk)
                    generated.extend(questions)
                    active_slots.extend(chunk_slots)
                    continue
                if dropped_slots + len(still_missing) <= max_dropped and (generated or kept):
                    dropped_slots += len(still_missing)
                    current_app.logger.warning(
                        "Budget/deadline reached internal_code=%s; keeping %s/%s partial questions in chunk %s (dropped %s, fallback=partial_test)",
                        getattr(outcome, "error_code", None) or "DEADLINE_OR_CALL_CAP",
                        len(kept), len(chunk), chunk_index, len(still_missing),
                    )
                    generated.extend(kept[idx] for idx in sorted(kept))
                    active_slots.extend(chunk[idx] for idx in sorted(kept))
                    continue
                outcome.generation_calls = usage.get("generation_calls", [])
                raise outcome
            current_app.logger.warning(
                "Question chunk of %s failed (%s); keeping %s valid and retrying %s failed slot(s)",
                len(chunk), outcome, len(kept), len(missing_indices),
            )
            retry_chunk = []
            retry_used_topics = [item["topic"] for item in generated] + [kept[k]["topic"] for k in kept]
            for idx in missing_indices:
                slot_copy = dict(chunk[idx])
                if slot_copy.get("source_context"):
                    rotate_slot_focus(slot_copy, used_focuses={slot_copy.get("question_focus")} if slot_copy.get("question_focus") else set())
                else:
                    slot_copy = _swap_topics([slot_copy], retry_used_topics)[0]
                    retry_used_topics.append(slot_copy["topic"])
                retry_chunk.append(slot_copy)
            in_test_texts = [item["question"] for item in generated] + [kept[k]["question"] for k in kept]
            try:
                retry_questions, chunk_model, chunk_usage = run(
                    retry_chunk, avoid_questions, chunk_index, "chunk_retry",
                    in_test_questions=in_test_texts or None,
                )
                for idx, question in zip(missing_indices, retry_questions):
                    kept[idx] = question
                model = model or chunk_model
                usage = merge_usage(usage, chunk_usage)
                questions = [kept[idx] for idx in range(len(chunk))]
                chunk_slots = list(chunk)
            except Exception as retry_error:
                retry_partial = getattr(retry_error, "accumulated_usage", None)
                if retry_partial:
                    usage = merge_usage(usage, retry_partial)
                else:
                    usage = merge_usage(usage, _usage_from_calls(getattr(retry_error, "generation_calls", [])))
                retry_kept = dict(getattr(retry_error, "accepted_questions", {}) or {})
                for retry_pos, question in retry_kept.items():
                    if retry_pos < len(missing_indices):
                        kept[missing_indices[retry_pos]] = question
                still_missing = [idx for idx in range(len(chunk)) if idx not in kept]
                if still_missing and fill_missing is not None and not source_grounded:
                    try:
                        filled = fill_missing([chunk[idx] for idx in still_missing], [item["question"] for item in generated] + [kept[k]["question"] for k in kept])
                        for idx, question in zip(still_missing, filled or []):
                            kept[idx] = question
                        still_missing = [idx for idx in range(len(chunk)) if idx not in kept]
                    except Exception:
                        pass
                if still_missing and dropped_slots + len(still_missing) <= max_dropped and (len(generated) + len(kept)) >= 1:
                    dropped_slots += len(still_missing)
                    current_app.logger.warning(
                        "Slot fallback exhausted for %s slot(s) in chunk %s; continuing with graceful partial test",
                        len(still_missing), chunk_index,
                    )
                    kept_indices = sorted(kept)
                    questions = [kept[idx] for idx in kept_indices]
                    chunk_slots = [chunk[idx] for idx in kept_indices]
                else:
                    retry_error.generation_calls = usage.get("generation_calls", [])
                    raise
        else:
            questions, chunk_model, chunk_usage = outcome
            if len(questions) != len(chunk):
                raise ValueError(f"Expected {len(chunk)} generated questions in a chunk")
            chunk_slots = list(chunk)
            model = model or chunk_model
            usage = merge_usage(usage, chunk_usage)
        generated.extend(questions)
        active_slots.extend(chunk_slots)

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
        if call_budget.exhausted():
            current_app.logger.warning(
                "Duplicate repair stopped internal_code=PROVIDER_CALL_CAP_REACHED slot_index=%s fallback=duplicate_resolution",
                duplicates[0],
            )
            break
        exact = set(_cross_chunk_duplicates(generated))
        for index in duplicates:
            if call_budget.exhausted() or time.monotonic() >= deadline:
                break
            others = [item["question"] for position, item in enumerate(generated) if position != index]
            slot = active_slots[index] if repair_round == 0 or active_slots[index].get("source_context") else _swap_topics([active_slots[index]], [item["topic"] for item in generated])[0]
            if slot.get("source_context"):
                slot = dict(slot)
                tried = tried_repair_focuses.setdefault(index, set())
                if slot.get("question_focus"):
                    tried.add(slot["question_focus"])
                other_focuses = {
                    s.get("question_focus") for pos, s in enumerate(active_slots)
                    if pos != index and s.get("question_focus")
                }
                rotate_slot_focus(slot, used_focuses=tried | other_focuses)
                active_slots[index] = slot
            try:
                replacement, _, repair_usage = run(
                    [slot], avoid_questions, (index // size) + 1, "duplicate_repair",
                    in_test_questions=others or None,
                )
            except Exception as exc:  # noqa: BLE001 - handled by post-repair fallback below
                usage = merge_usage(usage, _usage_from_calls(getattr(exc, "generation_calls", [])))
                if getattr(exc, "kind", None) == "provider_call_cap" or call_budget.exhausted():
                    current_app.logger.warning(
                        "Duplicate repair stopped internal_code=PROVIDER_CALL_CAP_REACHED slot_index=%s",
                        index,
                    )
                    break
                if index in exact:
                    current_app.logger.warning(
                        "Duplicate repair failed for colliding slot_index=%s (%s); deferring to fallback",
                        index, exc,
                    )
                    continue
                current_app.logger.warning("Could not replace a question reusing a template (%s); keeping it", exc)
                continue
            generated[index] = replacement[0]
            usage = merge_usage(usage, repair_usage)

    remaining_duplicates = _cross_chunk_duplicates(generated, templates=True)
    if remaining_duplicates:
        dup_set = set(remaining_duplicates)
        to_drop = []
        for index in remaining_duplicates:
            keep_texts = [item["question"] for pos, item in enumerate(generated) if pos != index and pos not in dup_set]
            replaced = None
            if fill_missing is not None and not source_grounded:
                try:
                    filled = fill_missing([active_slots[index]], keep_texts)
                    if filled:
                        replaced = filled[0]
                except Exception:
                    replaced = None
            if replaced is not None:
                generated[index] = replaced
                dup_set.discard(index)
                current_app.logger.warning(
                    "Cross-chunk duplicate resolved internal_code=DUPLICATE_FALLBACK_FILLER slot_index=%s fallback=stored_question_filler",
                    index,
                )
            else:
                to_drop.append(index)

        if to_drop:
            if dropped_slots + len(to_drop) <= max_dropped and len(generated) - len(to_drop) >= 1:
                for index in to_drop:
                    dropped_slots += 1
                    current_app.logger.warning(
                        "Cross-chunk duplicate dropped internal_code=PARTIAL_TEST_DROP slot_index=%s fallback=partial_test dropped=%s max_dropped=%s",
                        index, dropped_slots, max_dropped,
                    )
                drop_set = set(to_drop)
                generated = [item for pos, item in enumerate(generated) if pos not in drop_set]
                active_slots = [slot for pos, slot in enumerate(active_slots) if pos not in drop_set]
            else:
                current_app.logger.error(
                    "Cross-chunk duplicate unresolved internal_code=VALIDATION_EXHAUSTED slot_indices=%s fallback=none",
                    to_drop,
                )
                error = ValueError("Generated chunks still contain a repeated question")
                error.error_code = "VALIDATION_EXHAUSTED"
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
        max_dropped = int(current_app.config.get("PARTIAL_TEST_MAX_DROPPED", 2)) if current_app.config.get("ALLOW_PARTIAL_TEST", True) else 0
        if not generated or len(slots) - len(generated) > max_dropped:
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
            "provider_attempts=%s validation_attempts=%s template_duplicate_retries=%s finish_reason=%s response_truncated=%s status=success questions=%s duration_ms=%.2f",
            test.id,
            test.test_mode,
            model,
            usage.get("input_tokens", 0),
            usage.get("output_tokens", 0),
            usage.get("total_tokens", 0),
            usage.get("provider_attempt_count", 0),
            usage.get("validation_attempt_count", 1),
            usage.get("template_duplicate_retry_count", 0),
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
