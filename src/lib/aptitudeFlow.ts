import type { ChatOption, User } from "../types";
import { beginnerToAdvanced, displayRole, learnerGoal, learnerLevel } from "./learnerContext";
import { aptitudeSetsFor, PRACTICE_MENU, PRACTICE_START, practiceWelcome, type PracticeContext } from "./companyPractice";
import { abandonAptitudeTest, createAptitudeTest, ensureAptitudeSession, getAptitudeQuestion, getMixedTestConfig, saveMixedTestConfig, getAptitudeResults, requestAptitudeHint, submitAptitudeAnswer, skipAptitudeQuestion, downloadAptitudeReport, type AptitudeQuestion } from "./aptitudeApi";

export type AptitudeStep = "awaiting_mode" | "awaiting_category" | "awaiting_level" | "awaiting_language" | "awaiting_question" | "awaiting_next_question" | "completed";
/** "Test exited" plus the score for the questions answered before exiting. */
export function exitScoreText(result: { answered_count?: number; correct_count?: number; total_questions?: number }): string {
  const answered = Number(result.answered_count ?? 0);
  const total = Number(result.total_questions ?? 0);
  const score = answered
    ? `Your score: **${Number(result.correct_count ?? 0)} / ${answered}** (${answered}${total ? ` of ${total}` : ""} questions answered; unanswered questions are not scored).`
    : "No questions were answered, so there is no score.";
  return `Test exited. ${score}\n\nYou can start a new Category or Mixed Test.`;
}

export interface AptitudeFlowState { step: AptitudeStep; mode?: "mixed" | "category_practice"; category?: string; level?: "Beginner" | "Intermediate" | "Advanced"; technicalLanguage?: TechnicalLanguage; sessionToken?: string; testId?: string; question?: AptitudeQuestion; score?: number; totalQuestions?: number; hintsRemaining?: number; hintText?: string; hintError?: string; startError?: string; connectError?: string; tokenInterrupted?: boolean;
  /** Company Prep: the lesson's topics for Category Practice (sent only when set). */
  topics?: string[];
  /** Company Prep: the box this chat was opened from, until the learner picks a start. */
  practice?: PracticeContext;
  /** Learning Hub lesson source used for contextual practice and review. */
  contextualLesson?: { course: string; lesson: string; title?: string; category?: string; topic?: string };
  /** Learning Hub chapter source used for full-chapter practice. */
  contextualChapter?: { course: string; chapter: string; title: string; category: string; topics: string[]; returnLesson?: string }; }
export interface AptitudeFlowMessage { text: string; options?: ChatOption[]; }
const categories = ["Quantitative Aptitude", "Logical Reasoning", "Verbal Ability", "Analytical Reasoning", "Computer Fundamentals", "Technical Aptitude"];
const categoryOptions = categories.map((value) => ({ label: value, value }));

type RoleFamily = "engineering" | "data" | "business";

/** Which aptitude categories a role is usually tested on, most important first,
 * and a 20-question mix weighted the same way. */
const ROLE_FAMILIES: Record<RoleFamily, { focus: string; mix: Record<string, number> }> = {
  engineering: { focus: "Technical Aptitude", mix: {
    "Technical Aptitude": 6, "Computer Fundamentals": 4, "Logical Reasoning": 4, "Quantitative Aptitude": 3, "Analytical Reasoning": 2, "Verbal Ability": 1 } },
  data: { focus: "Quantitative Aptitude", mix: {
    "Quantitative Aptitude": 6, "Analytical Reasoning": 5, "Logical Reasoning": 4, "Technical Aptitude": 3, "Computer Fundamentals": 1, "Verbal Ability": 1 } },
  business: { focus: "Verbal Ability", mix: {
    "Verbal Ability": 6, "Logical Reasoning": 4, "Quantitative Aptitude": 4, "Analytical Reasoning": 4, "Computer Fundamentals": 1, "Technical Aptitude": 1 } },
};

