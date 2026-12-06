import { gatewayInvokeUrl, invokeAgent } from "./gatewayClient";

const INVOKE_URL = gatewayInvokeUrl(import.meta.env.VITE_CODEFORGE_AGENT_NAME, "codeforge_agent");

function invoke<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return invokeAgent<T>(INVOKE_URL, action, payload);
}

export async function checkCodeForgeHealth(): Promise<boolean> {
  try {
    const result = await invoke<{ status: string }>("health");
    return result.status === "ok";
  } catch {
    return false;
  }
}

export interface Student {
  id: number;
  display_name: string;
  email: string;
  bio: string | null;
  timezone: string;
  is_active: boolean;
}

export interface EnsureSessionResult {
  student: Student;
  sessionToken: string;
  expiresAt: string;
}

export function ensureSession(name: string, email: string) {
  return invoke<EnsureSessionResult>("ensure_session", { name, email });
}

export interface Course {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  technology_count: number;
}

export function listCourses(sessionToken: string) {
  return invoke<{ courses: Course[] }>("list_courses", { sessionToken });
}

export interface Technology {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  topic_count: number;
}

export function listTechnologies(sessionToken: string, course_slug: string) {
  return invoke<{ course: Course; technologies: Technology[] }>("list_technologies", { sessionToken, course_slug });
}

export interface Topic {
  id: number;
  name: string;
  slug: string;
  description: string;
  problem_count: number;
  progress: string;
  sequence: number;
  /** Easy, Medium or Hard: every problem in the topic shares it. */
  difficulty?: string | null;
}

export function listTopics(sessionToken: string, course_slug: string, technology_slug: string) {
  return invoke<{ course: Course; technology: Technology; topics: Topic[] }>("list_topics", {
    sessionToken,
    course_slug,
    technology_slug,
  });
}

export interface ProblemSummary {
  id: number;
  name: string;
  slug: string;
  description: string;
  difficulty: "Easy" | "Medium" | "Hard";
  language: string;
  question_type: "code" | "mcq";
  max_score: number;
  progress: string;
  best_score: number;
  attempts: number;
  sequence: number;
  /** Present in level lists, which span every topic of a technology. */
  topic_slug?: string;
  topic_name?: string;
}

/** Every problem at the learner's level in one technology, across its topics.
 * The coding agent takes the level from the learner's signed context. */
export function listLevelProblems(sessionToken: string, course_slug: string, technology_slug: string, difficulty: string) {
  return invoke<{ course: Course; technology: Technology; difficulty: "Easy" | "Medium" | "Hard"; problems: ProblemSummary[] }>("list_level_problems", {
    sessionToken,
    course_slug,
    technology_slug,
    difficulty,
  });
}

export function listProblems(sessionToken: string, course_slug: string, technology_slug: string, topic_slug: string) {
  return invoke<{ course: Course; technology: Technology; topic: Topic; problems: ProblemSummary[] }>("list_problems", {
    sessionToken,
    course_slug,
    technology_slug,
    topic_slug,
  });
}

export interface ProblemExample {
  input: string;
  output: string;
}

export interface PublicTest {
  id: number;
  input: string;
  expectedOutput: string;
  sequence: number;
}

export interface ProblemDetail extends ProblemSummary {
  // Present only when question_type is "code"; absent for "mcq" (see options below).
  input_format?: string;
  output_format?: string;
  constraints?: string;
  examples?: ProblemExample[];
  starter_code?: string;
  judge0_language_id?: number;
  public_tests?: PublicTest[];
  // Present only when question_type is "mcq" -- option key -> option text.
  // Never includes the correct key or an explanation; those only come back
  // from submitMcqAnswer, after the student has actually answered.
  options?: Record<string, string>;
}

export function getProblem(
  sessionToken: string,
  course_slug: string,
  technology_slug: string,
  topic_slug: string,
  problem_slug: string,
) {
  return invoke<{ course: Course; technology: Technology; topic: Topic; problem: ProblemDetail }>("get_problem", {
    sessionToken,
    course_slug,
    technology_slug,
    topic_slug,
    problem_slug,
  });
}

