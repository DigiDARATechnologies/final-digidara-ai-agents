import type { ChatOption, User } from "../types";
import { easyMediumHard, goalLine, goalMatchScore, learnerGoal, learnerLevel, refreshLearnerLevels } from "./learnerContext";
import type { LevelId } from "./learnerApi";
import { codeforgeProctored } from "./proctoring";
import { codingPresetFor, PRACTICE_MENU, PRACTICE_START, practiceWelcome, type CodingPreset, type PracticeContext } from "./companyPractice";
import {
  tutorChat,
  ensureSession,
  listCourses,
  listLevelProblems,
  listTechnologies,
  getProblem,
  runProblem,
  submitProblem,
  submitMcqAnswer,
  finishAssessment,
  getAssessmentProblem,
  ASSESSMENT_KIND_LABELS,
  type Assessment,
  type AssessmentItem,
  type Course,
  type EvaluationResult,
  type ProblemSummary,
  type Technology,
  type TutorChatResult,
  type TutorGuidance,
  type Topic,
} from "./codeforgeApi";

/** Sent when the proctoring screen ends a test after too many warnings. */
export const CODEFORGE_PROCTOR_END_ACTION = "__proctoring_ended__";
/** Sent when a Beginner/Medium learner leaves the tab once more than their level allows. */
export const CODEFORGE_TAB_LIMIT_ACTION = "__tab_switch_limit__";

/** Tab-switch warnings Beginner and Medium practice allow: one more closes the problem. */
const TAB_WARNINGS_ALLOWED: Record<string, number> = { beginner: 5, medium: 3 };

export type CodeForgeStep =
  | "awaiting_course"
  | "awaiting_technology"
  | "awaiting_topic"
  | "awaiting_problem"
  | "awaiting_code"
  | "awaiting_mcq_answer";

export interface CodeForgeFlowMessage {
  text: string;
  options?: ChatOption[];
}

/** A flow turn; `openProblemSet` asks the app to show the problem list. */
export interface CodeForgeResult {
  state: CodeForgeFlowState;
  messages: CodeForgeFlowMessage[];
  openProblemSet?: { courseSlug?: string; technologySlug?: string };
}

export interface CodeForgeFlowState {
  step: CodeForgeStep;
  sessionToken?: string;
  studentName?: string;
  courses: Course[];
  technologies: Technology[];
  topics: Topic[];
  problems: ProblemSummary[];
  courseSlug?: string;
  courseName?: string;
  /** The learner's target role when courseSlug was chosen: after a role change
   * the problem list follows the new role instead (problemListCourse). */
  courseRole?: string;
  technologySlug?: string;
  technologyName?: string;
  topicSlug?: string;
  topicName?: string;
  problemSlug?: string;
  problemId?: number;
  problemName?: string;
  starterCode?: string;
  mcqOptions?: Record<string, string>;
  lastResult?: EvaluationResult;
  lastGuidance?: TutorGuidance;
  /** A running Professional assessment: its id, end time and three problems. */
  assessment?: { id: number; deadline: string | null; technology: string; items: AssessmentItem[]; position: number };
  /** The camera-proctored session watching this chat (Hard/Professional
   * practice, every assessment), sent with each run so the agent knows. */
  proctorSessionId?: string;
  /** Which practice sitting this is: 3 warnings end a sitting, and the next
   * one is a new test (a new proctored session) with a different problem. */
  proctorSitting?: number;
  /** An assessment opens its first problem only once the camera is on. */
  awaitingCamera?: boolean;
  /** The open practice problem's difficulty (Easy/Medium/Hard): practice
   * follows its level when that is below the learner's (practiceLevel). */
  problemDifficulty?: string;
  /** Failed runs on the open problem: Beginner and Medium are offered a hint. */
  failedRuns?: number;
  /** Company Prep: the box this chat was opened from, until the learner starts or leaves it. */
  practice?: PracticeContext;
  /** Times a Beginner/Medium learner left the tab on the open problem. */
  tabWarnings?: { problemId: number; count: number };
}

const DIFFICULTY_LEVEL: Record<string, LevelId> = { easy: "beginner", medium: "medium", hard: "hard" };
const PRACTICE_RANK: Partial<Record<LevelId, number>> = { beginner: 0, medium: 1, hard: 2 };
/** The hardest practice each level does as its own (Professional is assessments, so Hard). */
const OWN_PRACTICE_RANK: Record<LevelId, number> = { beginner: 0, medium: 1, hard: 2, professional: 2 };

/** The level whose rules apply to the open practice problem. A learner going
 * back to problems below their own practice practises them at that problem's
 * level: a Hard or Professional learner on Easy problems gets Beginner rules
 * (every hint, copy/paste off and tab warnings, no camera), on Medium problems
 * Medium rules. Their own practice is unchanged (Professional on Hard stays
 * Professional). The server applies the same rule (tutor_policy.practice_level). */
export function practiceLevel(state?: Pick<CodeForgeFlowState, "problemDifficulty">): LevelId {
  const own = learnerLevel("codeforge_agent");
  const problem = DIFFICULTY_LEVEL[String(state?.problemDifficulty ?? "").toLowerCase()];
  if (!problem || OWN_PRACTICE_RANK[own] === undefined) return own;
  return (PRACTICE_RANK[problem] ?? 0) < OWN_PRACTICE_RANK[own] ? problem : own;
}

/** The ref a proctored session for this chat is kept under, or null when
 * nothing is proctored now: every assessment, and Hard/Professional practice
 * once a problem has been opened in the chat. */
export function codeforgeProctorRef(chatId: string, state: CodeForgeFlowState | undefined): string | null {
  if (!state) return null;
  if (state.assessment) return `assessment:${state.assessment.id}`;
  if (!state.problemId || !codeforgeProctored(practiceLevel(state))) return null;
  return `practice:${chatId}:${state.proctorSitting ?? 1}`;
}

/** A turn's new state, keeping a camera session id that arrived from the
 * proctoring screen while the turn ran (`before` is what the turn started
 * from, `latest` what the chat holds now). A turn that moved to another test
 * (new sitting, assessment started or ended) or set the id itself wins. */
export function keepLiveProctoring(latest: CodeForgeFlowState | undefined, before: CodeForgeFlowState, next: CodeForgeFlowState): CodeForgeFlowState {
  if (!latest || next.proctorSessionId !== before.proctorSessionId) return next;
  const sameTest = (next.assessment?.id ?? null) === (latest.assessment?.id ?? null)
    && (next.proctorSitting ?? 1) === (latest.proctorSitting ?? 1);
  return sameTest ? { ...next, proctorSessionId: latest.proctorSessionId } : next;
}

/** Beginner/Medium practice with a problem open: copy/paste off, leaving the tab warned (no camera). */
export function codeforgeGuardActive(state: CodeForgeFlowState | undefined): boolean {
  return Boolean(state?.problemId && !state.assessment && (state.step === "awaiting_code" || state.step === "awaiting_mcq_answer")
    && !codeforgeProctored(practiceLevel(state)));
}

