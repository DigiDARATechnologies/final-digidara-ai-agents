from datetime import datetime, timezone
import time
import uuid
from io import BytesIO
from flask import Blueprint, current_app, g, request, send_file
from ..extensions import db
from ..models import AIRecommendation, AptitudeAnswer, AptitudeTest, AptitudeTestQuestion, Student
from ..services.analytics_service import analytics_payload
from ..services.hint_service import HintUnavailable, generate_hint
from ..services.hint_cache_service import cache_hint, clear_hint, clear_test_cache, get_cached_hint
from ..services.ai_service import AIProviderError, provider_error_code
ProviderError = AIProviderError
from ..services.audit_service import record_event
from ..services.evaluation_service import evaluate_answer
from ..services.job_service import abandon_stale_tests, enqueue_job
from ..services.mixed_test_config_service import mixed_counts_by_name
from ..services.pdf_service import generate_test_results_pdf
from ..services.recommendation_service import generate_recommendation
from ..services.rate_limit_service import mysql_rate_limit
from ..services.test_generation import CATEGORY_LEVELS, CATEGORY_PRACTICE_QUESTION_COUNT, LEARNER_LEVEL_DIFFICULTY, PROFESSIONAL_RIGOR, CATEGORIES, DEFAULT_TECHNICAL_LANGUAGE, TECHNICAL_LANGUAGES, build_category_slots, build_slots
from ..services.question_diversity import assign_question_focuses
from ..services.test_question_service import generate_and_store_question_batch
from ..utils.timezone import valid_timezone
from ..services.topic_selection_service import (
    recent_topics_for_category,save_last_topics,save_mixed_topics,
    select_mixed_topics_for_attempt,select_topics_for_attempt,
)
from ..services.role_topics import LANGUAGE_FREE_FAMILIES, normalize_technical_skills, role_technical_context, role_topics_for_level
from ..services.usage_service import record_usage
from ..topic_config import topic_is_starred, topic_definitions_for
from ..utils.authentication import require_student
from ..utils.explanation import normalize_explanation
from ..utils.errors import APIError
from ..utils.database_errors import retry_on_deadlock
from .common import calculate_test_duration, elapsed_seconds, ensure_overall_timer, overall_remaining_seconds, owned_test, public_question, test_summary, utcnow

bp=Blueprint("assessment",__name__,url_prefix="/api/aptitude")

RECOMMENDATION_FALLBACK="We couldn't generate a personalized recommendation this time. Review your incorrect answers to see where to focus."
MAX_RECOMMENDATION_ATTEMPTS=3
# A browser's timer can finish just before the server's. Any earlier than this
# and its "time is up" is wrong (a skewed clock), and must not end the test.
CLIENT_TIMEOUT_GRACE_SECONDS=5


def _validated_source_catalog(raw):
    """Accept only source excerpts whose category/topic match the local taxonomy."""
    if not isinstance(raw, list):
        return {}
    catalog={}
    for source in raw:
        if not isinstance(source, dict):
            continue
        category=str(source.get("agent_category") or "").strip()
        raw_topics=source.get("agent_topics") or source.get("agent_topic") or []
        raw_topics=raw_topics if isinstance(raw_topics,list) else [raw_topics]
        topics=[str(topic).strip() for topic in raw_topics if isinstance(topic,str) and topic.strip()]
        if category not in CATEGORIES:
            continue
        if not source.get("title") or not (source.get("takeaways") or source.get("formulas") or source.get("example")):
            continue
        # Category and Mixed Test source catalogs must map to the Aptitude
        # taxonomy. Chapter practice receives its trusted lesson mapping
        # directly and deliberately supports newly added lesson topics.
        known_topics={item["name"].casefold() for item in topic_definitions_for(category)}
        for topic in topics:
            if topic.casefold() not in known_topics:
                continue
            catalog.setdefault(category, {}).setdefault(topic.casefold(), []).append(source)
    return catalog


def _catalog_topic_names(source_catalog, category, level=None):
    """Return known topics matching source_catalog plus any new .md-defined topics."""
    category_sources=source_catalog.get(category,{})
    known_all={item["name"].casefold() for item in topic_definitions_for(category)}
    names=[item["name"] for item in topic_definitions_for(category,level) if item["name"].casefold() in category_sources]
    seen={name.casefold() for name in names}
    for topic_key,sources in category_sources.items():
        if topic_key in known_all or topic_key in seen:
            continue
        display_name=next(
            (str(topic).strip() for source in sources for topic in (source.get("agent_topics") or []) if str(topic).strip().casefold()==topic_key),
            topic_key,
        )
        names.append(display_name)
        seen.add(topic_key)
    return names


def _attach_source_context(slots, catalog):
    import random
    for slot in slots:
        matches=catalog.get(slot["category"], {}).get(str(slot["topic"]).casefold(), [])
        if not matches:
            raise APIError(
                f"Learning Hub source content is not available for {slot['category']} — {slot['topic']}. Choose another category or adjust the Mixed Test categories.",
                409,"learning_source_unavailable",
            )
        source=random.choice(matches)
        slot["source_context"]={key:source[key] for key in ("title","takeaways","formulas","example") if source.get(key)}


def log_timing(endpoint,test_id,step,started):
    duration_ms=(time.perf_counter()-started)*1000
    current_app.logger.info(
        "Assessment timing endpoint=%s test=%s step=%s duration_ms=%.2f",
        endpoint,test_id,step,duration_ms,
    )
    return duration_ms