export function roleFamily(role: string): RoleFamily {
  const text = role.toLowerCase();
  if (/data|analyst|analytics|scien|\bbi\b|statistic/.test(text)) return "data";
  if (/market|sales|\bhr\b|human resource|business|manager|management|account|finance|operations|executive/.test(text)) return "business";
  return "engineering";
}

const LEVEL_NAMES = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

export type TechnicalLanguage = "C" | "Java" | "Python" | "SQL";
const ALL_LANGUAGES: TechnicalLanguage[] = ["Python", "Java", "C", "SQL"];
// Skill or role words that mean each Technical Aptitude language.
const LANGUAGE_WORDS: Record<TechnicalLanguage, RegExp> = {
  Python: /\bpython|django|flask|fastapi|pandas|numpy|langchain|langgraph|pytorch|tensorflow|scikit/i,
  Java: /\bjava\b|spring|hibernate|\bj2ee\b|kotlin/i,
  C: /^c$|\bc programming\b|\bembedded\b|\bc\/c\+\+|^c\+\+$/i,
  SQL: /\bsql\b|mysql|postgres|oracle|database|\bdbms\b|sql server|sqlite|power bi|tableau/i,
};

/**
 * The Technical Aptitude languages for this learner: only the ones their
 * skills or target role use, in the order they listed them. A data role with
 * none listed gets SQL; anyone else with none gets Python. Before onboarding,
 * every language.
 */
export function aptitudeLanguages(): TechnicalLanguage[] {
  const goal = learnerGoal();
  if (!goal) return ALL_LANGUAGES;
  const found: TechnicalLanguage[] = [];
  for (const text of [...goal.skills, goal.targetRole]) {
    for (const language of ALL_LANGUAGES) {
      if (!found.includes(language) && LANGUAGE_WORDS[language].test(text.trim())) found.push(language);
    }
  }
  if (found.length) return found;
  return [roleFamily(goal.targetRole) === "data" ? "SQL" : "Python"];
}

/** One-tap starts built from the learner's role, skills and level. */
function roleStartOptions(): ChatOption[] {
  const goal = learnerGoal();
  if (!goal) return [];
  const role = displayRole(goal.targetRole);
  const family = ROLE_FAMILIES[roleFamily(goal.targetRole)];
  const top = Object.entries(family.mix).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
  const level = LEVEL_NAMES[beginnerToAdvanced("aptitude_agent")];
  return [
    { label: `Mixed test for ${role}`, value: "role_mix", description: `20 questions weighted toward ${top.join(", ")}` },
    { label: `${family.focus} at your level`, value: "role_category", description: `${level} - what ${role} roles test most` },
  ];
}

const MODE_OPTIONS: ChatOption[] = [{ label: "Mixed Test", value: "mixed" }, { label: "Category Practice", value: "category_practice" }];

/** The learner's Aptitude level (from Job Readiness): practice uses it, no choice is shown. */
function learnerPracticeLevel(): "Beginner" | "Intermediate" | "Advanced" {
  return LEVEL_NAMES[beginnerToAdvanced("aptitude_agent")];
}

const optionMap = (options: Record<string, string>): ChatOption[] => Object.entries(options).map(([value, label]) => ({ value, label: `${value}. ${label}` }));
// The gateway answers 402 "Not enough points" (formerly "Insufficient token balance").
const isTokenInterruption = (error: unknown) => /not enough points|insufficient token balance|token balance/i.test((error as Error)?.message || "");
const resumeOptions = [{ label: "Continue Test", value: "continue test" }];
/** A failed generation is surfaced once and offered as an explicit retry. We do
 * not automatically issue a second paid generation request; the learner can
 * retry with the same configuration via RETRY_START_TEST. */
export const RETRY_START_TEST = "retry_start_test";
export const RETRY_CONNECT_APTITUDE = "retry_connect_aptitude";
export const createInitialAptitudeState = (): AptitudeFlowState => ({ step: "awaiting_mode" });
export const initialAptitudeMessage = (user: User): AptitudeFlowMessage => ({ text: learnerGoal()
  ? `Hi ${user.name.split(" ")[0]}! Aptitude rounds are a common first filter for ${displayRole(learnerGoal()!.targetRole)} roles. Start with a test built for your role, or choose your own.`
  : `Hi ${user.name.split(" ")[0]}! What would you like to practice?`, options: [...roleStartOptions(), ...MODE_OPTIONS] });