/** Tab-switch warnings the practice level allows on an open problem, or null when the camera watches instead. */
export function codeforgeTabWarningsAllowed(state?: Pick<CodeForgeFlowState, "problemDifficulty">): number | null {
  const level = practiceLevel(state);
  if (codeforgeProctored(level)) return null;
  return TAB_WARNINGS_ALLOWED[level] ?? TAB_WARNINGS_ALLOWED.medium;
}

/** The learner left the tab again: the count on the open problem, and whether it is now past the limit. */
export function countTabSwitch(state: CodeForgeFlowState): { state: CodeForgeFlowState; count: number; allowed: number; overLimit: boolean } {
  const allowed = codeforgeTabWarningsAllowed(state) ?? TAB_WARNINGS_ALLOWED.medium;
  const problemId = state.problemId ?? 0;
  const count = (state.tabWarnings?.problemId === problemId ? state.tabWarnings.count : 0) + 1;
  return { state: { ...state, tabWarnings: { problemId, count } }, count, allowed, overLimit: count > allowed };
}

/** The toast for a tab switch that is still within the limit. */
export function tabWarningText(count: number, allowed: number): string {
  const last = count === allowed ? " Leave once more and this problem closes." : "";
  return `Warning ${count} of ${allowed}: stay on this tab while you solve the problem.${last}`;
}

/** Too many tab switches: the problem closes and the learner is back at the list. */
function tabLimitReached(state: CodeForgeFlowState): CodeForgeResult {
  if (!state.problemId || state.assessment || (state.step !== "awaiting_code" && state.step !== "awaiting_mcq_answer")) {
    return { state, messages: [] };
  }
  const allowed = codeforgeTabWarningsAllowed(state) ?? TAB_WARNINGS_ALLOWED.medium;
  const closed: CodeForgeFlowState = {
    ...state, step: "awaiting_problem", tabWarnings: undefined, lastResult: undefined, lastGuidance: undefined, failedRuns: 0,
  };
  const again = state.problemSlug ? [{ label: `Start ${state.problemName ?? "this problem"} again`, value: state.problemSlug }] : [];
  return {
    state: closed,
    messages: [{
      text: `🚫 You left the tab ${allowed + 1} times, so ${state.problemName ? `**${state.problemName}**` : "this problem"} was closed. You can start it again from the beginning: stay on this tab until you finish.`,
      options: [...again, ...afterProblemOptions(closed).filter((option) => option.value !== state.problemSlug)],
    }],
  };
}

function matchSlugOrName<T extends { slug: string; name: string }>(list: T[], value: string): T | undefined {
  const needle = value.trim().toLowerCase();
  return list.find((item) => item.slug === needle || item.name.toLowerCase() === needle);
}

/** Courses ordered by how well they fit the learner's goal; the best fit first. */
function rankCourses(courses: Course[]): { ordered: Course[]; recommended: Course | null } {
  const goal = learnerGoal();
  if (!goal) return { ordered: courses, recommended: null };
  const scored = courses.map((course, index) => ({ course, index, score: goalMatchScore(goal, course.name, course.description) }));
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return { ordered: scored.map((s) => s.course), recommended: scored[0]?.score > 0 ? scored[0].course : null };
}

/** "Hi Asha! For your goal (Data Analyst · SQL, Excel), I recommend Data Analytics." */
function courseGreeting(courses: Course[], firstName?: string): string {
  const goal = learnerGoal();
  const { recommended } = rankCourses(courses);
  const hello = firstName ? `Hi ${firstName}! ` : "";
  if (goal && recommended) return `${hello}For your goal (${goalLine(goal)}), I recommend **${recommended.name}**. Choose a course to practice:`;
  return `${hello}Choose a course to practice:`;
}

/** The course the problem list opens on when none is chosen yet: the one
 * recommended for the learner's goal, so an AI engineer is not shown HTML,
 * CSS and JavaScript. Undefined without a goal (then every language). */
export function problemListCourse(state: Pick<CodeForgeFlowState, "courseSlug" | "courses" | "courseRole">): string | undefined {
  const recommended = rankCourses(state.courses ?? []).recommended?.slug;
  const goal = learnerGoal();
  if (!state.courseSlug) return recommended;
  if (!goal) return state.courseSlug;
  // A course chosen for an earlier role gives way to the current role's course.
  if (state.courseRole !== undefined) return state.courseRole === currentRole() ? state.courseSlug : recommended;
  // Chats from before courseRole was kept: the course stays only if it suits the current goal.
  const course = (state.courses ?? []).find((c) => c.slug === state.courseSlug);
  if (!course || goalMatchScore(goal, course.name, course.description) > 0) return state.courseSlug;
  return recommended;
}

/** Where the problem list opens for this chat: its course (see problemListCourse)
 * and, only while that is still the chat's own course, the language it was on. */
export function problemListScope(state: CodeForgeFlowState | undefined): { courseSlug?: string; technologySlug?: string } {
  if (!state) return {};
  const courseSlug = problemListCourse(state);
  return { courseSlug, technologySlug: courseSlug === state.courseSlug ? state.technologySlug : undefined };
}

/** The learner's target role, as courseRole records it. */
function currentRole(): string | undefined {
  return learnerGoal()?.targetRole.toLowerCase();
}

function courseOptions(courses: Course[]): ChatOption[] {
  const { ordered, recommended } = rankCourses(courses);
  return [
    { label: "📋 Problem list", value: "__problemset__", description: recommended
      ? `${recommended.name} problems, LeetCode style. Your level's problems are open.`
      : "Every problem in every language, LeetCode style. Your level's problems are open." },
    ...ordered.map((c) => ({
      label: c === recommended ? `⭐ ${c.name} · recommended for you` : c.name,
      value: c.slug,
      description: c.description,
    })),
    { label: "Code Playground", value: "__playground__", description: "Write and run any code freely, not tied to a course." },
  ];
}

const LEVEL_LABELS = { beginner: "Beginner", medium: "Medium", hard: "Hard", professional: "Professional" } as const;

/** "Beginner" and its problem difficulty, "Easy". */
function levelNames(): { level: string; difficulty: string } {
  const level = learnerLevel("codeforge_agent");
  const difficulty = easyMediumHard("codeforge_agent");
  return { level: LEVEL_LABELS[level], difficulty: difficulty.charAt(0).toUpperCase() + difficulty.slice(1) };
}

function technologyOptions(technologies: Technology[]): ChatOption[] {
  const { level, difficulty } = levelNames();
  return technologies.map((t) => ({ label: t.name, value: t.slug, description: `${level} level: ${difficulty} problems` }));
}

function problemOptions(problems: ProblemSummary[]): ChatOption[] {
  return problems.map((p) => ({
    label: `${p.progress === "Solved" ? "✓ " : ""}${p.name}`,
    value: p.slug,
    description: [p.topic_name, p.attempts > 0 ? `${p.progress} · best ${p.best_score}` : p.progress].filter(Boolean).join(" · "),
  }));
}