export interface EvaluationTest {
  sequence: number;
  label: string;
  hidden: boolean;
  passed: boolean;
  status: string;
  input: string | null;
  expectedOutput: string | null;
  actualOutput: string | null;
  stderr: string | null;
  compileOutput: string | null;
  message: string | null;
  time: number | null;
  memory: number | null;
}

export interface EvaluationResult {
  submissionId: number;
  mode: "run" | "submit";
  status: string;
  score: number;
  passedTests: number;
  totalTests: number;
  tests: EvaluationTest[];
}

/** The camera-proctored session watching this call (Hard/Professional
 * practice and every assessment); the gateway checks it is the learner's own. */
function watched(proctorSessionId?: string): { proctor_session_id?: string } {
  return proctorSessionId ? { proctor_session_id: proctorSessionId } : {};
}

export function runProblem(sessionToken: string, problem_id: number, sourceCode: string, proctorSessionId?: string) {
  return invoke<EvaluationResult>("run_problem", { sessionToken, problem_id, sourceCode, ...watched(proctorSessionId) });
}

export function submitProblem(sessionToken: string, problem_id: number, sourceCode: string, proctorSessionId?: string) {
  return invoke<EvaluationResult>("submit_problem", { sessionToken, problem_id, sourceCode, ...watched(proctorSessionId) });
}

export interface McqAnswerResult {
  submissionId: number;
  mode: "submit";
  status: string;
  score: number;
  isCorrect: boolean;
  correctKey: string;
  explanation: string;
}

export function submitMcqAnswer(sessionToken: string, problem_id: number, selectedKey: string, proctorSessionId?: string) {
  return invoke<McqAnswerResult>("submit_mcq_answer", { sessionToken, problem_id, selectedKey, ...watched(proctorSessionId) });
}

export interface TutorGuidance {
  source: "ai" | "guided";
  errorCategory: string;
  explanation: string;
  workflow: string[];
  nextAction: string;
  fullSolutionAllowed: false;
}

export function askTutor(sessionToken: string, problem_id: number, submissionId: number, hintLevel = 2) {
  return invoke<{ guidance: TutorGuidance }>("tutor", { sessionToken, problem_id, submissionId, hintLevel });
}

/** One reply of the level-aware AI tutor, already cut to what the learner's
 * level may see (Beginner: a small fix; Hard: the line, no fix; ...). */
export interface TutorReply {
  source: "ai" | "guided";
  hintLevel: 1 | 2 | 3 | 4;
  hintName: "Understand" | "Approach" | "Steps" | "Pinpoint";
  message: string;
  steps: string[];
  checkQuestion: string;
  focusLine: number | null;
  code: string | null;
  fullSolutionAllowed: false;
}

export interface TutorPolicyView {
  level: "beginner" | "medium" | "hard" | "professional";
  maxHint: number;
  ladder: number[];
  hintNames: Record<string, string>;
  codeAllowed: boolean;
  stepsAllowed: boolean;
  offerHintAfterFailures: number | null;
  dailyReplyLimit: number;
  hintsGiven: number;
  repliesLeftToday: number;
  nextHint: { available: boolean; needsRun: boolean; level: number | null };
}

export interface TutorChatResult {
  reply: TutorReply;
  atLimit: boolean;
  policy: TutorPolicyView;
}

/** The next hint ("hint") or an answer to the learner's own question. */
export function tutorChat(sessionToken: string, problem_id: number, kind: "hint" | "question", question?: string, sourceCode?: string) {
  return invoke<TutorChatResult>("tutor_chat", {
    sessionToken, problem_id, kind,
    ...(question ? { question } : {}),
    ...(sourceCode !== undefined ? { sourceCode } : {}),
  });
}