const isTimeExpired = (error: unknown) => /assessment time has expired/i.test((error as Error)?.message || "");
const isTestEnded = (error: unknown) => /assessment is not active/i.test((error as Error)?.message || "");
const isTimeRemaining = (error: unknown) => /time remains on this assessment/i.test((error as Error)?.message || "");
const downloadReportOption = { label: "Download PDF report", value: "download report" };
export const START_CONTEXTUAL_LESSON = "start_contextual_lesson";
export const START_CONTEXTUAL_CHAPTER = "start_contextual_chapter";
function contextualLessonReadyMessage(lesson: NonNullable<AptitudeFlowState["contextualLesson"]>): AptitudeFlowMessage {
  const category = lesson.category || "Aptitude Practice";
  return {
    text: `Your ${lesson.topic || lesson.title || "lesson"} practice is ready. Select the ${category} card above to start 10 questions from this lesson.`,
  };
}
function contextualChapterReadyMessage(chapter: NonNullable<AptitudeFlowState["contextualChapter"]>): AptitudeFlowMessage {
  return {
    text: `Every lesson in **${chapter.title}** is complete. Select the ${chapter.category} card above to start 10 questions across the full chapter.`,
  };
}

/** A test only ends early when its whole clock runs out: say that plainly. */
function timeUpMessage(results: Record<string, any>, state: AptitudeFlowState): AptitudeFlowMessage {
  const total = results.total_questions ?? results.total ?? state.totalQuestions;
  const answered = Math.max(0, Number(results.answered_count ?? 0) - Number(results.timed_out ?? 0));
  return { text: `Time is up for this test, so it has ended. You answered ${answered} of ${total} questions; the rest count as not answered.\n\nYour score is ${results.score ?? "-"}/${total}.${lessonReviewText(results, state)}`, options: [downloadReportOption, ...lessonReviewOptions(state)] };
}

function submittedTestMessage(results: Record<string, any>, state: AptitudeFlowState): AptitudeFlowMessage {
  const total = Number(results.total_questions ?? results.total ?? state.totalQuestions ?? 0);
  const answered = Math.max(0, Number(results.answered_count ?? 0) - Number(results.timed_out ?? 0));
  const unanswered = Math.max(0, total - answered);
  const note = unanswered ? ` ${unanswered} unanswered ${unanswered === 1 ? "question was" : "questions were"} not scored.` : "";
  return { text: `Test submitted. Your score is ${results.score ?? "-"}/${total}.${note}${lessonReviewText(results, state)}`, options: [downloadReportOption, ...lessonReviewOptions(state)] };
}

function lessonReviewText(results: Record<string, any>, state: AptitudeFlowState): string {
  if (!state.contextualLesson && !state.contextualChapter) return "";
  const rows = Array.isArray(results.questions) ? results.questions : [];
  const total = rows.length;
  const correct = rows.filter((row: any) => row.is_correct).length;
  const topic = rows[0]?.topic || state.question?.topic || "this topic";
  return `\n\n${total && correct / total < 0.7 ? `Review focus: ${topic} (${correct}/${total} correct).` : `You practised ${topic} (${correct}/${total} correct).`}`;
}

function lessonReviewOptions(state: AptitudeFlowState) {
  const course = state.contextualLesson?.course || state.contextualChapter?.course;
  const lesson = state.contextualLesson?.lesson || state.contextualChapter?.returnLesson;
  return course && lesson ? [{ label: "Back to lesson", value: `revise_lesson:${course}:${lesson}` }] : [];
}

function exitResetState(state: AptitudeFlowState): AptitudeFlowState {
  return {
    step: "awaiting_mode",
    sessionToken: state.sessionToken,
    ...(state.contextualLesson ? { contextualLesson: state.contextualLesson } : {}),
    ...(state.contextualChapter ? { contextualChapter: state.contextualChapter } : {}),
  };
}