/** The first unsolved problem after the current one (then from the start). */
function nextProblem(state: CodeForgeFlowState): ProblemSummary | undefined {
  const index = state.problems.findIndex((p) => p.slug === state.problemSlug);
  const ordered = [...state.problems.slice(index + 1), ...state.problems.slice(0, Math.max(0, index))];
  return ordered.find((p) => p.progress !== "Solved");
}

/** The problems with this one marked solved. */
function withSolved(state: CodeForgeFlowState): ProblemSummary[] {
  return state.problems.map((p) => (p.slug === state.problemSlug ? { ...p, progress: "Solved" } : p));
}

/** When the problem just solved was the last open one of the learner's level
 * in this technology, the level may now be complete: ask the platform (the
 * same check a page reload makes) and, when the learner moved up, say so and
 * open the next level at once. Null when nothing changed. */
async function levelUpMessage(problems: ProblemSummary[]): Promise<CodeForgeFlowMessage | null> {
  const before = learnerLevel("codeforge_agent");
  const difficulty = easyMediumHard("codeforge_agent");
  const atLevel = problems.filter((p) => p.difficulty.toLowerCase() === difficulty);
  if (!atLevel.length || atLevel.some((p) => p.progress !== "Solved")) return null;
  const after = await refreshLearnerLevels("codeforge_agent");
  if (after === before) return null;
  if (after === "professional") {
    return {
      text: `🎉 ${LEVEL_LABELS[before]} level complete! The Professional level is unlocked: take a timed Professional assessment from the problem list.`,
      options: [{ label: "📋 Problem list", value: "__problemset__", description: "Start the Professional assessment" }],
    };
  }
  return {
    text: `🎉 ${LEVEL_LABELS[before]} level complete! ${LEVEL_LABELS[after]} problems are unlocked now.`,
    options: [
      { label: `Start ${LEVEL_LABELS[after]} problems`, value: "choose_another_problem" },
      { label: "📋 Problem list", value: "__problemset__", description: `Every problem, ${LEVEL_LABELS[after]} level open` },
    ],
  };
}

/** Ways to move on after a problem. */
function afterProblemOptions(state: CodeForgeFlowState): ChatOption[] {
  const { level } = levelNames();
  const next = nextProblem(state);
  return [
    ...(next ? [{ label: `Next problem: ${next.name}`, value: next.slug }] : []),
    { label: `📋 ${state.technologyName ?? ""} problem list`.replace("  ", " "), value: "__problemset__",
      description: `Every problem, ${level} level open` },
    { label: "Other technology", value: "back_to_technologies" },
    { label: "Back to courses", value: "back_to_courses" },
  ];
}

// Same pattern as Aptitude's option map: {A: "text", B: "text", ...} -> clickable buttons.
function mcqOptions(options: Record<string, string>): ChatOption[] {
  return Object.entries(options).map(([value, label]) => ({ value, label: `${value}. ${label}` }));
}

/** The chosen technology's problems open in the problem list (a table, like
 * LeetCode), not as chat buttons. The level's problems are kept here too, so
 * "Next problem" works after each one. The server serves only this level. */
async function enterLevelProblems(state: CodeForgeFlowState, checkLevelUp = true): Promise<CodeForgeResult> {
  const { level, difficulty } = levelNames();
  const { problems } = await listLevelProblems(state.sessionToken!, state.courseSlug!, state.technologySlug!, difficulty.toLowerCase());
  // Every problem of the level solved (e.g. the last one in another chat, or
  // before levels moved up on their own): check now and open the next level
  // instead of offering the finished one again.
  if (checkLevelUp && problems.length && problems.every((p) => p.progress === "Solved")) {
    const before = learnerLevel("codeforge_agent");
    const after = await refreshLearnerLevels("codeforge_agent");
    if (after !== before && after !== "professional") {
      const opened = await enterLevelProblems(state, false);
      return { ...opened, messages: [{ text: `🎉 ${LEVEL_LABELS[before]} level complete! ${LEVEL_LABELS[after]} problems are unlocked now.` }, ...opened.messages] };
    }
  }
  const next: CodeForgeFlowState = { ...state, step: "awaiting_problem", problems, topics: [] };
  const solved = problems.filter((p) => p.progress === "Solved").length;
  const options: ChatOption[] = [
    { label: `📋 ${state.technologyName} problem list`, value: "__problemset__", description: `${solved} of ${problems.length} ${difficulty} problems solved` },
    { label: "Other technology", value: "back_to_technologies" },
    { label: "Back to courses", value: "back_to_courses" },
  ];
  const text = !problems.length
    ? `${state.technologyName} has no ${difficulty} problems yet for your ${level} level. Try another technology.`
    : solved === problems.length
      ? `🎉 You've solved every ${level} (${difficulty}) problem in ${state.technologyName}. Your level moves up automatically — check Job Readiness.`
      : `${state.technologyName} · ${level} level: ${problems.length} ${difficulty} problems, ${solved} solved. Pick one in the problem list; solve all of them to unlock the next level.`;
  return {
    state: next,
    messages: [{ text, options }],
    openProblemSet: problems.length ? { courseSlug: state.courseSlug, technologySlug: state.technologySlug } : undefined,
  };
}

async function enterTechnologies(state: CodeForgeFlowState): Promise<{ state: CodeForgeFlowState; messages: CodeForgeFlowMessage[] }> {
  if (!state.courseSlug) return enterCourses(state);
  const { technologies } = await listTechnologies(state.sessionToken!, state.courseSlug);
  return {
    state: { ...state, step: "awaiting_technology", technologies },
    messages: [{ text: `${state.courseName ?? "Course"} technologies:`, options: technologyOptions(technologies) }],
  };
}

async function enterCourses(state: CodeForgeFlowState): Promise<{ state: CodeForgeFlowState; messages: CodeForgeFlowMessage[] }> {
  const { courses } = await listCourses(state.sessionToken!);
  return {
    state: { ...state, step: "awaiting_course", courses },
    messages: [{ text: courseGreeting(courses), options: courseOptions(courses) }],
  };
}

/** Company Prep: the level's problems on the box's topics, as buttons in the chat; the
 * rest of the level stays in the problem list. Without a match, the usual level view. */
function focusOnTopics(opened: CodeForgeResult, preset: CodingPreset, practice: PracticeContext): CodeForgeResult {
  const wanted = new Set(preset.topics.map((topic) => topic.toLowerCase()));
  const matches = opened.state.problems.filter((p) => wanted.has((p.topic_name ?? "").toLowerCase()));
  if (!matches.length) return opened;
  const { level, difficulty } = levelNames();
  const unsolved = matches.filter((p) => p.progress !== "Solved");
  const solved = matches.length - unsolved.length;
  const shown = (unsolved.length ? unsolved : matches).slice(0, 6);
  const state: CodeForgeFlowState = { ...opened.state, problems: [...matches, ...opened.state.problems.filter((p) => !matches.includes(p))] };
  const levelUp = opened.messages.length > 1 ? [opened.messages[0]] : [];
  const text = `**${preset.label}** for ${practice.companyName} · ${state.technologyName}, ${level} level: ${matches.length} ${difficulty} ${matches.length === 1 ? "problem" : "problems"} on ${preset.topics.join(", ")}, ${solved} solved. Pick one to start:`;
  return {
    state,
    messages: [...levelUp, { text, options: [
      ...problemOptions(shown),
      { label: `📋 All ${state.technologyName} problems`, value: "__problemset__", description: `Every ${difficulty} problem at your level` },
    ] }],
  };
}

