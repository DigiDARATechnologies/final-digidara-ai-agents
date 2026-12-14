import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RETRY_START_TEST, START_CONTEXTUAL_CHAPTER, START_CONTEXTUAL_LESSON, type AptitudeFlowState } from "../lib/aptitudeFlow";
import { getMixedTestConfig, saveMixedTestConfig, type MixedTestCategory, type MixedTestConfig } from "../lib/aptitudeApi";
import { renderMessageText } from "../lib/messageText";
import { learnerGoal, learnerLevel } from "../lib/learnerContext";
import { aptitudeSetsFor, PRACTICE_MENU, PRACTICE_START } from "../lib/companyPractice";

const LEVEL_DIFFICULTY = { beginner: "Easy", medium: "Medium", hard: "Hard", professional: "Professional" } as const;

const CATEGORY_DETAILS: Record<string, string> = {
  "Quantitative Aptitude": "Numerical and mathematical problem-solving.",
  "Logical Reasoning": "Pattern recognition and logical deduction.",
  "Verbal Ability": "Language, comprehension, and grammar skills.",
  "Analytical Reasoning": "Structured problem-solving and reasoning puzzles.",
  "Computer Fundamentals": "Core computer science concepts.",
  "Technical Aptitude": "Programming logic and technical problem-solving.",
};

const CATEGORY_ICONS: Record<string, string> = {
  "Quantitative Aptitude": "🔢", "Logical Reasoning": "🧩", "Verbal Ability": "📖",
  "Analytical Reasoning": "💡", "Computer Fundamentals": "🖥️", "Technical Aptitude": "</>",
};

const TECHNICAL_TOPIC_DETAILS: Record<string, string> = {
  python: "Python programming fundamentals, functions, and data structures",
  javascript: "JavaScript, web, and API fundamentals",
  react: "React components, state, and frontend integration",
  sql: "SQL queries, joins, tables, and database reasoning",
  "machine learning": "Machine learning datasets, models, evaluation, and overfitting",
  "power bi": "Power BI reports, measures, dashboards, and data visualization",
  flask: "Flask APIs, routing, and request handling",
  django: "Django models, views, routing, and web application structure",
};

function technicalTopicSummary(): string[] {
  const goal = learnerGoal();
  const matched = (goal?.skills || [])
    .map((skill) => {
      const cleaned = skill.trim();
      if (!cleaned) return "";
      return TECHNICAL_TOPIC_DETAILS[cleaned.toLowerCase()] ||
        `${cleaned} concepts, tools, and practical problem-solving`;
    })
    .filter(Boolean);
  return matched.length ? Array.from(new Set(matched)) : [
    "Programming fundamentals, object-oriented concepts, and data structures",
    "Database, networking, operating-system, and software-engineering basics",
  ];
}

function TechnicalTopicPreview() {
  const goal = learnerGoal();
  const topics = technicalTopicSummary();
  return <div className="aptitude-topic-preview" aria-label="Technical Aptitude topics"><strong>Technical topics covered</strong><small>{goal?.skills?.length ? `Based on your ${goal.targetRole} skills:` : "General software and IT fundamentals:"}</small><ul>{topics.map((topic) => <li key={topic}>{topic}</li>)}</ul></div>;
}

function OverviewStat({ label, value }: { label: string; value: string }) {
  return <div className="aptitude-overview-stat"><span>{label}</span><strong>{value}</strong></div>;
}

function Timer({ seconds, total }: { seconds: number; total: number }) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remaining = Math.max(0, seconds) % 60;
  const progress = total > 0 ? Math.max(0, Math.min(100, seconds / total * 100)) : 0;
  return <div className={`aptitude-countdown${seconds <= 10 ? " urgent" : ""}`} role="timer" aria-live={seconds <= 10 ? "polite" : "off"} aria-label={`${seconds} seconds remaining`}><span>⏱</span><strong>{minutes}:{String(remaining).padStart(2, "0")}</strong><small>{seconds > 0 ? "remaining" : "time expired"}</small><i aria-hidden="true"><b style={{ width: `${progress}%` }} /></i></div>;
}