def synchronous_recommendation(test):
    """Resolve and persist one final recommendation during Results loading."""
    recommendation=AIRecommendation.query.filter_by(test_id=test.id).first()
    if recommendation and recommendation.recommendation_text and recommendation.status=="completed":
        return recommendation
    if (
        recommendation and recommendation.recommendation_text
        and recommendation.status=="failed"
        and recommendation.attempt_count>=MAX_RECOMMENDATION_ATTEMPTS
    ):
        return recommendation
    if not recommendation:
        recommendation=AIRecommendation(id=str(uuid.uuid4()),test_id=test.id,student_id=test.student_id,status="pending",attempt_count=0)
        db.session.add(recommendation)

    started=time.perf_counter()
    recommendation.status="processing"
    recommendation.attempt_count=(recommendation.attempt_count or 0)+1
    timeout=current_app.config["RECOMMENDATION_TIMEOUT_SECONDS"]
    try:
        text,model,usage=generate_recommendation(
            analytics_payload([test]),
            deadline=time.monotonic()+timeout,
            timeout=timeout,
        )
        recommendation.recommendation_text=text
        recommendation.model_version=model
        recommendation.status="completed"
        recommendation.last_error=None
        if any(int(usage.get(key,0) or 0)>0 for key in ("input_tokens","output_tokens","total_tokens")):
            record_usage(test.student_id,"recommendation",model,usage,test.id)
        current_app.logger.info(
            "Recommendation timing test=%s status=completed duration_ms=%.2f model=%s provider_wait_ms=%s retry_count=%s",
            test.id,(time.perf_counter()-started)*1000,model,usage.get("provider_wait_ms",0),usage.get("provider_retry_count",0),
        )
    except Exception as exc:
        recommendation.recommendation_text=RECOMMENDATION_FALLBACK
        recommendation.model_version="deterministic-fallback"
        recommendation.status="failed"
        recommendation.last_error=f"{type(exc).__name__}: {str(exc)}"[:500]
        current_app.logger.warning(
            "Recommendation fallback test=%s learner=%s mode=%s category=%s "
            "attempt=%s/%s duration_ms=%.2f error_type=%s error_kind=%s "
            "status_code=%s retry_after=%s error=%s",
            test.id,test.student_id,test.test_mode,
            test.selected_category or "Mixed Test",recommendation.attempt_count,
            MAX_RECOMMENDATION_ATTEMPTS,(time.perf_counter()-started)*1000,
            type(exc).__name__,getattr(exc,"kind",None),
            getattr(exc,"status_code",None),getattr(exc,"retry_after",None),
            str(exc)[:500],
        )
    db.session.commit()
    return recommendation


def abandon_attempt(test,reason):
    """Forfeit an active attempt without deleting its audit/history record."""
    if test.status not in {"generating","ready","in_progress"}:
        return False
    test.status="abandoned"
    clear_test_cache(test.id)
    test.last_activity_at=utcnow()
    record_event("test_abandoned",test.student_id,test.id,{"reason":reason,"answered_count":max(0,test.current_sequence-1)})
    return True


def refresh_answer_totals(test):
    """Rebuild score counters from each question's latest saved answer."""
    answers=AptitudeAnswer.query.filter_by(test_id=test.id).all()
    test.correct_count=sum(int(answer.is_correct) for answer in answers)
    test.wrong_count=sum(int(not answer.is_correct and not answer.timed_out) for answer in answers)
    test.timed_out_count=sum(int(answer.timed_out) for answer in answers)


def finalize_attempt(test,reason):
    """Finalize once, scoring only the latest saved choice for each question."""
    refresh_answer_totals(test)
    remaining=overall_remaining_seconds(test)
    test.total_time_seconds=max(0,int(test.total_duration_seconds or 0)-remaining)
    test.percentage=round(test.correct_count/test.total_questions*100,2) if test.total_questions else 0
    test.status="completed"
    test.completed_at=utcnow()
    test.score=test.correct_count
    test.last_activity_at=utcnow()
    enqueue_job("analytics",test.student_id,test.id)
    record_event("test_completed",test.student_id,test.id,{"score":test.score,"reason":reason})