/** Company Prep: open the box's technology in a course that has it (the recommended one first). */
async function startCompanyPractice(state: CodeForgeFlowState, practice: PracticeContext): Promise<CodeForgeResult> {
  const preset = codingPresetFor(practice);
  try {
    const { ordered, recommended } = rankCourses(state.courses);
    const candidates = recommended ? [recommended, ...ordered.filter((c) => c.slug !== recommended.slug)] : ordered;
    for (const course of candidates) {
      const { technologies } = await listTechnologies(state.sessionToken!, course.slug);
      const technology = technologies.find((t) => t.slug === preset.technology);
      if (!technology) continue;
      const opened = await enterLevelProblems({
        ...state, courseSlug: course.slug, courseName: course.name, courseRole: currentRole(), technologies,
        technologySlug: technology.slug, technologyName: technology.name,
      });
      return focusOnTopics(opened, preset, practice);
    }
    return enterCourses(state);
  } catch (error) {
    return {
      state: { ...state, practice },
      messages: [{ text: `Could not load problems: ${(error as Error).message}`, options: [
        { label: "Try again", value: PRACTICE_START },
        { label: "Choose something else", value: PRACTICE_MENU },
      ] }],
    };
  }
}

/** `practice` is set only when a Company Prep lesson opens the chat; without it this is the usual opening. */
export async function openCodeForgeChat(
  user: User,
  practice?: PracticeContext,
): Promise<{ state: CodeForgeFlowState; messages: CodeForgeFlowMessage[] }> {
  const base: CodeForgeFlowState = { step: "awaiting_course", courses: [], technologies: [], topics: [], problems: [] };
  try {
    const { sessionToken, student } = await ensureSession(user.name, user.email);
    const { courses } = await listCourses(sessionToken);
    if (practice) {
      return {
        state: { ...base, sessionToken, studentName: student.display_name, courses, practice },
        messages: [practiceWelcome(practice, student.display_name.split(" ")[0])],
      };
    }
    return {
      state: { ...base, sessionToken, studentName: student.display_name, courses },
      messages: [{
        text: courseGreeting(courses, student.display_name.split(" ")[0]),
        options: courseOptions(courses),
      }],
    };
  } catch (error) {
    return {
      state: base,
      messages: [{ text: `I could not connect to CodeForge: ${(error as Error).message}`, options: [{ label: "Try again", value: "retry" }] }],
    };
  }
}

function formatResult(result: EvaluationResult): string {
  const lines: string[] = [
    result.mode === "submit"
      ? `${result.status} — ${result.passedTests}/${result.totalTests} tests passed · Score ${result.score}/100`
      : `${result.status} — ${result.passedTests}/${result.totalTests} public tests passed`,
  ];
  for (const test of result.tests) {
    lines.push(`\n${test.passed ? "✅" : "❌"} ${test.label}: ${test.status}`);
    if (!test.passed && !test.hidden) {
      if (test.input) lines.push(`  Input: ${test.input.trim()}`);
      if (test.expectedOutput) lines.push(`  Expected: ${test.expectedOutput.trim()}`);
      if (test.actualOutput) lines.push(`  Received: ${test.actualOutput.trim()}`);
      else if (test.stderr) lines.push(`  Error: ${test.stderr.trim()}`);
      else if (test.compileOutput) lines.push(`  Compile error: ${test.compileOutput.trim()}`);
    }
  }
  // A hidden test shows nothing by design, so say what kind of thing to look for.
  if (result.tests.some((test) => test.hidden && !test.passed) && result.tests.filter((test) => !test.hidden).every((test) => test.passed)) {
    lines.push("\nYour code passes the public tests, so it is close. A hidden test checks another case: try small values such as 0, 1 and negatives, an empty list, and exact output with no extra text.");
  }
  return lines.join("\n");
}

const HINT_OPTION: ChatOption = {
  label: "💡 I'm stuck: give me a hint", value: "tutor_hint",
  description: "The AI tutor guides you at your level; you write the code",
};

/** Beginner and Medium are offered a hint after this many failed runs in a row. */
const OFFER_HINT_AFTER: Partial<Record<LevelId, number>> = { beginner: 2, medium: 3 };

/** How the tutor helps at the practice level, said when a problem opens. */
function tutorLine(level: LevelId): string {
  switch (level) {
    case "beginner": return "Stuck? Ask for a hint or type a question: I'll guide you step by step.";
    case "medium": return "Stuck? Ask for a hint or type a question: I'll guide you, and you write the code.";
    case "hard": return "Hard level: the tutor only nudges you (no steps, no code). Ask for a hint or type a question if you're stuck.";
    default: return "Professional level: the tutor only helps you understand the task. The solution is yours.";
  }
}

/** The integrity rules of practice at this problem's practice level. */
function practiceRulesLine(state: Pick<CodeForgeFlowState, "problemDifficulty">): string {
  const level = practiceLevel(state);
  const lower = level !== learnerLevel("codeforge_agent")
    ? `Practising at ${LEVEL_LABELS[level]} level: ${LEVEL_LABELS[level]} rules and hints apply. `
    : "";
  return lower + (codeforgeProctored(level)
    ? "📷 This is a proctored test: turn on your camera in the Proctored panel. Copy and paste are off, and the 3rd warning ends the test; a new test then starts with a different problem."
    : `Copy and paste are off. Stay on this tab: after ${codeforgeTabWarningsAllowed(state) ?? TAB_WARNINGS_ALLOWED.medium} warnings, leaving once more closes the problem.`);
}

/** What the learner may not get past at their level, once the hints run out. */
function hintLimitNote(level: string): string {
  if (level === "beginner" || level === "medium") return "That was the last hint. You have what you need: change the code, then run it again. You can still type a question.";
  if (level === "hard") return "At Hard level this is as far as hints go: the fix is yours to find. You can still type a question.";
  return "At Professional level the tutor only helps you understand the task: the solution is yours.";
}