function ExitTestControl({ onExit, pending = false }: { onExit: () => void; pending?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!confirming) return;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setConfirming(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirming]);
  return <>
    <button type="button" className="aptitude-exit-trigger" onClick={() => setConfirming(true)} disabled={pending}>Exit Test</button>
    {confirming && <div className="aptitude-exit-backdrop"><div className="aptitude-exit-dialog" role="alertdialog" aria-modal="true" aria-labelledby="aptitude-exit-title" aria-describedby="aptitude-exit-description">
      <h2 id="aptitude-exit-title">Exit Test?</h2>
      <p id="aptitude-exit-description">Are you sure you want to exit this test? Your current test attempt will be ended and you cannot continue it.</p>
      <div className="aptitude-exit-dialog-actions"><button type="button" ref={cancelRef} onClick={() => setConfirming(false)}>Cancel</button><button type="button" className="aptitude-exit-confirm" disabled={pending} onClick={() => { setConfirming(false); onExit(); }}>Exit Test</button></div>
    </div></div>}
  </>;
}

export default function AptitudePracticePanel({ state, onChoose, onExpire, hintPending = false, exitPending = false }: { state: AptitudeFlowState; onChoose: (value: string, label?: string) => void; onExpire: () => void; hintPending?: boolean; exitPending?: boolean }) {
  const [config, setConfig] = useState<MixedTestConfig | null>(null);
  const [draft, setDraft] = useState<MixedTestCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const expiredQuestionRef = useRef("");
  const deadlineRef = useRef({ questionKey: "", at: Number.POSITIVE_INFINITY });
  const questionKey = `${state.testId || ""}`;

  useEffect(() => {
    if (state.mode !== "mixed" || !state.sessionToken || state.step !== "awaiting_language") return;
    let active = true;
    setLoading(true);
    getMixedTestConfig(state.sessionToken)
      .then((result) => { if (active) { setConfig(result); setDraft(result.categories); setError(""); } })
      .catch((requestError) => { if (active) setError((requestError as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [state.mode, state.sessionToken, state.step]);

  useLayoutEffect(() => {
    const remaining = Number(state.question?.overall_remaining_seconds ?? state.question?.remaining_seconds ?? state.question?.allowed_time_seconds ?? 0);
    const deadline = Number(state.question?.deadline_at_ms || Date.now() + remaining * 1000);
    // Record the deadline synchronously before the expiry effect runs. A new
    // Timer component begins with seconds=0, which must not be mistaken for
    // an expired question before its first countdown update is committed.
    deadlineRef.current = { questionKey, at: deadline };
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    update();
    if (state.step !== "awaiting_question") return;
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [questionKey, state.question?.deadline_at_ms, state.question?.overall_remaining_seconds, state.question?.remaining_seconds, state.step]);

  useEffect(() => {
    const activeDeadline = deadlineRef.current;
    const expiryKey = `${questionKey}:${activeDeadline.at}`;
    // Any question, answered or not: the clock is the whole test's, and a learner
    // reviewing an answered question when it ends would otherwise be left stranded.
    if (state.step !== "awaiting_question" || seconds > 0 || !state.question || activeDeadline.questionKey !== questionKey || Date.now() < activeDeadline.at || expiredQuestionRef.current === expiryKey) return;
    expiredQuestionRef.current = expiryKey;
    onExpire();
  }, [onExpire, questionKey, seconds, state.question, state.step]);

  const total = useMemo(() => draft.reduce((sum, category) => sum + category.question_count, 0), [draft]);
  const limits = config?.limits;
  const dirty = !!config && JSON.stringify(draft) !== JSON.stringify(config.categories);
  const updateCount = (categoryId: string, direction: number) => {
    if (!limits) return;
    setDraft((items) => items.map((item) => item.category_id === categoryId
      ? { ...item, question_count: Math.max(limits.min_per_category, Math.min(limits.max_per_category, item.question_count + direction)) }
      : item));
  };
  const save = async () => {
    if (!state.sessionToken || !limits || total === 0 || total > limits.max_total) {
      if (total === 0) setError("Select at least one question across the categories.");
      return;
    }
    setSaving(true); setError("");
    try {
      const result = await saveMixedTestConfig(state.sessionToken, draft.map(({ category_id, question_count }) => ({ category_id, question_count })));
      setConfig(result); setDraft(result.categories);
    } catch (requestError) { setError((requestError as Error).message); }
    finally { setSaving(false); }
  };

  if (state.step === "awaiting_question" && state.question && state.tokenInterrupted) {
    return <section className="aptitude-practice-panel aptitude-live-panel" aria-label="Aptitude test paused until points are topped up">
      <div className="aptitude-live-details"><span className="aptitude-panel-eyebrow">TEST PAUSED</span><strong>Question {state.question.sequence} of {state.question.total_questions}</strong><p>Top up your points to continue this attempt.</p><ExitTestControl onExit={() => onChoose("exit test")} pending={exitPending} /></div>
      <div className="aptitude-live-actions"><Timer seconds={seconds} total={state.question.total_duration_seconds || state.question.allowed_time_seconds} /><button type="button" className="aptitude-hint-button" onClick={() => onChoose("continue test")}>Continue Test</button></div>
    </section>;
  }

  if (state.step === "awaiting_question" && state.question) {
    const status = state.question.status || "unanswered";
    const nav = state.question.navigation || Array.from({ length: state.question.total_questions }, (_, index) => ({ sequence: index + 1, status: "unanswered" as const, visited: false }));
    const unansweredCount = nav.filter((item) => item.status === "unanswered").length;
    return <div className="aptitude-live-context">
      <section className="aptitude-practice-panel aptitude-live-panel aptitude-active-panel" aria-label="Current question status">
      <div className="aptitude-live-heading"><div><span className="aptitude-panel-eyebrow">LIVE PRACTICE</span><strong>Question {state.question.sequence} of {state.question.total_questions}</strong><p>{state.question.category} · {state.question.difficulty}{state.question.topic_is_starred ? " · ★ Priority topic" : ""}</p></div><ExitTestControl onExit={() => onChoose("exit test")} pending={exitPending} /></div>
      <div className="aptitude-live-timer"><Timer seconds={seconds} total={state.question.total_duration_seconds || state.question.allowed_time_seconds} /></div>
      <div className="aptitude-live-navigation"><div className="aptitude-question-nav" aria-label="Question navigation"><span>Questions</span>{nav.map((item) => <button type="button" key={item.sequence} className={`aptitude-question-number ${item.status}${item.sequence === state.question?.sequence ? " current" : ""}`} aria-label={`Question ${item.sequence} — ${item.sequence === state.question?.sequence ? "Current" : item.status}`} onClick={() => onChoose(`__aptitude_nav:${item.sequence}`)}>{item.sequence}</button>)}</div><small className="aptitude-question-legend">Green = answered · outlined = current · unfilled = unanswered</small></div>
      <section className="aptitude-question-content" aria-label={`Question ${state.question.sequence}`}>
        <div className="aptitude-live-question"><b>{state.question.sequence}.</b><div className="aptitude-live-question-content">{renderMessageText(state.question.question)}</div></div>
        <div className={`aptitude-answer-options${status === "timed_out" ? " locked" : ""}`} aria-label="Answer options">
          {Object.entries(state.question.options).map(([value, label]) => (
            <button type="button" key={value} className={state.question?.selected_answer === value ? "selected" : undefined}
              aria-pressed={state.question?.selected_answer === value} disabled={status === "timed_out" || seconds <= 0 || exitPending}
              onClick={() => onChoose(value)}>
              <b>{value}.</b><span>{label}</span>
            </button>
          ))}
        </div>
      </section>
      {state.hintText && <div className="aptitude-hint-text"><b>Hint</b><span>{state.hintText}</span></div>}
      {status === "answered" && <div className="aptitude-hint-text aptitude-answered-note" role="status"><b>Answer saved</b><span>You can change this answer until you finish the test or time runs out.</span></div>}
      {status === "timed_out" && <div className="aptitude-hint-text aptitude-answered-note" role="status"><b>Time up</b><span>This test has ended, so answers can no longer be changed.</span></div>}
      {!state.hintText && state.hintError && status !== "timed_out" && <div className="aptitude-hint-text aptitude-hint-error" role="alert"><b>Hint</b><span>{state.hintError} Try again.</span></div>}
      <div className="aptitude-live-actions">
        {status === "unanswered" && <button type="button" className="aptitude-hint-button" onClick={() => onChoose("skip question")} disabled={seconds <= 0 || exitPending}>Skip Question</button>}
        {status !== "timed_out" && <button type="button" className="aptitude-hint-button" onClick={() => onChoose("hint")} disabled={hintPending || seconds <= 0 || state.hintsRemaining === 0 || !!state.hintText || exitPending}>{state.hintText ? "Hint shown" : hintPending ? "Generating hint…" : `✦ Get a hint (${state.hintsRemaining ?? state.question.hints_remaining} left)`}</button>}
        {status !== "timed_out" && <button type="button" className="aptitude-hint-button aptitude-finish-test" onClick={() => {
          const warning = unansweredCount
            ? `Finish this test now? ${unansweredCount} unanswered ${unansweredCount === 1 ? "question will" : "questions will"} not be scored.`
            : "Finish this test and see your results? You can no longer change your answers.";
          if (window.confirm(warning)) onChoose("finish test");
        }} disabled={seconds <= 0 || exitPending}>Finish Test</button>}
      </div>
      </section>
    </div>;
  }

  if (!state.sessionToken || state.connectError) {
    return null;
  }

  // Opened from a Company Prep lesson: that company's sections first.
  if (state.step === "awaiting_mode" && state.practice) {
    const { companyName } = state.practice;
    const sets = aptitudeSetsFor(state.practice);
    return <section className="aptitude-practice-panel" aria-label={`${companyName} aptitude practice`}>
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">{companyName.toUpperCase()} PREP</span><h2>{sets.length === 1 ? sets[0].label : `Practise the ${companyName} aptitude sections`}</h2><p>10 questions at your level ({LEVEL_DIFFICULTY[learnerLevel("aptitude_agent")]}), on the topics {companyName} tests.</p></div>
      <div className="aptitude-category-grid">{sets.map((set) => <button type="button" key={set.id} disabled={exitPending} onClick={() => onChoose(`${PRACTICE_START}:${set.id}`, set.label)}><span>{CATEGORY_ICONS[set.category]}</span><strong>{set.label}</strong><small>{set.topics.slice(0, 5).join(" · ")}{set.topics.length > 5 ? " …" : ""}</small><em>10 questions · {set.category}</em></button>)}</div>
      <div className="aptitude-panel-actions"><span>Want a Mixed Test or another category?</span><button type="button" disabled={exitPending} onClick={() => onChoose(PRACTICE_MENU, "Choose something else")}>Choose something else</button></div>
    </section>;
  }

  if (state.step === "awaiting_mode" && state.contextualLesson) {
    const lesson = state.contextualLesson;
    const category = lesson.category || "Aptitude Practice";
    return <section className="aptitude-practice-panel" aria-label="Lesson aptitude practice">
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">LESSON PRACTICE</span><h2>Choose your lesson</h2><p>10 questions grounded in this completed Learning Hub lesson.</p></div>
      <div className="aptitude-category-grid"><button type="button" disabled={exitPending} onClick={() => onChoose(START_CONTEXTUAL_LESSON, `${category} · ${lesson.title || lesson.topic || "Lesson"}`)}>
        <span>{CATEGORY_ICONS[category] || "✦"}</span><strong>{category}</strong><small>{[lesson.topic, lesson.title].filter(Boolean).join(" · ")}</small><em>10 questions · Lesson content</em>
      </button></div>
      {state.startError && <div className="aptitude-panel-actions"><span>Assessment generation failed. You can try again.</span><button type="button" onClick={() => onChoose(RETRY_START_TEST)} disabled={exitPending}>Try Again</button></div>}
      <div className="aptitude-panel-actions"><span>Want to review the lesson instead?</span><button type="button" disabled={exitPending} onClick={() => onChoose(`revise_lesson:${lesson.course}:${lesson.lesson}`, "Back to lesson")}>Back to lesson</button></div>
    </section>;
  }

  if (state.step === "awaiting_mode" && state.contextualChapter) {
    const chapter = state.contextualChapter;
    const topics = chapter.topics.length > 5 ? `${chapter.topics.slice(0, 5).join(" · ")} and more` : chapter.topics.join(" · ");
    return <section className="aptitude-practice-panel" aria-label="Full chapter aptitude practice">
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">FULL CHAPTER PRACTICE</span><h2>Choose your chapter</h2><p>10 questions drawn across all completed lessons in this chapter.</p></div>
      <div className="aptitude-category-grid"><button type="button" disabled={exitPending} onClick={() => onChoose(START_CONTEXTUAL_CHAPTER, `${chapter.category} · ${chapter.title}`)}>
        <span>{CATEGORY_ICONS[chapter.category] || "✦"}</span><strong>{chapter.category}</strong><small>{chapter.title}{topics ? ` · ${topics}` : ""}</small><em>10 questions · Full chapter</em>
      </button></div>
      {state.startError && <div className="aptitude-panel-actions"><span>Assessment generation failed. You can try again.</span><button type="button" onClick={() => onChoose(RETRY_START_TEST)} disabled={exitPending}>Try Again</button></div>}
      {chapter.returnLesson && <div className="aptitude-panel-actions"><span>Want to review the lesson instead?</span><button type="button" disabled={exitPending} onClick={() => onChoose(`revise_lesson:${chapter.course}:${chapter.returnLesson}`, "Back to lesson")}>Back to lesson</button></div>}
    </section>;
  }

  if (state.step === "awaiting_mode") {
    return <section className="aptitude-practice-panel" aria-label="Choose an aptitude assessment">
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">APTITUDE PRACTICE</span><h2>Choose how you want to practice</h2></div>
      <div className="aptitude-mode-grid">
        <button type="button" disabled={exitPending} onClick={() => onChoose("mixed")}><strong>Mixed Test</strong><span>Balanced assessment across all six aptitude categories.</span><small>At your level ({LEVEL_DIFFICULTY[learnerLevel("aptitude_agent")]}) · Timed questions</small></button>
        <button type="button" disabled={exitPending} onClick={() => onChoose("category_practice")}><strong>Category Practice</strong><span>Focused, fixed-level practice for one selected category.</span><small>Priority topics marked with ★</small></button>
      </div>
    </section>;
  }

  if (state.mode === "mixed" && state.step === "awaiting_language") {
    return <section className="aptitude-practice-panel" aria-label="Mixed Test overview and setup">
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">MIXED TEST</span><h2>Test Overview</h2><p>Build a balanced mix of aptitude topics, all set at your level, then start the test; Technical Aptitude uses your saved role.</p></div>
      <TechnicalTopicPreview />
      <div className="aptitude-overview-grid"><OverviewStat label="Categories" value="6 areas" /><OverviewStat label="Questions" value={loading ? "…" : `${total || 0} total`} /><OverviewStat label="Timer" value="60–120 sec" /><OverviewStat label="Difficulty" value={`${LEVEL_DIFFICULTY[learnerLevel("aptitude_agent")]} (your level)`} /></div>
      <div className="aptitude-config-heading"><div><h3>Categories Covered</h3><p>Set each category independently from 0 to 10 questions. Select at least one question overall.</p></div><b>{total} total</b></div>
      <div className="aptitude-config-grid">
        {draft.map((category) => <div className="aptitude-config-card" key={category.category_id}><span>{CATEGORY_ICONS[category.category_name] || "✦"}</span><div><strong>{category.category_name}</strong><small>{CATEGORY_DETAILS[category.category_name]}</small></div><div className="aptitude-stepper"><button type="button" aria-label={`Remove question from ${category.category_name}`} onClick={() => updateCount(category.category_id, -1)} disabled={saving || !limits || category.question_count <= limits.min_per_category}>−</button><b>{category.question_count}</b><button type="button" aria-label={`Add question to ${category.category_name}`} onClick={() => updateCount(category.category_id, 1)} disabled={saving || !limits || category.question_count >= limits.max_per_category}>+</button></div></div>)}
      </div>
      {error && <p className="aptitude-panel-error" role="alert">{error}</p>}
      <div className="aptitude-panel-actions"><span>{dirty ? "Save your changes before starting." : "Your saved configuration is ready."}</span><button type="button" onClick={save} disabled={!dirty || saving || !!limits && total > limits.max_total}>{saving ? "Saving…" : "Save configuration"}</button></div>
      <div className="aptitude-panel-actions"><span>{learnerGoal() ? "Technical questions will be tailored to your saved role." : "No saved role was found, so general Technical Aptitude topics will be used."}</span><button type="button" onClick={() => onChoose("start mixed test")} disabled={saving || loading || total === 0 || (!!limits && total > limits.max_total) || exitPending}>Start Mixed Test</button><button type="button" onClick={() => onChoose(RETRY_START_TEST)} disabled={saving || loading || total === 0 || (!!limits && total > limits.max_total) || exitPending}>Try Again</button></div>
    </section>;
  }

  if (state.step === "awaiting_category") {
    return <section className="aptitude-practice-panel" aria-label="Category Practice overview">
      <div className="aptitude-panel-heading"><span className="aptitude-panel-eyebrow">CATEGORY PRACTICE</span><h2>Choose a category</h2><p>10 focused questions at your Job Readiness level. ★ marks a priority topic area.</p></div>
      <div className="aptitude-category-grid">{Object.entries(CATEGORY_DETAILS).map(([category, description]) => <button type="button" key={category} disabled={exitPending} onClick={() => onChoose(category)}><span>{CATEGORY_ICONS[category]}</span><strong>{category}</strong><small>{description}</small><em>★ Priority topics included</em></button>)}</div>
      <TechnicalTopicPreview />
      {state.startError && <div className="aptitude-panel-actions"><span>Assessment generation failed. You can try again.</span><button type="button" onClick={() => onChoose(RETRY_START_TEST)} disabled={loading || saving || exitPending}>Try Again</button></div>}
    </section>;
  }

  return null;
}