def _schedule_chapter_lesson_slots(chapter_contexts, known_topics, total_slots=CATEGORY_PRACTICE_QUESTION_COUNT, recent_topics=()):
    """Build lesson-first round-robin (topic, source_context) slots for chapter practice.

    Allocates one slot per distinct lesson before assigning additional slots to
    multi-topic lessons, rotating through each lesson's mapped topics on
    subsequent passes. For chapters with more lessons than total_slots, lessons
    not covered in recent_topics are prioritized first.
    """
    lesson_units=[]
    for source in chapter_contexts:
        if not isinstance(source,dict):
            raise APIError("This chapter contains invalid Aptitude source content.",409,"chapter_source_unmapped")
        raw_topics=source.get("agent_topics") or source.get("agent_topic") or []
        raw_topics=raw_topics if isinstance(raw_topics,list) else [raw_topics]
        lesson_topics=[known_topics.get(str(value).strip().casefold()) or str(value).strip()[:120] for value in raw_topics if str(value).strip()]
        lesson_topics=[value for value in lesson_topics if value]
        source_context={key:source.get(key) for key in ("title","takeaways","formulas","example") if source.get(key)}
        if not lesson_topics or not source_context:
            raise APIError("Every lesson in this chapter needs mapped Aptitude source content.",409,"chapter_source_unmapped")
        lesson_units.append((lesson_topics,source_context))
    if not lesson_units:
        raise APIError("This chapter has no usable Aptitude source content.",409,"chapter_source_unavailable")
    if len(lesson_units)>total_slots and recent_topics:
        recent_set={str(topic).strip().casefold() for topic in recent_topics if str(topic).strip()}
        if recent_set:
            lesson_units=[
                unit
                for _,unit in sorted(
                    enumerate(lesson_units),
                    key=lambda item:(
                        1 if any(topic.casefold() in recent_set for topic in item[1][0]) else 0,
                        item[0],
                    ),
                )
            ]
    scheduled=[]
    lesson_count=len(lesson_units)
    for index in range(total_slots):
        lesson_topics,source_context=lesson_units[index % lesson_count]
        topic=lesson_topics[(index // lesson_count) % len(lesson_topics)]
        scheduled.append((topic,source_context))
    return scheduled


@bp.post("/tests")
@require_student
@mysql_rate_limit(
    "start_test",10,3600,
    limit_config="START_TEST_RATE_LIMIT",
    window_config="START_TEST_RATE_WINDOW_SECONDS",
)
def create_test():
    body=request.get_json(silent=True) or {}
    if not isinstance(body,dict):raise APIError("Request body must be a JSON object",400,"invalid_request")
    mode=str(body.get("mode") or "mixed").strip()
    if mode not in {"mixed","category_practice"}:raise APIError("mode must be mixed or category_practice",400,"invalid_test_mode")
    category=str(body.get("category") or "").strip() or None
    level=str(body.get("level") or "").strip() or None
    # The learner's platform level (beginner/medium/hard/professional). Every
    # question of a Mixed Test is set at it; Professional is pitched above Hard.
    learner_level=str(body.get("learner_level") or "").strip().lower() or None
    if learner_level is not None and learner_level not in LEARNER_LEVEL_DIFFICULTY:
        raise APIError("learner_level must be beginner, medium, hard or professional",400,"invalid_learner_level")
    rigor=PROFESSIONAL_RIGOR if learner_level=="professional" else None
    target_role=str(body.get("target_role") or "").strip()
    target_skills=body.get("target_skills") or body.get("skills") or []
    if not isinstance(target_skills,list):
        target_skills=[]
    target_skills=normalize_technical_skills(target_skills)
    role_context=role_technical_context(target_role,target_skills)
    # Specific roles select their own formatter. Generic or missing roles are
    # deliberately language-neutral and ignore any legacy browser language.
    has_role_context = "target_role" in body or "target_skills" in body or "skills" in body
    requested_language = None if has_role_context and role_context["family"] in LANGUAGE_FREE_FAMILIES else str(body.get("technical_language") or DEFAULT_TECHNICAL_LANGUAGE).strip()
    if target_role and role_context["family"] not in LANGUAGE_FREE_FAMILIES:
        requested_language=role_context["language"]
    language_by_key={language.casefold():language for language in TECHNICAL_LANGUAGES}
    if requested_language is not None:
        if requested_language.casefold() not in language_by_key:
            raise APIError("Choose C, Java, Python or SQL",400,"invalid_technical_language")
        requested_language=language_by_key[requested_language.casefold()]
    student_timezone=valid_timezone(body.get("timezone"))
    # Company Prep: a lesson's topics for Category Practice. Optional; without
    # them nothing changes, and topics this category does not have are ignored.
    raw_topics=body.get("topics")
    lesson_topics=([str(topic).strip()[:120] for topic in raw_topics if str(topic).strip()][:20]
                   if mode=="category_practice" and isinstance(raw_topics,list) else [])
    source_catalog=_validated_source_catalog(body.get("aptitude_sources"))
    contextual_lesson=body.get("contextual_lesson")
    contextual_chapter=body.get("contextual_chapter")
    chapter_contexts=body.get("chapter_contexts")
    lesson_context=body.get("lesson_context") if isinstance(body.get("lesson_context"),dict) else None
    studied_topics={str(value).casefold() for value in body.get("studied_topics",[]) if isinstance(value,str)} if isinstance(body.get("studied_topics",[]),list) else set()
    test_id=str(uuid.uuid4())
    selected_topics=None
    selected_category=category
    selected_level=level
    mixed_counts=None
    mixed_topics=None
    if contextual_chapter:
        if not isinstance(chapter_contexts,list) or not chapter_contexts:
            raise APIError("The selected Learning Hub chapter content could not be loaded. Reopen the chapter and try again.",404,"chapter_source_unavailable")
        categories={str(source.get("agent_category") or "").strip() for source in chapter_contexts if isinstance(source,dict)}
        if len(categories)!=1 or not next(iter(categories),""):
            raise APIError("This chapter does not have one consistent Aptitude category mapping.",409,"chapter_source_unmapped")
        category=next(iter(categories))
        definitions=topic_definitions_for(category) if category in CATEGORIES else []
        known_topics={str(item["name"]).casefold():str(item["name"]) for item in definitions}
        recent_chapter_topics=(
            recent_topics_for_category(g.student.id,category)
            if len(chapter_contexts)>CATEGORY_PRACTICE_QUESTION_COUNT
            else []
        )
        scheduled_sources=_schedule_chapter_lesson_slots(
            chapter_contexts,known_topics,CATEGORY_PRACTICE_QUESTION_COUNT,
            recent_topics=recent_chapter_topics,
        )
        level={"beginner":"Beginner","medium":"Intermediate","hard":"Advanced","professional":"Advanced"}.get(learner_level or "beginner","Beginner")
        selected_category=category
        selected_level=level
        selected_topics=[topic for topic,_ in scheduled_sources]
        technical_language=None
        slots=build_category_slots(category,level,selected_topics,rigor=rigor,preserve_explicit_topic_schedule=True)
        for slot,(_,source_context) in zip(slots,scheduled_sources):
            slot["source_context"]=source_context
        if len(slots)!=CATEGORY_PRACTICE_QUESTION_COUNT or not all(slot.get("source_context") for slot in slots):
            raise APIError("This chapter does not contain enough mapped content to prepare a practice test.",409,"chapter_source_unavailable")
    elif contextual_lesson:
        if not lesson_context:
            raise APIError("The selected Learning Hub lesson could not be loaded. Reopen the lesson and try again.",404,"lesson_source_unavailable")
        category=str(lesson_context.get("agent_category") or "")
        topics=lesson_context.get("agent_topics") or [lesson_context.get("agent_topic")]
        topics=[str(value).strip() for value in topics if isinstance(value,str) and value.strip()]
        if category not in CATEGORIES or not topics:
            raise APIError("This Learning Hub lesson is not mapped to an Aptitude topic yet.",409,"lesson_source_unmapped")
        level={"beginner":"Beginner","medium":"Intermediate","hard":"Advanced","professional":"Advanced"}.get(learner_level or "beginner","Beginner")
        selected_category=category
        selected_level=level
        selected_topics=[topics[index % len(topics)] for index in range(CATEGORY_PRACTICE_QUESTION_COUNT)]
        technical_language=None
        slots=build_category_slots(category,level,selected_topics,rigor=rigor,preserve_explicit_topic_schedule=True)
        for slot in slots:
            slot["source_context"]={key:lesson_context[key] for key in ("title","takeaways","formulas","example") if lesson_context.get(key)}
        assign_question_focuses(slots)
        if not slots or not all(slot.get("source_context") for slot in slots):
            raise APIError("This lesson does not contain enough mapped content to prepare a practice test.",409,"lesson_source_unavailable")
    elif mode=="category_practice":
        if category not in CATEGORIES:raise APIError("Choose a valid aptitude category",400,"invalid_category")
        if level not in CATEGORY_LEVELS:raise APIError("Choose Beginner, Intermediate or Advanced",400,"invalid_level")
        eligible_topics=_catalog_topic_names(source_catalog,category,level)
        if category=="Technical Aptitude" and target_role:
            role_pool={topic.casefold() for topic in role_topics_for_level(target_role,target_skills,level)}
            eligible_topics=[topic for topic in eligible_topics if topic.casefold() in role_pool]
        if lesson_topics:
            lesson_topic_pool={topic.casefold() for topic in lesson_topics}
            eligible_topics=[topic for topic in eligible_topics if topic.casefold() in lesson_topic_pool]
        if not eligible_topics:
            raise APIError(f"Learning Hub source content is not available for {category} at {level} level yet.",409,"learning_source_unavailable")
        selected_topics=select_topics_for_attempt(
            g.student.id,category,level,CATEGORY_PRACTICE_QUESTION_COUNT,
            topic_pool=eligible_topics,strict_topic_pool=True,preferred_topics=studied_topics,
        )
        technical_language=requested_language if category=="Technical Aptitude" else None
        slots=build_category_slots(category,level,selected_topics,technical_language=technical_language,rigor=rigor,technical_role=target_role,technical_skills=target_skills,keep_topics=bool(lesson_topics),preserve_explicit_topic_schedule=True)
        _attach_source_context(slots,source_catalog)
    else:
        if category and category not in CATEGORIES:raise APIError("Choose a valid aptitude category",400,"invalid_category")
        if category or level:raise APIError("Category and level are only accepted for category practice",400,"invalid_mixed_configuration")
        mixed_counts=mixed_counts_by_name(g.student.id)
        eligible_topics_by_category={name:_catalog_topic_names(source_catalog,name) for name in CATEGORIES}
        technical_level={"beginner": "Beginner", "medium": "Intermediate", "hard": "Advanced", "professional": "Advanced"}.get(learner_level or "beginner", "Beginner")
        if target_role:
            role_pool={topic.casefold() for topic in role_topics_for_level(target_role,target_skills,technical_level)}
            eligible_topics_by_category["Technical Aptitude"]=[topic for topic in eligible_topics_by_category["Technical Aptitude"] if topic.casefold() in role_pool]
        missing_categories=[name for name,count in mixed_counts.items() if int(count)>0 and not eligible_topics_by_category.get(name)]
        if missing_categories:
            raise APIError(
                "Learning Hub source content is not available for: " + ", ".join(missing_categories) + ". Set those categories to zero in Mixed Test settings or try again when their lessons are available.",
                409,"learning_source_unavailable",
            )
        mixed_topics=select_mixed_topics_for_attempt(
            g.student.id, mixed_counts, technical_role=target_role,
            technical_skills=target_skills,
            technical_level=technical_level,
            eligible_topics_by_category=eligible_topics_by_category,
            preferred_topics=studied_topics,
        )
        technical_language=requested_language
        slots=build_slots(
            seed=test_id,category_counts=mixed_counts,
            technical_language=technical_language,topics_by_category=mixed_topics,
            difficulty=LEARNER_LEVEL_DIFFICULTY.get(learner_level or ""),rigor=rigor,
            technical_role=target_role,technical_skills=target_skills,allow_repeated_topics=True,preserve_source_topics=True,
        )
        if not slots:raise APIError("Select at least one question",400,"empty_mixed_test")
        _attach_source_context(slots,source_catalog)
    def open_attempt():
        # Runs again after a MySQL deadlock: two new learners starting at the
        # same moment can lock each other's index gaps on aptitude_tests.
        abandon_stale_tests(g.student.id)
        db.session.query(Student).filter_by(id=g.student.id).with_for_update().one()
        active_tests=AptitudeTest.query.filter(AptitudeTest.student_id==g.student.id,AptitudeTest.status.in_(["generating","ready","in_progress"])).with_for_update().all()
        for active in active_tests:
            abandon_attempt(active,"superseded_by_new_test")
        hint_budget=2 if mode=="category_practice" else current_app.config["HINTS_PER_TEST"]
        technical_context={"role": role_context["role"], "family": role_context["family"], "skills": [str(skill).strip() for skill in target_skills if str(skill).strip()]} if target_role or target_skills else None
        test=AptitudeTest(id=test_id,student_id=g.student.id,status="generating",total_questions=len(slots),test_mode=mode,selected_category=selected_category if mode=="category_practice" else None,selected_level=selected_level if mode=="category_practice" else None,technical_language=technical_language,technical_context=technical_context,timezone=student_timezone,focus_category=None,mixed_category_counts=mixed_counts,hints_allowed=hint_budget)
        if selected_topics:
            # Question one is generated before the successful topic schedule is
            # persisted, so keep the planned schedule on this ORM instance.
            test._category_topic_schedule=list(selected_topics)
        if mixed_topics:
            # Preserve the selected schedules until successful generation commits
            # them to the shared learner history rows.
            test._mixed_topic_schedules={
                category:list(topics) for category,topics in mixed_topics.items()
            }
        db.session.add(test)
        # AuditEvent references the new test. Flush the parent first so MySQL's
        # foreign-key check never observes the audit row before aptitude_tests.
        db.session.flush()
        record_event("test_created",g.student.id,test.id)
        db.session.commit()
        return test
    test=retry_on_deadlock(open_attempt)
    try:
        questions,model,usage=generate_and_store_question_batch(test,slots)
        if len(questions)!=test.total_questions and len(questions)>=1:
            current_app.logger.warning(
                "Partial test prepared test_id=%s delivered=%s requested=%s",
                test.id,len(questions),test.total_questions,
            )
            test.total_questions=len(questions)
        if mode=="category_practice":
            save_last_topics(
                g.student.id,selected_category,selected_level,
                getattr(test,"_category_topic_schedule",selected_topics),
            )
        else:
            save_mixed_topics(
                g.student.id,getattr(test,"_mixed_topic_schedules",mixed_topics),
            )
        test.total_duration_seconds=calculate_test_duration(test)
        if not test.total_duration_seconds: raise ValueError("Generated questions have invalid difficulty timing")
        test.status="ready";test.last_activity_at=utcnow();record_event("generation_completed",g.student.id,test.id,{"model":model,"mode":mode,"question_count":len(questions),"difficulty_strategy":"fixed","provider_attempts":usage.get("provider_attempt_count",0),"total_duration_seconds":test.total_duration_seconds});db.session.commit()
        return {"test_id":test.id,"status":test.status},201
    except ProviderError as exc:
        clear_test_cache(test.id)
        internal_code=provider_error_code(exc)
        request_id=request.environ.get("aptitude.request_id") or request.headers.get("X-Request-ID")
        db.session.rollback();test=db.session.get(AptitudeTest,test.id);test.status="failed";record_event("generation_failed",g.student.id,test.id,{"error_type":exc.kind,"internal_code":internal_code});db.session.commit()
        current_app.logger.warning("Test generation provider failure request_id=%s test_id=%s internal_code=%s kind=%s error=%s",request_id,test.id,internal_code,exc.kind,str(exc)[:200])
        if exc.kind=="rate_limit":
            raise APIError("AI generation is temporarily rate-limited. Please wait a few minutes and try again.",503,"ai_rate_limited") from exc
        raise APIError("AI generation is temporarily unavailable. Please try again shortly.",503,"ai_unavailable") from exc
    except Exception as exc:
        clear_test_cache(test.id)
        internal_code=getattr(exc,"error_code",None) or ("NO_TOPICS" if "topic" in str(exc).lower() else "VALIDATION_EXHAUSTED")
        request_id=request.environ.get("aptitude.request_id") or request.headers.get("X-Request-ID")
        db.session.rollback();test=db.session.get(AptitudeTest,test.id);test.status="failed";record_event("generation_failed",g.student.id,test.id,{"error_type":type(exc).__name__,"internal_code":internal_code,"reason":str(exc)[:200]});db.session.commit();current_app.logger.exception("Test generation failed request_id=%s test_id=%s internal_code=%s: %s",request_id,test.id,internal_code,str(exc)[:200])
        raise APIError("We could not prepare a quality assessment right now. Please try again shortly.",503,"generation_failed") from exc

@bp.get("/tests/<test_id>/status")
@require_student
def status(test_id):
    test=owned_test(test_id);return {"test_id":test.id,"status":test.status}


@bp.get("/tests/<test_id>/question")
@require_student
def question(test_id):
    total_started=time.perf_counter();step_started=time.perf_counter()
    test=db.session.query(AptitudeTest).filter_by(id=test_id,student_id=g.student.id).with_for_update().first()
    if not test: raise APIError("Assessment not found",404,"test_not_found")
    log_timing("question",test_id,"owned_test_query",step_started)
    stored_count=AptitudeTestQuestion.query.filter_by(test_id=test.id).count()
    if stored_count!=test.total_questions:
        abandon_attempt(test,"legacy_incomplete_question_batch")
        db.session.commit()
        raise APIError("This earlier attempt cannot continue after the question-generation update. Start a new test.",409,"legacy_attempt_restart_required")
    if test.status=="ready":test.status="in_progress";ensure_overall_timer(test)
    if test.status!="in_progress":raise APIError("This assessment is not active",409,"test_not_active")
    ensure_overall_timer(test)
    requested=request.args.get("sequence", type=int)
    if requested is not None and (requested < 1 or requested > test.total_questions):
        raise APIError("Question number is out of range",400,"invalid_question_sequence")
    target_sequence=requested or test.current_sequence
    step_started=time.perf_counter();item=AptitudeTestQuestion.query.filter_by(test_id=test.id,sequence_no=target_sequence).first();log_timing("question",test_id,"stored_question_query",step_started)
    if not item:raise APIError("The stored question is unavailable. Start a new test.",409,"stored_question_missing")
    test.current_sequence=item.sequence_no
    if overall_remaining_seconds(test)<=0: raise APIError("The assessment time has expired",409,"test_timed_out")
    item.visited=True
    test.last_activity_at=utcnow();record_event("question_served",g.student.id,test.id,{"sequence":item.sequence_no});step_started=time.perf_counter();db.session.commit();log_timing("question",test_id,"db_commit",step_started)
    log_timing("question",test_id,"total",total_started)
    return public_question(item,test)


@bp.post("/tests/<test_id>/skip")
@require_student
def skip(test_id):
    test=db.session.query(AptitudeTest).filter_by(id=test_id,student_id=g.student.id).with_for_update().first()
    if not test: raise APIError("Assessment not found",404,"test_not_found")
    if test.status!="in_progress": raise APIError("This assessment is not active",409,"test_not_active")
    ensure_overall_timer(test)
    if overall_remaining_seconds(test)<=0: raise APIError("The assessment time has expired",409,"test_timed_out")
    current=db.session.query(AptitudeTestQuestion).filter_by(test_id=test.id,sequence_no=test.current_sequence).with_for_update().first()
    if not current or current.answer: raise APIError("This question cannot be skipped",409,"question_not_active")
    current.visited=True
    target=(AptitudeTestQuestion.query.filter_by(test_id=test.id).filter(AptitudeTestQuestion.sequence_no>current.sequence_no, AptitudeTestQuestion.answer==None).order_by(AptitudeTestQuestion.sequence_no).first() or AptitudeTestQuestion.query.filter_by(test_id=test.id).filter(AptitudeTestQuestion.answer==None).order_by(AptitudeTestQuestion.sequence_no).first())
    if target:
        test.current_sequence=target.sequence_no
        # The skip response displays the target question directly, without a
        # separate GET /question request. Mark it as served just as the GET
        # endpoint does; otherwise the answer and hint endpoints reject the
        # visible question as question_not_started.
        target.visited=True
    test.last_activity_at=utcnow();record_event("question_skipped",g.student.id,test.id,{"sequence":current.sequence_no})
    db.session.commit()
    return public_question(target or current,test)


@bp.post("/tests/<test_id>/abandon")
@require_student
def abandon(test_id):
    test=db.session.query(AptitudeTest).filter_by(id=test_id,student_id=g.student.id).with_for_update().first()
    if not test: raise APIError("Assessment not found",404,"test_not_found")
    if test.status=="abandoned":
        # Keep the normal idempotent response for a repeated exit, but an
        # attempt that was already expired is terminal and must not be treated
        # as another successful exit action.
        if overall_remaining_seconds(test) <= 0:
            raise APIError("This assessment cannot be exited",409,"test_not_active")
        return {"test_id":test.id,"status":test.status,"abandoned":False}
    if test.status not in {"generating","ready","in_progress"}:
        raise APIError("This assessment cannot be exited",409,"test_not_active")
    # Exit is an explicit learner action and must remain available even when
    # the overall timer reached zero (including a test paused for an exhausted
    # points balance).  Timeout handling for scoring is still performed by the
    # answer endpoint; abandoning here simply ends the attempt without adding
    # an answer or changing its score.
    expired = overall_remaining_seconds(test) <= 0
    changed=abandon_attempt(test,"student_exit")
    if changed:
        if expired:
            # Once the overall clock has elapsed, finalize the attempt so the
            # learner can still open its report. Keep the historical response
            # shape (abandoned=true) for the explicit exit action.
            test.status="completed"
            test.completed_at=utcnow()
            test.score=int(test.correct_count or 0)
            test.percentage=(100.0 * test.score / test.total_questions) if test.total_questions else 0.0
            record_event("test_completed",g.student.id,test.id,{"score":test.score,"reason":"overall_timeout"})
        db.session.commit()
    # Answers are graded when submitted, so an exit can report the score for
    # the questions attempted; unanswered ones are not scored.
    answered=AptitudeAnswer.query.filter_by(test_id=test.id).count()
    return {"test_id":test.id,"status":"abandoned" if expired and changed else test.status,"abandoned":changed,
            "answered_count":answered,"correct_count":int(test.correct_count or 0),
            "total_questions":int(test.total_questions or 0)}

@bp.post("/tests/<test_id>/hint")
@require_student
@mysql_rate_limit("request_hint",10,60)
def hint(test_id):
    total_started=time.perf_counter();step_started=time.perf_counter()
    test=owned_test(test_id);log_timing("hint",test_id,"initial_test_query",step_started)
    if test.status!="in_progress":raise APIError("This assessment is not active",409,"test_not_active")
    ensure_overall_timer(test)
    if overall_remaining_seconds(test)<=0:raise APIError("The assessment time has expired",409,"test_timed_out")
    item=db.session.query(AptitudeTestQuestion).filter_by(test_id=test.id,sequence_no=test.current_sequence).first()
    if not item or (not item.visited and not item.question_started_at):raise APIError("Fetch the current question before requesting a hint",409,"question_not_started")
    cached_hint=get_cached_hint(test.id,item.id) or item.hint_text
    if cached_hint:
        cache_hint(test.id,item.id,cached_hint)
        current_app.logger.info(
            "Hint request test_id=%s question_id=%s sequence=%s operation=hint "
            "model=stored_hint prompt_tokens=0 completion_tokens=0 total_tokens=0 "
            "cache_hit=true provider_attempts=0 status=success",
            test.id,item.id,item.sequence_no,
        )
        return {"hint":cached_hint,"hints_used":test.hints_used,"hints_remaining":max(0,test.hints_allowed-test.hints_used)}
    if not item.hint_requested and test.hints_used>=test.hints_allowed:raise APIError("No conceptual hints remain for this assessment",409,"no_hints_remaining")
    if overall_remaining_seconds(test)<=0:raise APIError("The assessment time has expired",409,"test_timed_out")
    question_id=item.id
    # Serialize the first hint generation on the existing question row. A
    # concurrent request waits, then reuses the persisted hint without a
    # second provider call. The initial cache/DB check above keeps ordinary
    # repeated requests off this lock entirely.
    db.session.rollback();step_started=time.perf_counter()
    test=db.session.query(AptitudeTest).filter_by(id=test_id,student_id=g.student.id).with_for_update().one()
    item=db.session.query(AptitudeTestQuestion).filter_by(id=question_id,test_id=test.id).with_for_update().one()
    if test.status!="in_progress" or test.current_sequence!=item.sequence_no:raise APIError("This assessment is not active",409,"test_not_active")
    cached_hint=get_cached_hint(test.id,item.id) or item.hint_text
    if cached_hint:
        hints_used=test.hints_used;hints_remaining=max(0,test.hints_allowed-test.hints_used)
        db.session.rollback()
        cache_hint(test_id,question_id,cached_hint)
        current_app.logger.info(
            "Hint request test_id=%s question_id=%s sequence=%s operation=hint "
            "model=stored_hint prompt_tokens=0 completion_tokens=0 total_tokens=0 "
            "cache_hit=true provider_attempts=0 status=success",
            test_id,question_id,item.sequence_no,
        )
        return {"hint":cached_hint,"hints_used":hints_used,"hints_remaining":hints_remaining}
    if not item.hint_requested and test.hints_used>=test.hints_allowed:raise APIError("No conceptual hints remain for this assessment",409,"no_hints_remaining")
    if overall_remaining_seconds(test)<=0:raise APIError("The assessment time has expired",409,"test_timed_out")
    log_timing("hint",test_id,"single_flight_lock_and_revalidate",step_started)
    step_started=time.perf_counter()
    try:
        hint_text,usage=generate_hint(item)
    except HintUnavailable as exc:
        db.session.rollback()
        current_app.logger.warning(
            "Hint request test_id=%s question_id=%s sequence=%s operation=hint "
            "prompt_tokens=%s completion_tokens=%s total_tokens=%s cache_hit=false "
            "provider_attempts=%s status=failed error=%s",
            test_id,question_id,item.sequence_no,
            exc.usage.get("input_tokens",0),exc.usage.get("output_tokens",0),
            exc.usage.get("total_tokens",0),exc.usage.get("provider_attempt_count",0),str(exc)[:240],
        )
        raise APIError("A safe hint is temporarily unavailable. Please try again.",503,"hint_unavailable") from exc
    except Exception as exc:
        db.session.rollback()
        current_app.logger.warning(
            "Hint request test_id=%s question_id=%s sequence=%s operation=hint "
            "prompt_tokens=0 completion_tokens=0 total_tokens=0 cache_hit=false "
            "provider_attempts=0 status=failed error_type=%s error=%s",
            test_id,question_id,item.sequence_no,type(exc).__name__,str(exc)[:240],
        )
        raise APIError("A hint is temporarily unavailable. Please try again.",503,"hint_unavailable") from exc
    log_timing("hint",test_id,"provider_and_safety",step_started)
    first_request=not item.hint_requested
    item.hint_text=hint_text;item.hint_requested=True;item.hint_requested_at=item.hint_requested_at or utcnow()
    if first_request:test.hints_used+=1
    test.last_activity_at=utcnow()
    source="deterministic_fallback" if usage.get("fallback") else "live_openai"
    if any(int(usage.get(key,0) or 0)>0 for key in ("input_tokens","output_tokens","total_tokens")):
        record_usage(g.student.id,"hint",usage.get("model") or "deterministic-fallback",usage,test.id,item.id)
    record_event("hint_requested",g.student.id,test.id,{"sequence":item.sequence_no,"hints_used":test.hints_used,"source":source})
    step_started=time.perf_counter();db.session.commit();cache_hint(test.id,item.id,hint_text);log_timing("hint",test_id,"db_commit",step_started)
    current_app.logger.info(
        "Hint request test_id=%s question_id=%s sequence=%s operation=hint model=%s "
        "prompt_tokens=%s completion_tokens=%s total_tokens=%s cache_hit=false "
        "provider_attempts=%s status=success",
        test.id,item.id,item.sequence_no,usage.get("model") or "deterministic-fallback",
        usage.get("input_tokens",0),usage.get("output_tokens",0),usage.get("total_tokens",0),
        usage.get("provider_attempt_count",0),
    )
    log_timing("hint",test_id,"total",total_started)
    return {"hint":hint_text,"hints_used":test.hints_used,"hints_remaining":max(0,test.hints_allowed-test.hints_used)}

@bp.post("/tests/<test_id>/answer")
@require_student
@mysql_rate_limit("submit_answer",30,60)
def answer(test_id):
    total_started=time.perf_counter();step_started=time.perf_counter()
    test=db.session.query(AptitudeTest).filter_by(id=test_id,student_id=g.student.id).with_for_update().first()
    if not test: raise APIError("Assessment not found",404,"test_not_found")
    log_timing("answer",test_id,"owned_test_query",step_started)
    if test.status!="in_progress":raise APIError("This assessment is not active",409,"test_not_active")
    ensure_overall_timer(test)
    body=request.get_json(silent=True) or {}
    if not isinstance(body,dict):raise APIError("Request body must be a JSON object",400,"invalid_request")
    remaining_seconds=overall_remaining_seconds(test)
    if body.get("timed_out") and remaining_seconds>CLIENT_TIMEOUT_GRACE_SECONDS:raise APIError("Time remains on this assessment",409,"time_remaining")
    timed_out=remaining_seconds<=0 or bool(body.get("timed_out"))
    if body.get("finalize_test") and not timed_out:
        finalize_attempt(test,"learner_submitted")
        db.session.commit()
        clear_test_cache(test.id)
        return {"is_correct":None,"timed_out":False,"correct_answer":None,"explanation":None,
                "evaluation_source":None,"hint_requested":False,"complete":True,"next_sequence":None}

    step_started=time.perf_counter();item=db.session.query(AptitudeTestQuestion).filter_by(test_id=test.id,sequence_no=test.current_sequence).with_for_update().first();log_timing("answer",test_id,"current_question_query",step_started)
    if timed_out:
        # If the learner was reviewing an answered question at the deadline,
        # preserve the existing behavior of recording one timeout against the
        # first unanswered question. A fully answered attempt needs no extra
        # answer row just to close it.
        if item and AptitudeAnswer.query.filter_by(question_id=item.id).first():
            item=(AptitudeTestQuestion.query.filter_by(test_id=test.id)
                  .filter(~AptitudeTestQuestion.answer.has())
                  .order_by(AptitudeTestQuestion.sequence_no).with_for_update().first())
        if item and not AptitudeAnswer.query.filter_by(question_id=item.id).first():
            db.session.add(AptitudeAnswer(
                id=str(uuid.uuid4()),test_id=test.id,student_id=g.student.id,question_id=item.id,
                selected_answer=None,correct_answer=item.correct_answer,is_correct=False,timed_out=True,
                time_taken_seconds=min(elapsed_seconds(item),item.allowed_time_seconds),evaluation_source="timeout",
            ))
            db.session.flush()
        finalize_attempt(test,"time_expired")
        db.session.commit()
        if item:
            clear_hint(test.id,item.id)
        clear_test_cache(test.id)
        return {"is_correct":None,"timed_out":True,"correct_answer":None,"explanation":None,
                "evaluation_source":"timeout","hint_requested":False,"complete":True,"next_sequence":None}

    if not item or (not item.visited and not item.question_started_at):raise APIError("Fetch the current question before submitting",409,"question_not_started")
    step_started=time.perf_counter();existing_answer=AptitudeAnswer.query.filter_by(question_id=item.id).with_for_update().first();log_timing("answer",test_id,"existing_answer_query",step_started)
    selected=str(body.get("selected_answer") or "").upper()
    if selected not in {"","A","B","C","D"}:raise APIError("selected_answer must be A, B, C or D",400,"invalid_answer")
    elapsed=elapsed_seconds(item)
    if not selected:raise APIError("Select an answer before submitting",400,"answer_required")
    step_started=time.perf_counter();verdict,source=evaluate_answer(item,selected);log_timing("answer",test_id,"evaluate_answer",step_started)
    if existing_answer:
        # One row per question remains the source of truth; edits replace its
        # selected choice and score rather than adding another attempt.
        existing_answer.selected_answer=selected
        existing_answer.correct_answer=item.correct_answer
        existing_answer.is_correct=verdict
        existing_answer.timed_out=False
        existing_answer.evaluation_source=source
        existing_answer.answered_at=utcnow()
    else:
        db.session.add(AptitudeAnswer(id=str(uuid.uuid4()),test_id=test.id,student_id=g.student.id,question_id=item.id,selected_answer=selected,correct_answer=item.correct_answer,is_correct=verdict,timed_out=False,time_taken_seconds=min(elapsed,item.allowed_time_seconds),evaluation_source=source))
    test.last_activity_at=utcnow();db.session.flush();refresh_answer_totals(test);log_timing("answer",test_id,"db_flush",step_started)
    next_item=(AptitudeTestQuestion.query.filter_by(test_id=test.id)
               .filter(AptitudeTestQuestion.sequence_no>item.sequence_no,~AptitudeTestQuestion.answer.has())
               .order_by(AptitudeTestQuestion.sequence_no).first() or
               AptitudeTestQuestion.query.filter_by(test_id=test.id)
               .filter(~AptitudeTestQuestion.answer.has())
               .order_by(AptitudeTestQuestion.sequence_no).first())
    if next_item:
        test.current_sequence=next_item.sequence_no
    else:
        test.current_sequence=item.sequence_no
    record_event("answer_submitted",g.student.id,test.id,{"sequence":item.sequence_no,"timed_out":timed_out,"evaluation_source":source});step_started=time.perf_counter();db.session.commit();log_timing("answer",test_id,"db_commit",step_started)
    clear_hint(test.id,item.id)
    log_timing("answer",test_id,"total",total_started)
    # Correctness stays private until test finalization so a revisited answer
    # cannot reveal the answer key while the learner still has time to edit.
    return {"is_correct":None,"timed_out":False,"correct_answer":None,"explanation":None,
            "evaluation_source":source,"hint_requested":bool(item.hint_requested),
            "complete":False,"next_sequence":next_item.sequence_no if next_item else None}

@bp.get("/tests/<test_id>")
@require_student
def detail(test_id):
    test=owned_test(test_id)
    if test.status!="completed":raise APIError("Results are available after completion",409,"results_unavailable")
    recommendation=synchronous_recommendation(test)
    return {**test_summary(test),"questions":[{"sequence":q.sequence_no,"category":q.category,"topic":q.topic,"topic_is_starred":topic_is_starred(q.category,q.topic),"difficulty":q.difficulty,"difficulty_reason":q.difficulty_reason,"question":q.question_text,"options":q.options,"selected_answer":q.answer.selected_answer if q.answer else None,"correct_answer":q.correct_answer,"is_correct":q.answer.is_correct if q.answer else False,"timed_out":q.answer.timed_out if q.answer else True,"time_taken_seconds":q.answer.time_taken_seconds if q.answer else 0,"hint_requested":bool(q.hint_requested),"hint_text":None,"explanation":normalize_explanation(q.explanation)} for q in test.questions],"recommendation":recommendation.recommendation_text,"recommendation_status":recommendation.status}


@bp.get("/tests/<test_id>/download")
@require_student
def download_results(test_id):
    test=db.session.get(AptitudeTest,test_id)
    if not test:
        raise APIError("Assessment not found",404,"test_not_found")
    if test.student_id!=g.student.id:
        raise APIError("You do not have permission to download this assessment",403,"test_forbidden")
    if test.status!="completed":
        raise APIError("Results can only be downloaded after completion",409,"results_unavailable")
    try:
        pdf=generate_test_results_pdf(
            test,g.student,
            fallback_timezone=valid_timezone(request.headers.get("X-Student-Timezone")),
        )
    except Exception:
        current_app.logger.exception(
            "Assessment PDF generation failed test=%s learner=%s mode=%s",
            test.id,g.student.id,test.test_mode,
        )
        raise
    date=(test.completed_at or utcnow()).strftime("%Y-%m-%d")
    filename=f"test-results-{date}-{test.id}.pdf"
    record_event("test_results_downloaded",g.student.id,test.id,{"filename":filename})
    db.session.commit()
    return send_file(
        BytesIO(pdf),mimetype="application/pdf",as_attachment=True,
        download_name=filename,max_age=0,
    )