function formatTutorReply({ reply, policy, atLimit }: TutorChatResult): CodeForgeFlowMessage {
  const lines = [`💡 ${reply.source === "ai" ? "AI Tutor" : "Tutor"} · Hint ${reply.hintLevel}: ${reply.hintName}`, "", reply.message];
  if (reply.steps.length) lines.push("", ...reply.steps.map((step, i) => `${i + 1}. ${step}`));
  if (reply.focusLine) lines.push("", `📍 Look at line ${reply.focusLine} of your code.`);
  if (reply.code) lines.push("", "```", reply.code, "```");
  if (reply.checkQuestion) lines.push("", `🤔 ${reply.checkQuestion}`);
  if (atLimit || policy.nextHint.level === null) lines.push("", hintLimitNote(policy.level));
  else if (policy.nextHint.needsRun) lines.push("", "Try it in your code and run it: the next hint opens after your next run.");
  const nextName = policy.nextHint.level ? policy.hintNames[String(policy.nextHint.level)] : undefined;
  return {
    text: lines.filter((line, i, all) => line || all[i - 1]).join("\n").trim(),
    options: policy.nextHint.available && policy.repliesLeftToday > 0 && nextName
      ? [{ label: `💡 Next hint: ${nextName}`, value: "tutor_hint" }]
      : undefined,
  };
}

/** The next hint, or an answer to the learner's own question, at their level. */
async function askCodingTutor(state: CodeForgeFlowState, kind: "hint" | "question", question?: string): Promise<CodeForgeResult> {
  if (!state.sessionToken || !state.problemId) return { state, messages: [{ text: "Open a coding problem first, then I can help with it." }] };
  try {
    const result = await tutorChat(state.sessionToken, state.problemId, kind, question?.slice(0, 1000));
    return { state, messages: [formatTutorReply(result)] };
  } catch (error) {
    // The server's reasons are written for the learner (run first, today's limit, ...).
    return { state, messages: [{ text: `💡 ${(error as Error).message}` }] };
  }
}

/** A refusal because the test is camera-proctored: "camera" (not on) or "ended" (3 warnings). */
function proctoringRefusal(error: unknown): "camera" | "ended" | null {
  const message = (error as Error)?.message ?? "";
  if (/too many proctoring warnings/i.test(message)) return "ended";
  if (/proctored test|turn on your camera/i.test(message)) return "camera";
  return null;
}

const CAMERA_NEEDED = "📷 This is a proctored test: turn on your camera in the Proctored panel, then try again.";
const PROCTOR_ENDED = "🚫 3 proctoring warnings: this test has ended.";

function endsAt(deadline: string | null): string {
  return deadline ? new Date(deadline).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
}

const ASSESSMENT_QUESTION_LABELS: Record<AssessmentItem["kind"], string> = {
  hard: "Hard question", expert: "Expert question", real_world: "Real-world scenario",
};

/** "Problem 2: Expert problem", or "Question 2: Expert question" for multiple-choice items. */
function assessmentItemLabel(item: Pick<AssessmentItem, "position" | "kind" | "question_type">): string {
  return item.question_type === "mcq"
    ? `Question ${item.position}: ${ASSESSMENT_QUESTION_LABELS[item.kind]}`
    : `Problem ${item.position}: ${ASSESSMENT_KIND_LABELS[item.kind]}`;
}

/** Move between the problems (or questions), or finish. */
function assessmentOptions(state: CodeForgeFlowState): ChatOption[] {
  const a = state.assessment!;
  return [
    ...a.items.filter((item) => item.position !== a.position).map((item) => ({
      label: assessmentItemLabel(item),
      value: `assessment_problem_${item.position}`,
      description: item.question_type === "mcq"
        ? (item.attempts ? "answered" : "not answered yet")
        : item.best_score ? `best ${item.best_score}/100` : "not submitted yet",
    })),
    { label: "Finish assessment", value: "finish_assessment", description: "Score what you have submitted" },
  ];
}

/** Opens one problem of the running assessment in the code editor. */
async function openAssessmentProblem(state: CodeForgeFlowState, position: number): Promise<CodeForgeResult> {
  const a = state.assessment!;
  try {
    const { problem } = await getAssessmentProblem(state.sessionToken!, a.id, position, state.proctorSessionId);
    if (problem.question_type === "mcq") {
      const answered = (a.items.find((item) => item.position === position)?.attempts ?? 0) > 0;
      const options = problem.options ?? {};
      const next: CodeForgeFlowState = {
        ...state, step: answered ? "awaiting_problem" : "awaiting_mcq_answer", problemId: problem.id, problemSlug: problem.slug,
        problemName: problem.name, mcqOptions: options, starterCode: undefined, lastResult: undefined, lastGuidance: undefined,
        problemDifficulty: undefined, assessment: { ...a, position },
      };
      const head = `Question ${position} of ${a.items.length} · ${ASSESSMENT_QUESTION_LABELS[problem.kind]} · ends at ${endsAt(a.deadline)}`;
      return {
        state: next,
        messages: [{
          text: answered
            ? `${head}

${problem.description}

You have already answered this question.`
            : `${head}

${problem.description}

Pick one answer. Only your first answer counts.`,
          options: answered ? assessmentOptions(next) : [...mcqOptions(options), ...assessmentOptions(next)],
        }],
      };
    }
    const next: CodeForgeFlowState = {
      ...state, step: "awaiting_code", problemId: problem.id, problemSlug: problem.slug, problemName: problem.name,
      starterCode: problem.starter_code, lastResult: undefined, lastGuidance: undefined,
      problemDifficulty: undefined, assessment: { ...a, position },
    };
    const examples = (problem.examples ?? []).map((ex, i) => `Example ${i + 1}:\n  Input: ${ex.input || "(none)"}\n  Output: ${ex.output}`).join("\n");
    return {
      state: next,
      messages: [{
        text: `Problem ${position} of ${a.items.length} · ${ASSESSMENT_KIND_LABELS[problem.kind]} · ends at ${endsAt(a.deadline)}\n\n${problem.name}\n\n${problem.description}\n\nInput: ${problem.input_format}\nOutput: ${problem.output_format}\nConstraints: ${problem.constraints}\n\n${examples}\n\nWrite your ${problem.language} solution, then Run or Submit. Your best submission counts.`,
        options: assessmentOptions(next),
      }],
    };
  } catch (error) {
    const refusal = proctoringRefusal(error);
    // The camera is not on yet: the attempt waits for it, it is not ended.
    if (refusal === "camera") return { state: { ...state, awaitingCamera: true }, messages: [{ text: CAMERA_NEEDED, options: assessmentOptions(state) }] };
    return endAssessment(state, refusal === "ended" ? PROCTOR_ENDED : (error as Error).message);
  }
}

function resultText(assessment: Assessment): string {
  if (assessment.status === "terminated") {
    return `🚫 The assessment was ended by proctoring, so it does not count as a pass (${assessment.score ?? 0}/100). Start a new attempt from the problem list when you are ready.`;
  }
  const lines = assessment.items.map((item) => (item.question_type === "mcq"
    ? `Question ${item.position} (${ASSESSMENT_QUESTION_LABELS[item.kind]}): ${item.best_score ? "correct" : "wrong or not answered"}`
    : `Problem ${item.position} (${ASSESSMENT_KIND_LABELS[item.kind]}): ${item.best_score}/100`));
  const verdict = assessment.passed ? `✅ Passed with ${assessment.score}/100.` : `Not passed: ${assessment.score ?? 0}/100 (the pass mark is 70).`;
  return [assessment.status === "expired" ? "⏱ Time is up." : "Assessment finished.", verdict, "", ...lines].join("\n");
}