function exitResetOptions(state: AptitudeFlowState): ChatOption[] {
  return [...MODE_OPTIONS, ...lessonReviewOptions(state)];
}

async function finishExpiredTest(state: AptitudeFlowState) {
  await submitAptitudeAnswer(state.sessionToken!, state.testId!, "", true);
  const results = await getAptitudeResults(state.sessionToken!, state.testId!);
  return { state: { ...state, step: "completed" as const, question: undefined, score: Number(results.score ?? 0) }, messages: [timeUpMessage(results, state)] };
}

function questionMessage(question: AptitudeQuestion): AptitudeFlowMessage {
  const priority = question.topic_is_starred ? " ★ Priority topic" : "";
  const answered = question.status === "answered";
  const timedOut = question.status === "timed_out";
  const state = answered ? "Answer saved" : timedOut ? "Timed out" : "Unanswered";
  const instruction = answered
    ? ". You can change this answer until you finish the test or time runs out."
    : timedOut ? ". The test has ended." : ". Answer before the live timer reaches zero.";
  return { text: `${question.category} · ${question.topic}${priority} · ${question.difficulty}\n\n${question.sequence}. ${question.question}\n\n${state}${instruction}`, options: timedOut ? [] : optionMap(question.options) };
}
async function startTest(state: AptitudeFlowState, user?: User) {
  // Refresh the agent session immediately before starting. This also
  // upgrades chats that still contain a token issued before the verified
  // SkillDARA identity bridge was introduced.
  if (user) {
    const { sessionToken } = await ensureAptitudeSession(user);
    state = { ...state, sessionToken };
    localStorage.setItem(`digidara_aptitude_token_${user.email.toLowerCase()}`, sessionToken);
  }
  // learner_level: every question is set at the learner's level (Professional above Hard).
  const goal = learnerGoal();
  const payload: Record<string, unknown> = {
    mode: state.mode,
    learner_level: learnerLevel("aptitude_agent"),
    ...(goal ? { target_role: goal.targetRole, target_skills: goal.skills } : {}),
  };
  if (state.contextualLesson) payload.contextual_lesson = state.contextualLesson;
  if (state.contextualChapter) payload.contextual_chapter = state.contextualChapter;
  if (state.mode === "category_practice") Object.assign(payload, { category: state.category, level: state.level, ...(state.topics?.length ? { topics: state.topics } : {}) });
  const created = await createAptitudeTest(state.sessionToken!, payload);
  const question = await getAptitudeQuestion(state.sessionToken!, created.test_id);
  return { state: { ...state, step: "awaiting_question" as const, testId: created.test_id, question, totalQuestions: question.total_questions, hintsRemaining: question.hints_remaining, startError: undefined }, messages: [questionMessage(question)] };
}

async function startTestWithRetry(state: AptitudeFlowState, user?: User) {
  try {
    return await startTest(state, user);
  } catch (error) {
    if (isTokenInterruption(error)) throw error;
    return {
      state: { ...state, startError: (error as Error).message },
      messages: [{
        text: `I could not prepare your test: ${(error as Error).message}`,
        options: [{ label: "Try again", value: RETRY_START_TEST }],
      }],
    };
  }
}

/** Company Prep: start the set the learner picked, or show the usual menu. */
async function handleCompanyPractice(state: AptitudeFlowState, practice: PracticeContext, value: string, user?: User) {
  const setId = value.slice(PRACTICE_START.length + 1);
  const set = aptitudeSetsFor(practice).find((item) => item.id === setId);
  if (!set) return { state: { ...state, practice }, messages: [practiceWelcome(practice)] };
  return await startTestWithRetry({ ...state, mode: "category_practice", category: set.category, level: learnerPracticeLevel(), topics: set.topics }, user);
}