export function tutorHistory(sessionToken: string, problem_id: number) {
  return invoke<{ messages: { role: "student" | "tutor"; kind: string; hintLevel: number | null; content: Record<string, unknown>; createdAt: string | null }[]; policy: TutorPolicyView }>(
    "tutor_history", { sessionToken, problem_id });
}

export function getDashboard(sessionToken: string) {
  return invoke<Record<string, any>>("dashboard", { sessionToken });
}

export interface Judge0Language {
  id: number;
  name: string;
}

export function listLanguages() {
  return invoke<{ languages: Judge0Language[] }>("list_languages");
}

export interface PlaygroundResult {
  status: { id: number; description: string };
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  message: string | null;
  time: string | null;
  memory: number | null;
}

export function runPlayground(languageId: number, sourceCode: string, stdin = "") {
  return invoke<PlaygroundResult>("run_playground", { languageId, sourceCode, stdin });
}

export interface ProblemSetLanguage {
  slug: string;
  name: string;
  course_slug: string;
  counts: Record<"Easy" | "Medium" | "Hard", { total: number; solved: number }>;
}

export interface ProblemSetItem extends ProblemSummary {
  number: number;
  topic_slug: string;
  topic_name: string;
  /** Above the learner's level: shown, but it opens only once they reach it. */
  locked: boolean;
}

export interface ProblemSet {
  level: "Easy" | "Medium" | "Hard";
  level_name: string;
  languages: ProblemSetLanguage[];
  technology_slug: string | null;
  course_slug: string | null;
  problems: ProblemSetItem[];
}

/** The LeetCode-style list: every language, and every problem of one of
 * them with its difficulty and status; levels above the learner's locked. */
export function getProblemSet(sessionToken: string, technology_slug?: string, course_slug?: string) {
  return invoke<ProblemSet>("problem_set", {
    sessionToken, ...(technology_slug ? { technology_slug } : {}), ...(course_slug ? { course_slug } : {}),
  });
}

export interface AssessmentItem {
  position: number;
  kind: "hard" | "expert" | "real_world";
  best_score: number;
  attempts: number;
  problem_id: number;
  name: string;
  slug: string;
  difficulty: string;
  /** "mcq" for HTML/CSS assessment questions (answered once). */
  question_type?: "code" | "mcq";
}

export interface Assessment {
  id: number;
  /** "terminated": ended by proctoring (too many warnings), never a pass. */
  status: "in_progress" | "submitted" | "expired" | "terminated";
  technology: string;
  started_at: string | null;
  deadline_at: string | null;
  finished_at: string | null;
  score: number | null;
  passed: boolean | null;
  items: AssessmentItem[];
}

export interface AssessmentOverview {
  technology: { slug: string; name: string };
  available: boolean;
  eligible: boolean;
  minutes: number;
  pass_mark: number;
  passed: number;
  active: Assessment | null;
  attempts: Assessment[];
}

export interface AssessmentProblem extends ProblemDetail {
  kind: AssessmentItem["kind"];
  position: number;
}

export const ASSESSMENT_KIND_LABELS: Record<AssessmentItem["kind"], string> = {
  hard: "Hard problem", expert: "Expert problem", real_world: "Real-world task",
};

export function getAssessmentOverview(sessionToken: string, technology_slug: string) {
  return invoke<AssessmentOverview>("assessment_overview", { sessionToken, technology_slug });
}

export function startAssessment(sessionToken: string, technology_slug: string) {
  return invoke<{ assessment: Assessment }>("start_assessment", { sessionToken, technology_slug });
}

export function getAssessmentProblem(sessionToken: string, assessment_id: number, position: number, proctorSessionId?: string) {
  return invoke<{ problem: AssessmentProblem }>("assessment_problem", { sessionToken, assessment_id, position, ...watched(proctorSessionId) });
}

export function finishAssessment(sessionToken: string, assessment_id: number, proctorSessionId?: string) {
  return invoke<{ assessment: Assessment }>("finish_assessment", { sessionToken, assessment_id, ...watched(proctorSessionId) });
}