/** Answers the open multiple-choice question of an assessment (once). */
async function answerAssessmentQuestion(state: CodeForgeFlowState, text: string): Promise<CodeForgeResult> {
  const a = state.assessment!;
  const options = state.mcqOptions ?? {};
  const match = /^(?:option\s*)?([a-z0-9]+)\.?$/i.exec(text);
  const selectedKey = match ? Object.keys(options).find((key) => key.toLowerCase() === match[1].toLowerCase()) : undefined;
  if (!selectedKey || !state.sessionToken || !state.problemId) {
    return { state, messages: [{ text: "Pick one of the answers.", options: [...mcqOptions(options), ...assessmentOptions(state)] }] };
  }
  try {
    const result = await submitMcqAnswer(state.sessionToken, state.problemId, selectedKey, state.proctorSessionId);
    const items = a.items.map((item) => (item.position === a.position ? { ...item, attempts: 1, best_score: result.score } : item));
    const next: CodeForgeFlowState = { ...state, step: "awaiting_problem", assessment: { ...a, items } };
    const nextItem = items.find((item) => !item.attempts);
    return {
      state: next,
      messages: [{
        text: `${result.isCorrect ? "Correct." : `Not quite. The answer was ${result.correctKey}.`} ${result.explanation ?? ""}`.trim()
          + (nextItem ? "" : "\n\nYou have answered every question. Finish the assessment to see your score."),
        options: assessmentOptions(next),
      }],
    };
  } catch (error) {
    const refusal = proctoringRefusal(error);
    if (refusal === "ended") return endAssessment(state, PROCTOR_ENDED);
    if (refusal === "camera") return { state, messages: [{ text: CAMERA_NEEDED, options: [...mcqOptions(options), ...assessmentOptions(state)] }] };
    if (/assessment|ended/i.test((error as Error).message) && !/already answered/i.test((error as Error).message)) {
      return endAssessment(state, "⏱ Time is up.");
    }
    return { state: { ...state, step: "awaiting_problem" }, messages: [{ text: (error as Error).message, options: assessmentOptions(state) }] };
  }
}

/** Finishes (or reads the finished) attempt and shows the result. */
async function endAssessment(state: CodeForgeFlowState, reason?: string): Promise<CodeForgeResult> {
  const a = state.assessment;
  if (!a) return { state, messages: [] };
  try {
    const { assessment } = await finishAssessment(state.sessionToken!, a.id, state.proctorSessionId);
    const next: CodeForgeFlowState = {
      ...state, step: "awaiting_problem", assessment: undefined, problemId: undefined, starterCode: undefined,
      proctorSessionId: undefined, awaitingCamera: undefined,
    };
    return {
      state: next,
      messages: [{
        text: `${reason ? `${reason}\n\n` : ""}${resultText(assessment)}${assessment.passed ? "\n\nPass 3 assessments to complete the Professional level." : ""}`,
        options: [{ label: "📋 Problem list", value: "__problemset__", description: "See your attempts or start another" },
          { label: "Back to courses", value: "back_to_courses" }],
      }],
    };
  } catch (error) {
    return {
      state: { ...state, assessment: undefined, proctorSessionId: undefined, awaitingCamera: undefined },
      messages: [{ text: `Could not finish the assessment: ${(error as Error).message}` }],
    };
  }
}

/** Starts (or continues) an assessment in this chat, from the problem list. */
export async function enterAssessment(state: CodeForgeFlowState, assessment: Assessment, technology: { slug: string; name: string; courseSlug?: string }): Promise<CodeForgeResult> {
  const next: CodeForgeFlowState = {
    ...state, technologySlug: technology.slug, technologyName: technology.name, courseSlug: technology.courseSlug ?? state.courseSlug,
    courseRole: technology.courseSlug ? currentRole() : state.courseRole,
    assessment: { id: assessment.id, deadline: assessment.deadline_at, technology: assessment.technology, items: assessment.items, position: 1 },
    // Every assessment is camera-proctored: the first problem opens once the
    // proctoring session is live (startProctoredAssessment).
    step: "awaiting_problem", problemId: undefined, problemSlug: undefined, starterCode: undefined, mcqOptions: undefined,
    lastResult: undefined, lastGuidance: undefined, proctorSessionId: undefined, awaitingCamera: true, failedRuns: 0,
  };
  return {
    state: next,
    messages: [{
      text: `${assessment.items.every((item) => item.question_type === "mcq")
        ? `🎯 Professional assessment · ${technology.name}: ${assessment.items.length} questions, ends at ${endsAt(assessment.deadline_at)}. Each question can be answered once, and 70/100 passes.`
        : `🎯 Professional assessment · ${technology.name}: ${assessment.items.length} problems, ends at ${endsAt(assessment.deadline_at)}. No AI tutor until you finish; your best submission for each problem counts, and 70/100 passes.`}

📷 This assessment is proctored: your camera stays on, copy and paste are off, and the 3rd warning ends it as not passed. Turn on proctoring below: the first ${assessment.items.every((item) => item.question_type === "mcq") ? "question" : "problem"} opens as soon as it starts.`,
    }],
  };
}

/** The camera is on for an assessment waiting for it: open its problem. */
export async function startProctoredAssessment(state: CodeForgeFlowState, proctorSessionId: string): Promise<CodeForgeResult> {
  const watched: CodeForgeFlowState = { ...state, proctorSessionId, awaitingCamera: false };
  if (!state.assessment) return { state: watched, messages: [] };
  return openAssessmentProblem(watched, state.assessment.position || 1);
}

/** 3 proctoring warnings ended the test. An assessment closes as not passed;
 * practice starts a new test: a new sitting (new camera session) on a
 * different problem of the level. */
async function proctoringEnded(state: CodeForgeFlowState): Promise<CodeForgeResult> {
  if (state.assessment) return endAssessment(state, PROCTOR_ENDED);
  const fresh: CodeForgeFlowState = {
    ...state, proctorSitting: (state.proctorSitting ?? 1) + 1, proctorSessionId: undefined,
    failedRuns: 0, lastResult: undefined, lastGuidance: undefined,
  };
  const intro: CodeForgeFlowMessage = { text: `${PROCTOR_ENDED} A new test starts now with a different problem: turn on your camera again to begin.` };
  const other = nextProblem(fresh) ?? fresh.problems.find((p) => p.slug !== fresh.problemSlug);
  try {
    if (other) {
      const opened = await handleCodeForgeText({ ...fresh, step: "awaiting_problem" }, other.slug);
      return { ...opened, messages: [intro, ...opened.messages] };
    }
    if (fresh.courseSlug && fresh.technologySlug) {
      const opened = await enterLevelProblems(fresh);
      return { ...opened, messages: [intro, ...opened.messages] };
    }
  } catch { /* Offer the ways on below. */ }
  return { state: { ...fresh, step: "awaiting_problem" }, messages: [{ ...intro, options: afterProblemOptions(fresh) }] };
}