/** `practice` is set only when a Company Prep lesson opens the chat; without it this is the usual opening. */
export async function openAptitudeChat(user: User, context?: PracticeContext | { course: string; lesson: string; title?: string; category?: string; topic?: string } | { course: string; chapter: string; title: string; category: string; topics: string[]; returnLesson?: string }) {
  const practice = context && "source" in context ? context : undefined;
  const contextualChapter = context && "chapter" in context ? context : undefined;
  const contextualLesson = context && !("source" in context) && "lesson" in context ? context : undefined;
  const state: AptitudeFlowState = {
    ...createInitialAptitudeState(),
    ...(practice ? { practice } : {}),
    ...(contextualChapter ? { contextualChapter } : {}),
    ...(contextualLesson ? { contextualLesson } : {}),
  };
  try {
    const { sessionToken } = await ensureAptitudeSession(user);
    localStorage.setItem(`digidara_aptitude_token_${user.email.toLowerCase()}`, sessionToken);
    if (practice) return { state: { ...state, sessionToken }, messages: [practiceWelcome(practice, user.name.split(" ")[0])] };
    if (contextualChapter) {
      return { state: { ...state, sessionToken }, messages: [contextualChapterReadyMessage(contextualChapter)] };
    }
    if (contextualLesson) {
      return { state: { ...state, sessionToken }, messages: [contextualLessonReadyMessage(contextualLesson)] };
    }
    return { state: { ...state, sessionToken }, messages: [initialAptitudeMessage(user)] };
  }
  catch (error) {
    return {
      state: { ...state, connectError: (error as Error).message },
      messages: [{ text: `I could not connect to Aptitude: ${(error as Error).message}`, options: [{ label: "Try again", value: RETRY_CONNECT_APTITUDE }] }],
    };
  }
}

export async function handleAptitudeText(state: AptitudeFlowState, text: string, user?: User): Promise<{ state: AptitudeFlowState; messages: AptitudeFlowMessage[] }> {
  const value = text.trim();
  if (value === RETRY_CONNECT_APTITUDE) {
    if (state.sessionToken && !state.connectError) return { state, messages: [] };
    if (!user) return { state, messages: [{ text: "Please sign in to connect to Aptitude." }] };
    return await openAptitudeChat(user, state.practice ?? state.contextualChapter ?? state.contextualLesson);
  }
  // Company Prep start: handled once, then the chat is an ordinary Aptitude chat.
  if (state.practice) {
    const practice = state.practice;
    state = { ...state, practice: undefined };
    if (value.startsWith(`${PRACTICE_START}:`)) return await handleCompanyPractice(state, practice, value, user);
    if (value === PRACTICE_MENU) return { state, messages: [user ? initialAptitudeMessage(user) : { text: "What would you like to practice?", options: MODE_OPTIONS }] };
  }
  if ((state.contextualLesson || state.contextualChapter) && state.step === "awaiting_mode") {
    if (state.contextualChapter && value === START_CONTEXTUAL_CHAPTER) {
      return await startTestWithRetry({ ...state, mode: "category_practice" }, user);
    }
    if (state.contextualLesson && value === START_CONTEXTUAL_LESSON) {
      return await startTestWithRetry({ ...state, mode: "category_practice" }, user);
    }
    if (value !== RETRY_START_TEST) {
      if (/^(?:mixed|category_practice|category practice)$/i.test(value)) {
        state = { ...state, contextualLesson: undefined, contextualChapter: undefined };
      } else {
        return { state, messages: [state.contextualChapter
          ? contextualChapterReadyMessage(state.contextualChapter)
          : contextualLessonReadyMessage(state.contextualLesson!)] };
      }
    }
  }
  try {
    // Reuses the already-chosen mode/category/level/language on `state` -- the student
    // never has to reconfigure the test just because generation failed once.
    if (value === RETRY_START_TEST) {
      if (state.testId && (state.step === "awaiting_question" || state.step === "awaiting_next_question")) {
        return { state, messages: state.question ? [questionMessage(state.question)] : [] };
      }
      return await startTestWithRetry(state, user);
    }
    const restartRequested = /^(?:(?:start|begin|take)\s+(?:a\s+)?(?:new|another)\s+(?:test|practice)|restart(?:\s+(?:test|practice))?|new\s+(?:test|practice))$/i.test(value);
    if (restartRequested) {
      if (state.testId && state.sessionToken && state.step !== "completed") {
        await abandonAptitudeTest(state.sessionToken, state.testId);
      }
      const resetState: AptitudeFlowState = { step: "awaiting_mode", sessionToken: state.sessionToken };
      return {
        state: resetState,
        messages: [{ text: "Your previous attempt has ended. What would you like to practice next?", options: [{ label: "Mixed Test", value: "mixed" }, { label: "Category Practice", value: "category_practice" }] }],
      };
    }
    if (/^exit test$/i.test(value) && state.testId && state.sessionToken && (state.step === "awaiting_question" || state.step === "awaiting_next_question")) {
      let result: Awaited<ReturnType<typeof abandonAptitudeTest>>;
      try {
        result = await abandonAptitudeTest(state.sessionToken, state.testId);
      } catch (error) {
        // A paused attempt can be finalized by the server's stale-attempt
        // cleanup while the learner is deciding whether to continue. The
        // learner still needs the Exit action to dismiss the stale panel.
        if (/test_not_active|test_timed_out|cannot be exited|assessment time has expired/i.test((error as Error).message || "")) {
          return {
            state: exitResetState(state),
            messages: [{ text: "This test has already ended. You can start a new Category or Mixed Test.", options: exitResetOptions(state) }],
          };
        }
        throw error;
      }
      if (result.status !== "abandoned") throw new Error("The test could not be exited. Please try again.");
      return {
        state: exitResetState(state),
        messages: [{ text: exitScoreText(result), options: exitResetOptions(state) }],
      };
    }
    if (/^finish test$/i.test(value) && state.testId && state.sessionToken && state.step === "awaiting_question") {
      const result = await submitAptitudeAnswer(state.sessionToken, state.testId, "", false, true);
      const results = await getAptitudeResults(state.sessionToken, state.testId);
      return {
        state: { ...state, step: "completed" as const, question: undefined, score: Number(results.score ?? 0) },
        messages: [result.timed_out ? timeUpMessage(results, state) : submittedTestMessage(results, state)],
      };
    }
    if (state.step === "completed" && /download|report|pdf/i.test(value)) {
      const report = await downloadAptitudeReport(state.sessionToken!, state.testId!);
      const binary = Uint8Array.from(atob(report.data), (character) => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([binary], { type: "application/pdf" }));
      const link = document.createElement("a"); link.href = url; link.download = report.filename || "aptitude-report.pdf"; link.click(); URL.revokeObjectURL(url);
      const backOptions = lessonReviewOptions(state);
      return { state, messages: [{ text: "Your Aptitude test report has been downloaded.", ...(backOptions.length ? { options: backOptions } : {}) }] };
    }
    if (state.tokenInterrupted) {
      if (!/continue|resume/i.test(value)) return { state, messages: [{ text: "Top up your points, then choose Continue Test to restore the current question and timer.", options: resumeOptions }] };
      const question = await getAptitudeQuestion(state.sessionToken!, state.testId!);
      return { state: { ...state, step: "awaiting_question" as const, question, tokenInterrupted: false, hintsRemaining: question.hints_remaining, hintText: undefined, hintError: undefined }, messages: [questionMessage(question)] };
    }
    if (state.step === "awaiting_mode" && (value === "role_mix" || value === "role_category")) {
      const goal = learnerGoal();
      if (goal) {
        const family = ROLE_FAMILIES[roleFamily(goal.targetRole)];
        if (value === "role_category") {
          const level = LEVEL_NAMES[beginnerToAdvanced("aptitude_agent")];
          return await startTestWithRetry({ ...state, mode: "category_practice", category: family.focus, level }, user);
        }
        // The role's mix becomes the learner's Mixed Test setup, then the test starts.
        const config = await getMixedTestConfig(state.sessionToken!);
        await saveMixedTestConfig(state.sessionToken!, config.categories.map((c) => ({
          category_id: c.category_id, question_count: family.mix[c.category_name] ?? 0,
        })));
        return await startTestWithRetry({ ...state, mode: "mixed" }, user);
      }
    }
    if (state.step === "awaiting_mode") {
      const mode = value.toLowerCase().includes("category") ? "category_practice" : value.toLowerCase().includes("mixed") ? "mixed" : undefined;
      if (!mode) return { state, messages: [{ text: "Choose Mixed Test or Category Practice.", options: [{ label: "Mixed Test", value: "mixed" }, { label: "Category Practice", value: "category_practice" }] }] };
      return mode === "category_practice" ? { state: { ...state, mode, step: "awaiting_category" as const }, messages: [{ text: "Choose a category:", options: categoryOptions }] } : { state: { ...state, mode, step: "awaiting_language" as const }, messages: [{ text: "Configure the question counts below, then choose Start Mixed Test. Technical questions will use your saved role automatically." }] };
    }
    if (state.step === "awaiting_category" || state.step === "awaiting_level") {
      // No level choice: Category Practice runs at the learner's Job Readiness level.
      const category = state.step === "awaiting_level" && state.category ? state.category : categories.find((item) => item.toLowerCase() === value.toLowerCase());
      if (!category) return { state, messages: [{ text: "Choose a category from the list.", options: categoryOptions }] };
      const level = learnerPracticeLevel();
      if (category !== "Technical Aptitude") return await startTestWithRetry({ ...state, category, level }, user);
      return await startTestWithRetry({ ...state, category, level }, user);
    }
    if (state.step === "awaiting_language") {
      if (/^start(?: mixed)? test$/i.test(value) || /^continue$/i.test(value)) return await startTestWithRetry(state, user);
      return { state, messages: [{ text: "Configure the question counts below, then choose Start Mixed Test." }] };
    }
    if (state.step === "awaiting_next_question") {
      if (!/retry|question|continue/i.test(value)) {
        return { state, messages: [{ text: "Your previous answer was saved. Retry loading the next question to continue.", options: [{ label: "Retry question", value: "retry question" }] }] };
      }
      const nextQuestion = await getAptitudeQuestion(state.sessionToken!, state.testId!);
      return { state: { ...state, step: "awaiting_question" as const, question: nextQuestion, hintsRemaining: nextQuestion.hints_remaining, hintText: undefined, hintError: undefined }, messages: [questionMessage(nextQuestion)] };
    }
    if (state.step === "awaiting_question") {
      const navMatch = value.match(/^__aptitude_nav:(\d+)$/);
      if (navMatch) {
        const question = await getAptitudeQuestion(state.sessionToken!, state.testId!, Number(navMatch[1]));
        return { state: { ...state, question, hintsRemaining: question.hints_remaining, hintText: question.hint || undefined, hintError: undefined }, messages: [questionMessage(question)] };
      }
      if (/^skip(?: question)?$/i.test(value)) {
        const question = await skipAptitudeQuestion(state.sessionToken!, state.testId!);
        return { state: { ...state, question, hintsRemaining: question.hints_remaining, hintText: question.hint || undefined, hintError: undefined }, messages: [{ text: `Question ${state.question?.sequence} skipped. You can return to it from the question navigator.` }, questionMessage(question)] };
      }
      if (state.question?.status === "timed_out" && value !== "__aptitude_timeout__") return { state, messages: [{ text: "Time has expired. This answer can no longer be changed." }] };
      if (value.toLowerCase() === "hint") {
        try {
          const result = await requestAptitudeHint(state.sessionToken!, state.testId!);
          return { state: { ...state, hintsRemaining: result.hints_remaining, hintText: result.hint, hintError: undefined }, messages: [{ text: `Hint (${result.hints_remaining} remaining): ${result.hint}`, options: optionMap(state.question!.options) }] };
        } catch (error) {
          if (isTokenInterruption(error)) return { state: { ...state, tokenInterrupted: true }, messages: [{ text: "You don't have enough points. Top up your points, then continue this test to restore the current question and timer.", options: resumeOptions }] };
          // The chat hides the latest message during a live question, so the
          // panel shows this error too; otherwise the hint seems to do nothing.
          const reason = (error as Error).message;
          return { state: { ...state, hintError: `Hint unavailable: ${reason}` }, messages: [{ text: `I could not generate a safe hint right now: ${reason}`, options: optionMap(state.question!.options) }] };
        }
      }
      // Accept only a real answer token. Previously any sentence containing
      // A-D (for example "start a new test") was misread as an answer.
      const timedOut = value === "__aptitude_timeout__";
      const selected = timedOut ? "" : value.match(/^(?:option\s*)?([ABCD])(?:[.)])?$/i)?.[1]?.toUpperCase() || "";
      if (!selected && !timedOut) return { state, messages: [{ text: "Select an answer option, or use the optional hint button above the question.", options: optionMap(state.question!.options) }] };
      const wasAnswered = state.question?.status === "answered";
      let result: Awaited<ReturnType<typeof submitAptitudeAnswer>>;
      try {
        result = await submitAptitudeAnswer(state.sessionToken!, state.testId!, selected, timedOut);
      } catch (error) {
        if (!timedOut || !isTimeRemaining(error)) throw error;
        // This device's timer finished early. The test goes on, on the server's time.
        const question = await getAptitudeQuestion(state.sessionToken!, state.testId!);
        return { state: { ...state, question, hintsRemaining: question.hints_remaining, hintText: question.hint || undefined, hintError: undefined }, messages: [questionMessage(question)] };
      }
      if (result.complete) { const results = await getAptitudeResults(state.sessionToken!, state.testId!); return { state: { ...state, step: "completed" as const, question: undefined, score: Number(results.score ?? 0) }, messages: [result.timed_out ? timeUpMessage(results, state) : submittedTestMessage(results, state)] }; }
      const feedback = wasAnswered ? "Your updated answer is saved." : "Your answer is saved.";
      try {
        const nextQuestion = await getAptitudeQuestion(state.sessionToken!, state.testId!, result.next_sequence ?? state.question!.sequence);
        const allAnswered = result.next_sequence === null;
        return { state: { ...state, question: nextQuestion, hintsRemaining: nextQuestion.hints_remaining, hintText: undefined, hintError: undefined }, messages: [{ text: allAnswered ? `${feedback} All questions have an answer. Review them from the navigator or finish the test.` : feedback }, questionMessage(nextQuestion)] };
      } catch (error) {
        // That answer used the last of the time: nothing is left to load.
        if (isTimeExpired(error)) return await finishExpiredTest(state);
        // The answer is already committed. Clear the old question so its
        // answer buttons cannot be submitted again while Question N+1 is
        // being recovered.
        return {
          state: { ...state, step: "awaiting_next_question" as const, question: undefined },
          messages: [
            { text: feedback },
            { text: `Your answer was saved, but the next stored question could not be loaded: ${(error as Error).message}`, options: [{ label: "Retry question", value: "retry question" }] },
          ],
        };
      }
    }
    return { state, messages: [{ text: "This test is complete. Start a new Aptitude chat for another attempt." }] };
  } catch (error) {
    if (isTokenInterruption(error) && state.testId && state.question) {
      return { state: { ...state, tokenInterrupted: true }, messages: [{ text: "You don't have enough points. Top up your points, then continue this test to restore the current question and timer.", options: resumeOptions }] };
    }
    // Neither of these clears on retry, so don't leave the learner clicking on a dead test.
    if (state.testId && isTimeExpired(error)) {
      try { return await finishExpiredTest(state); } catch { /* reported below */ }
    }
    if (state.testId && isTestEnded(error)) {
      return {
        state: exitResetState(state),
        messages: [{ text: "This test has already ended, for example because a new test was started. You can start a new Category or Mixed Test.", options: exitResetOptions(state) }],
      };
    }
    return { state, messages: [{ text: `Aptitude request failed: ${(error as Error).message}` }] };
  }
}