export async function runCodeForgeCode(
  state: CodeForgeFlowState,
  code: string,
): Promise<{ state: CodeForgeFlowState; messages: CodeForgeFlowMessage[] }> {
  if (!state.sessionToken || !state.problemId) return { state, messages: [] };
  try {
    const result = await runProblem(state.sessionToken, state.problemId, code, state.proctorSessionId);
    const failed = result.status !== "Accepted";
    if (state.assessment) {
      return { state: { ...state, lastResult: result }, messages: [{ text: formatResult(result), options: assessmentOptions(state) }] };
    }
    const failedRuns = failed ? (state.failedRuns ?? 0) + 1 : 0;
    const offerAfter = OFFER_HINT_AFTER[practiceLevel(state)];
    const offer = failed && offerAfter !== undefined && failedRuns >= offerAfter
      ? `\n\nStill stuck after ${failedRuns} tries? That's okay: ask for a hint and I'll guide you.`
      : "";
    return {
      state: { ...state, lastResult: result, lastGuidance: undefined, failedRuns },
      messages: [{
        text: formatResult(result) + offer,
        options: failed ? [HINT_OPTION, { label: "Explain this error", value: "explain_error" }] : undefined,
      }],
    };
  } catch (error) {
    const refusal = proctoringRefusal(error);
    if (refusal) return { state, messages: [{ text: refusal === "camera" ? CAMERA_NEEDED : PROCTOR_ENDED }] };
    return { state, messages: [{ text: `Could not run your code: ${(error as Error).message}` }] };
  }
}

export async function submitCodeForgeCode(
  state: CodeForgeFlowState,
  code: string,
): Promise<{ state: CodeForgeFlowState; messages: CodeForgeFlowMessage[] }> {
  if (!state.sessionToken || !state.problemId) return { state, messages: [] };
  try {
    const result = await submitProblem(state.sessionToken, state.problemId, code, state.proctorSessionId);
    if (state.assessment) {
      const a = state.assessment;
      const items = a.items.map((item) => (item.position === a.position ? { ...item, best_score: Math.max(item.best_score, result.score) } : item));
      const next: CodeForgeFlowState = { ...state, lastResult: result, assessment: { ...a, items } };
      return { state: next, messages: [{ text: `${formatResult(result)}\n\nBest for this problem: ${Math.max(...items.filter((i) => i.position === a.position).map((i) => i.best_score))}/100`, options: assessmentOptions(next) }] };
    }
    const accepted = result.status === "Accepted";
    const problems = accepted ? withSolved(state) : state.problems;
    const nextOptions: ChatOption[] = accepted
      ? afterProblemOptions({ ...state, problems })
      : [HINT_OPTION, { label: "Explain this error", value: "explain_error" }, ...afterProblemOptions(state)];
    const levelUp = accepted ? await levelUpMessage(problems) : null;
    return {
      state: {
        ...state, problems, step: accepted ? "awaiting_problem" : "awaiting_code", lastResult: result, lastGuidance: undefined,
        failedRuns: accepted ? 0 : (state.failedRuns ?? 0) + 1,
      },
      messages: [{ text: formatResult(result), options: levelUp ? undefined : nextOptions }, ...(levelUp ? [levelUp] : [])],
    };
  } catch (error) {
    const refusal = proctoringRefusal(error);
    if (refusal === "ended" && state.assessment) return endAssessment(state, PROCTOR_ENDED);
    if (refusal) return { state, messages: [{ text: refusal === "camera" ? CAMERA_NEEDED : PROCTOR_ENDED }] };
    // The attempt's time ran out: show the result instead of an error.
    if (state.assessment && /assessment|ended/i.test((error as Error).message)) return endAssessment(state, "⏱ Time is up.");
    return { state, messages: [{ text: `Could not submit your code: ${(error as Error).message}` }] };
  }
}

export async function handleCodeForgeText(
  state: CodeForgeFlowState,
  text: string,
): Promise<CodeForgeResult> {
  const trimmed = text.trim();
  const command = trimmed.toLowerCase();

  if (command === CODEFORGE_PROCTOR_END_ACTION) return proctoringEnded(state);
  if (command === CODEFORGE_TAB_LIMIT_ACTION) return tabLimitReached(state);

  // Company Prep start: handled once, then the chat is an ordinary CodeForge chat.
  if (state.practice) {
    const practice = state.practice;
    state = { ...state, practice: undefined };
    if (command === PRACTICE_START) return startCompanyPractice(state, practice);
    if (command === PRACTICE_MENU) return enterCourses(state);
  }

  // Inside a Professional assessment only its own commands apply.
  if (state.assessment) {
    if (state.awaitingCamera && command !== "finish_assessment") {
      return { state, messages: [{ text: "📷 Turn on proctoring in the panel below: the assessment starts as soon as your camera is on." }] };
    }
    if (command === "tutor_hint") {
      return { state, messages: [{ text: "The AI tutor is off during the assessment. It is back as soon as you finish.", options: assessmentOptions(state) }] };
    }
    const switchTo = /^assessment_problem_(\d+)$/.exec(command);
    if (switchTo) return openAssessmentProblem(state, Number(switchTo[1]));
    if (command === "finish_assessment") return endAssessment(state);
    if (state.step === "awaiting_mcq_answer") return answerAssessmentQuestion(state, trimmed);
    if (command === "explain_error") {
      return { state, messages: [{ text: "The AI tutor is off during the assessment. It is back as soon as you finish.", options: assessmentOptions(state) }] };
    }
    return { state, messages: [{ text: "You are in a Professional assessment. Use Run or Submit, switch problems, or finish.", options: assessmentOptions(state) }] };
  }

  // Cross-cutting navigation commands, reachable from any step. Buttons from
  // chats saved before practice was by level ("Back to topics", "Next
  // topic") now open the level's problem list.
  if (command === "back_to_courses") return enterCourses(state);
  if (command === "back_to_technologies") return enterTechnologies(state);
  if ((command === "choose_another_problem" || command === "back_to_topics" || command === "next_topic") && state.technologySlug) {
    return enterLevelProblems(state);
  }
  // The level-aware tutor, for the coding problem that is open.
  if (command === "tutor_hint" && state.problemId) {
    if (state.step === "awaiting_mcq_answer") return { state, messages: [{ text: "The AI tutor helps with coding problems. Pick the answer you think is right.", options: mcqOptions(state.mcqOptions ?? {}) }] };
    return askCodingTutor(state, "hint");
  }
  // A problem picked from "Next problem" while a chat is at another step.
  if (state.step !== "awaiting_problem" && state.problems.some((p) => p.slug === command)) {
    return handleCodeForgeText({ ...state, step: "awaiting_problem" }, trimmed);
  }

  switch (state.step) {
    case "awaiting_course": {
      const course = matchSlugOrName(state.courses, trimmed);
      if (!course) return { state, messages: [{ text: "Pick a course from the list.", options: courseOptions(state.courses) }] };
      try {
        const { technologies } = await listTechnologies(state.sessionToken!, course.slug);
        return {
          state: { ...state, step: "awaiting_technology", courseSlug: course.slug, courseName: course.name, courseRole: currentRole(), technologies },
          messages: [{ text: `${course.name} technologies:`, options: technologyOptions(technologies) }],
        };
      } catch (error) {
        return { state, messages: [{ text: `Could not load technologies: ${(error as Error).message}`, options: courseOptions(state.courses) }] };
      }
    }

    case "awaiting_technology": {
      const technology = matchSlugOrName(state.technologies, trimmed);
      if (!technology) return { state, messages: [{ text: "Pick a technology from the list.", options: technologyOptions(state.technologies) }] };
      const next = { ...state, technologySlug: technology.slug, technologyName: technology.name };
      try {
        return await enterLevelProblems(next);
      } catch (error) {
        return { state, messages: [{ text: `Could not load problems: ${(error as Error).message}`, options: technologyOptions(state.technologies) }] };
      }
    }

    case "awaiting_topic": {
      // A chat saved at the old topic step: practice is by level now.
      try {
        return await enterLevelProblems(state);
      } catch (error) {
        return { state, messages: [{ text: `Could not load problems: ${(error as Error).message}`, options: technologyOptions(state.technologies) }] };
      }
    }

    case "awaiting_problem": {
      const problem = matchSlugOrName(state.problems, trimmed);
      if (!problem) return { state, messages: [{ text: "Pick a problem from the list.", options: [...problemOptions(state.problems), ...afterProblemOptions(state).slice(1)] }] };
      const topicSlug = problem.topic_slug ?? state.topicSlug!;
      try {
        const { problem: detail } = await getProblem(
          state.sessionToken!,
          state.courseSlug!,
          state.technologySlug!,
          topicSlug,
          problem.slug,
        );
        if (detail.question_type === "mcq") {
          const options = detail.options ?? {};
          return {
            state: {
              ...state,
              step: "awaiting_mcq_answer",
              topicSlug,
              topicName: problem.topic_name ?? state.topicName,
              problemSlug: detail.slug,
              problemId: detail.id,
              problemName: detail.name,
              problemDifficulty: detail.difficulty,
              mcqOptions: options,
              lastResult: undefined,
              lastGuidance: undefined,
            },
            messages: [{
              text: `${detail.name} (${detail.difficulty})\n\n${detail.description}\n\n${practiceRulesLine({ problemDifficulty: detail.difficulty })}`,
              options: mcqOptions(options),
            }],
          };
        }
        const exampleText = (detail.examples ?? [])
          .map((ex, i) => `Example ${i + 1}:\n  Input: ${ex.input || "(none)"}\n  Output: ${ex.output}`)
          .join("\n");
        return {
          state: {
            ...state,
            step: "awaiting_code",
            topicSlug,
            topicName: problem.topic_name ?? state.topicName,
            problemSlug: detail.slug,
            problemId: detail.id,
            problemName: detail.name,
            problemDifficulty: detail.difficulty,
            starterCode: detail.starter_code,
            lastResult: undefined,
            lastGuidance: undefined,
            failedRuns: 0,
          },
          messages: [{
            text: `${detail.name} (${detail.difficulty})\n\n${detail.description}\n\nInput: ${detail.input_format}\nOutput: ${detail.output_format}\nConstraints: ${detail.constraints}\n\n${exampleText}\n\nWrite your ${detail.language} solution below, then Run or Submit.\n\n${practiceRulesLine({ problemDifficulty: detail.difficulty })}\n${tutorLine(practiceLevel({ problemDifficulty: detail.difficulty }))}`,
            options: [HINT_OPTION],
          }],
        };
      } catch (error) {
        return { state, messages: [{ text: `Could not load that problem: ${(error as Error).message}`, options: problemOptions(state.problems) }] };
      }
    }

    case "awaiting_code": {
      // The tutor explains at the learner's level: Hard and Professional get
      // a question back, not the fix (the server cuts the reply to the level).
      if (command === "explain_error") {
        if (!state.lastResult) return { state, messages: [{ text: "Run or submit your code first, then I can explain any error.", options: [HINT_OPTION] }] };
        return askCodingTutor(state, "question", "Explain the error in my last run: what does it mean, and where should I look?");
      }
      if (!trimmed) return { state, messages: [{ text: "Use Run or Submit to try your code, or ask me a question.", options: [HINT_OPTION] }] };
      // Anything typed while coding is a question for the tutor.
      return askCodingTutor(state, "question", trimmed);
    }

    case "awaiting_mcq_answer": {
      const options = state.mcqOptions ?? {};
      // Accepts a bare key ("B"), "option B", or "B." -- matches the values
      // the option buttons send, and forgives a learner typing one by hand.
      const match = /^(?:option\s*)?([a-z0-9]+)\.?$/i.exec(trimmed);
      const selectedKey = match ? Object.keys(options).find((key) => key.toLowerCase() === match[1].toLowerCase()) : undefined;
      if (!selectedKey || !state.sessionToken || !state.problemId) {
        return { state, messages: [{ text: "Pick an option from the list.", options: mcqOptions(options) }] };
      }
      try {
        const result = await submitMcqAnswer(state.sessionToken, state.problemId, selectedKey, state.proctorSessionId);
        const feedback = [
          result.isCorrect ? "Correct!" : "Not quite.",
          !result.isCorrect ? `Correct answer: ${result.correctKey}. ${options[result.correctKey] ?? ""}` : "",
          result.explanation,
        ].filter(Boolean).join("\n\n");
        const problems = result.isCorrect ? withSolved(state) : state.problems;
        const levelUp = result.isCorrect ? await levelUpMessage(problems) : null;
        return {
          state: { ...state, problems, step: "awaiting_problem" },
          messages: [
            { text: feedback, options: levelUp ? undefined : afterProblemOptions({ ...state, problems }) },
            ...(levelUp ? [levelUp] : []),
          ],
        };
      } catch (error) {
        const refusal = proctoringRefusal(error);
        if (refusal) return { state, messages: [{ text: refusal === "camera" ? CAMERA_NEEDED : PROCTOR_ENDED, options: mcqOptions(options) }] };
        return { state, messages: [{ text: `Could not submit your answer: ${(error as Error).message}`, options: mcqOptions(options) }] };
      }
    }
  }
}

/** Opens a problem picked in the problem list, in this chat. */
export async function openCodeForgeProblem(
  state: CodeForgeFlowState,
  target: { courseSlug: string; technologySlug: string; technologyName: string; problem: ProblemSummary; problems?: ProblemSummary[] },
): Promise<CodeForgeResult> {
  const next: CodeForgeFlowState = {
    ...state,
    step: "awaiting_problem",
    courseSlug: target.courseSlug,
    courseRole: currentRole(),
    technologySlug: target.technologySlug,
    technologyName: target.technologyName,
    // The list's open problems, so "Next problem" can follow on from this one.
    problems: target.problems?.length ? target.problems : [target.problem],
  };
  return handleCodeForgeText(next, target.problem.slug);
}
