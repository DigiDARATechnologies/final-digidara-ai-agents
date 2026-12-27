import type { ChatOption, User } from "../types";
import {
  analyzeMockInterviewResume, answerMockInterviewClosingQuestion, clarifyMockInterviewQuestion, endMockInterview, ensureMockInterviewSession, exitMockInterview, getActiveMockInterview, startMockInterview, submitMockInterviewAnswer,
  type MockInterviewAnswerResult, type MockInterviewExit, type MockInterviewQuestion, type MockInterviewResumeContext, type MockInterviewSummary,
} from "./mockInterviewApi";
import { beginnerToAdvanced, displayRole, learnerGoal } from "./learnerContext";
import { levelDifficulty, takeAssessmentLaunch, type AssessmentLaunch } from "./proctoring";

export type MockInterviewStep = "choose_round" | "choose_mode" | "choose_role" | "awaiting_role" | "awaiting_role_skills" | "awaiting_subject" | "awaiting_resume" | "choose_difficulty" | "choose_question_count" | "awaiting_confirmation" | "awaiting_greeting" | "awaiting_introduction" | "in_interview" | "awaiting_interview_close" | "report_pending" | "completed" | "error";
export type MockInterviewConversationIntent =
  | "greeting"
  | "introduction"
  | "awaiting_answer"
  | "interview_answer"
  | "repeat_question"
  | "doubt"
  | "clarification"
  | "hint"
  | "thinking_time"
  | "confirm_continue"
  | "skip_question"
  | "reveal_and_advance"
  | "repeat_previous_feedback"
  | "closing"
  | "completed";
export interface MockInterviewFlowState {
  step: MockInterviewStep;
  previousStep?: MockInterviewStep;
  sessionToken?: string;
  roundType?: "technical" | "hr";
  interviewMode?: "course" | "custom_topic" | "role" | "weak_topic_practice";
  subject?: string;
  topics?: string[];
  roleName?: string;
  customRoleSkills?: string[];
  /** Explicit custom-role card flows ask the learner to supply skills. Roles
   * entered as natural-language requests use the backend's existing role inference. */
  roleSkillsRequired?: boolean;
  resumeName?: string;
  resumeContext?: MockInterviewResumeContext;
  difficulty?: "beginner" | "intermediate" | "advanced";
  questionCount?: 5 | 10 | 15;
  interviewId?: number;
  question?: string;
  conversationalFlow?: boolean;
  conversationTransition?: string;
  conversationSpeech?: string;
  candidateName?: string;
  introSkipped?: boolean;
  introSkippedConfirmPending?: boolean;
  closingQuestionCount?: number;
  questionOrder?: number;
  realQuestionIndex?: number;
  totalQuestions?: number;
  currentIntent?: MockInterviewConversationIntent;
  awaitingCandidateAnswer?: boolean;
  awaitingClarificationConfirmation?: boolean;
  lastAgentMessage?: string;
  agentTurnCount?: number;
  conversationContext?: string[];
  clarificationHistory?: Array<{ role: "candidate" | "interviewer"; text: string }>;
  pendingReveal?: { questionOrder: number; text: string };
  lastEvaluationFeedback?: { question: string; feedback: string; idealAnswer?: string };
  summary?: MockInterviewSummary;
  error?: string;
  /** An assessment link's attempt: the interview is proctored with its settings. */
  proctorSessionId?: string;
  assessmentTitle?: string;
  /** True only after the candidate confirms the displayed interview setup. */
  configurationConfirmed?: boolean;
}
export interface MockInterviewMessage { text: string; options?: ChatOption[]; }
export interface MockInterviewFlowResult { state: MockInterviewFlowState; messages: MockInterviewMessage[]; }
export interface MockInterviewAnswerTiming { timeTakenSec: number; timedOut?: boolean; }

export const createInitialMockInterviewState = (): MockInterviewFlowState => ({ step: "choose_round" });
export const FINALIZE_REVEAL_ACTION = "__finalize_reveal__";

const roundOptions: ChatOption[] = [
  { label: "Technical interview", value: "technical", description: "Practice a job role or technical topic." },
  { label: "Upload a resume", value: "resume_upload", description: "Build technical questions from skills in your resume." },
  { label: "HR interview", value: "hr", description: "Practice behavioural and situational questions." },
];
const modeOptions: ChatOption[] = [
  { label: "Suggested job role", value: "role", description: "Choose a listed role; the agent selects relevant skills." },
  { label: "Custom topics", value: "custom_topic", description: "Enter one or more topics to focus the interview." },
  { label: "Custom role + skills", value: "custom_role", description: "Enter a job role and the skills it requires." },
];
const roleOptions: ChatOption[] = [
  { label: "Python Fullstack Developer", value: "Python Fullstack Developer" },
  { label: "Data Analyst", value: "Data Analyst" },
  { label: "Digital Marketing Executive", value: "Digital Marketing Executive" },
  { label: "AI Engineer", value: "AI Engineer" },
  { label: "Prompt Engineer", value: "Prompt Engineer" },
];
const questionCountOptions: ChatOption[] = [
  { label: "5 questions", value: "5", description: "Focused practice session." },
  { label: "10 questions", value: "10", description: "Complete interview practice session." },
  { label: "15 questions", value: "15", description: "Extended interview practice session." },
];
const backOption: ChatOption = { label: "Back", value: "back_selection" };
const skipIntroductionOption: ChatOption = { label: "Skip introduction", value: "skip_introduction" };
const questionCountChoices = [...questionCountOptions, backOption];
const restartOption: ChatOption[] = [{ label: "Start another interview", value: "restart" }];
const exitOption: ChatOption[] = [{ label: "Exit interview", value: "exit_interview", description: "Stop now; unanswered questions will not be scored." }];

const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong.";


const SKILL_PREFIX = "skill:";
const MAX_SKILL_ROUNDS = 4;

/** The opening choices. With a target role, every round is built from it and
 * the learner's skills only: the role's technical round, one round per skill,
 * and the HR round for the role. */
function openingOptions(): ChatOption[] {
  const goal = learnerGoal();
  if (!goal) return roundOptions;
  const role = displayRole(goal.targetRole);
  const skills = goal.skills.map((skill) => skill.trim()).filter(Boolean);
  return [
    { label: `Technical interview for ${role}`, value: "profile_role",
      description: skills.length ? `Your target role · ${skills.slice(0, 4).join(", ")}` : "Your target role" },
    ...skills.slice(0, MAX_SKILL_ROUNDS).map((skill) => ({
      label: `${displayRole(skill)} interview`, value: `${SKILL_PREFIX}${skill}`, description: `One of your skills, as asked for ${role} roles`,
    })),
    { label: "Custom technical interview", value: "technical", description: "Choose custom topics or a custom role with skills." },
    { label: "Upload a resume", value: "resume_upload", description: "Build technical questions from skills in your resume." },
    { label: `HR interview for ${role}`, value: "hr", description: "Behavioural and situational questions for your target role." },
  ];
}

/** Every interview runs at the learner's Job Readiness level: no choice is shown. */
function learnerDifficulty(): "beginner" | "intermediate" | "advanced" {
  return beginnerToAdvanced("mock_interview_agent");
}

const HOW_MANY = "How many questions would you like?";
const RESUME_UPLOAD_PROMPT = "Attach your resume as a text-based PDF, DOCX, or TXT file up to 5 MB, then press Send. I’ll use its skills, projects, work experience, and internships to build the interview.";
export const MOCK_INTERVIEW_OPENING_PROMPT = "Before we begin, could you briefly introduce yourself? This is a warm-up and will not count toward your score or question total.";
export const MOCK_INTERVIEW_CLOSING_PROMPT = "That was my last question. Do you have any questions or doubts? Reply when you’re ready, or choose View score and feedback to see your report.";
export function mockInterviewGreetingPrompt(state: Pick<MockInterviewFlowState, "candidateName" | "roundType" | "roleName" | "subject" | "topics">): string {
  const firstName = state.candidateName?.trim().split(/\s+/)[0];
  const focus = state.roundType === "hr"
    ? "HR"
    : state.roleName || state.topics?.[0] || state.subject || "Technical";
  return `Hello${firstName ? ` ${firstName}` : ""}! Welcome to your ${focus} mock interview. How are you doing today?`;
}
export function mockInterviewOpeningPrompt(name?: string, afterGreeting = false): string {
  if (afterGreeting) {
    return "That's great! Before we begin, could you briefly introduce yourself? This is a warm-up and will not count toward your score or question total.";
  }
  const firstName = name?.trim().split(/\s+/)[0];
  return `Hi${firstName ? ` ${firstName}` : ""}, thanks for joining. I’m your interviewer. ${MOCK_INTERVIEW_OPENING_PROMPT}`;
}
const NEXT_QUESTION_TRANSITIONS = [
  "Thanks for your answer. Let’s move on to the next question.",
  "Thank you. Here’s the next question.",
  "Thanks, I appreciate your response. Let’s continue.",
  "Understood. Let’s move to the next question.",
];
const SHOW_FEEDBACK_OPTION: ChatOption = { label: "View score and feedback", value: "show_feedback" };

function parseCustomItems(raw: string): string[] {
  const items = raw.split(/[,;\n]+/).map((item) => item.trim().replace(/^and\s+/i, "")).filter(Boolean);
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Role choices with the learner's target role first. */
function roleChoices(): ChatOption[] {
  const goal = learnerGoal();
  if (!goal) return roleOptions;
  const role = displayRole(goal.targetRole);
  const others = roleOptions.filter((option) => option.value.toLowerCase() !== role.toLowerCase());
  return [{ label: `${role} (your target role)`, value: role }, ...others];
}

const startInterviewOption: ChatOption = { label: "Start interview", value: "start_configured_interview" };
const editInterviewOption: ChatOption = { label: "Edit settings", value: "edit_configuration" };

type SetupPatch = Partial<Pick<MockInterviewFlowState, "roundType" | "interviewMode" | "roleName" | "questionCount" | "subject" | "topics" | "customRoleSkills" | "roleSkillsRequired">>;
interface SetupParse { patch: SetupPatch; issue?: string; recognized: boolean; }

const JOB_TITLE_TERMS = /\b(engineer|developer|scientist|analyst|architect|designer|administrator|consultant|specialist|technician|researcher|tester|programmer|technologist|accountant|nurse|doctor|teacher|manager)\b/i;
const KNOWN_INTERVIEW_SKILLS = new Set([
  "python", "sql", "java", "javascript", "typescript", "react", "node.js", "excel",
  "machine learning", "data science", "cloud computing", "cybersecurity", "autocad",
]);

function extractRoleCandidate(normalized: string): string | undefined {
  const roleMatch = normalized.match(
    /\b(?:for|as|want|need)\s+(?:a|an|the)?\s*([a-z][a-z0-9+#./ -]{1,80}?)(?=\s+(?:technical\s+)?interview\b|\s+(?:job\s+)?role\b|\s+with\s+(?:beginner|intermediate|advanced)\b|\s+\d+\s+questions?\b|[.!?,]|$)/,
  ) ?? normalized.match(
    /^(?:a|an|the)?\s*([a-z][a-z0-9+#./ -]{1,80}?)(?=\s+(?:technical\s+)?interview\b|\s+(?:job\s+)?role\b|\s+with\s+(?:beginner|intermediate|advanced)\b|\s+\d+\s+questions?\b|[.!?,]|$)/,
  );
  const candidate = roleMatch?.[1]
    ?.trim()
    .replace(/^(?:(?:i\s+)?(?:want|need|would\s+like)\s+)?(?:a|an|the)\s+/i, "")
    .replace(/\s+(?:technical\s+)?interview\b.*$/i, "")
    .replace(/\s+(?:job\s+)?role\b.*$/i, "")
    .replace(/\s+(?:with|at)\s+.*$/i, "")
    .replace(/[.!?,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return candidate && candidate.length <= 80 ? candidate : undefined;
}

/** A deliberately small local parser for explicit setup values. It never calls
 * an LLM and does not guess when the candidate's wording is ambiguous. */
function parseSetupText(text: string, currentStep?: MockInterviewStep): SetupParse {
  const normalized = text.toLocaleLowerCase().replace(/[’']/g, "'");
  const patch: SetupPatch = {};
  let recognized = false;
  if (/\bhr\b|human\s+resources|behavio[u]?ral\s+interview/.test(normalized)) {
    patch.roundType = "hr";
    patch.interviewMode = "course";
    recognized = true;
  } else if (/\btechnical\b|\btech(?:nical)?\s+interview\b/.test(normalized)) {
    patch.roundType = "technical";
    recognized = true;
  }

  const numberWords: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20 };
  let issue: string | undefined;
  const countMatch = normalized.match(/\b(\d+|five|ten|fifteen|twenty)\s+questions?\b/);
  if (countMatch) {
    const count = Number(countMatch[1]) || numberWords[countMatch[1]];
    recognized = true;
    if (count === 5 || count === 10 || count === 15) patch.questionCount = count as 5 | 10 | 15;
    else issue = "This interview currently supports 5, 10, or 15 questions. Please choose one of those counts.";
  } else if (/\b(some|a few|many)\s+questions?\b/.test(normalized)) {
    recognized = true;
    issue = "How many questions would you like? Choose 5, 10, or 15.";
  }

  const goal = learnerGoal();
  const knownRoles = [...roleOptions, ...(goal?.targetRole ? [{ label: "", value: displayRole(goal.targetRole) }] : [])];
  const selectedRole = knownRoles.find((option) => normalized.includes(option.value.toLocaleLowerCase()));
  if (selectedRole) {
    patch.roleName = selectedRole.value;
    patch.roleSkillsRequired = false;
    if (patch.roundType !== "hr") {
      patch.roundType = "technical";
      patch.interviewMode = "role";
    }
    recognized = true;
  } else {
    const bareSkillRequest = normalized
      .replace(/^(?:i\s+)?(?:want|need|would\s+like|let's\s+have|lets\s+have)\s+/, "")
      .replace(/^(?:a|an|the)\s+/, "")
      .replace(/\s+(?:technical\s+)?interview$/, "")
      .trim();
    const profileSkill = currentStep !== "awaiting_subject"
      ? goal?.skills.find((skill) => skill.trim().toLocaleLowerCase() === bareSkillRequest)
      : undefined;
    if (profileSkill) {
      if (patch.roundType !== "hr") {
        patch.roundType = "technical";
        patch.interviewMode = "custom_topic";
        patch.subject = profileSkill.trim();
      }
      recognized = true;
    }
    const hrRoleTail = patch.roundType === "hr"
      ? normalized.match(/\b(?:hr|human\s+resources|behavio[u]?ral)\s+interview\s+for\s+(.+)$/)?.[1]
      : undefined;
    const hrRole = hrRoleTail ? extractRoleCandidate(`for ${hrRoleTail}`) : undefined;
    const candidateRole = profileSkill ? undefined : hrRole ?? extractRoleCandidate(normalized);
    if (candidateRole && JOB_TITLE_TERMS.test(candidateRole)) {
      if (/^(?:developer|engineer|software developer)$/i.test(candidateRole)) {
        issue = "Which specific developer or engineering job role do you mean? For example, Python Fullstack Developer or AI Engineer.";
        if (patch.roundType !== "hr") patch.roundType = "technical";
        recognized = true;
      } else {
        patch.roleName = displayRole(candidateRole);
        patch.roleSkillsRequired = false;
        if (patch.roundType !== "hr") {
          patch.roundType = "technical";
          patch.interviewMode = "role";
        }
      }
      recognized = true;
    } else if (candidateRole && /\b(?:technical\s+)?interview\b/.test(normalized)
      && (goal?.skills.some((skill) => skill.trim().toLocaleLowerCase() === candidateRole.toLocaleLowerCase())
        || KNOWN_INTERVIEW_SKILLS.has(candidateRole.toLocaleLowerCase()))) {
      if (patch.roundType !== "hr") {
        patch.roundType = "technical";
        patch.interviewMode = "custom_topic";
        patch.subject = goal?.skills.find((skill) => skill.trim().toLocaleLowerCase() === candidateRole.toLocaleLowerCase())?.trim()
          || displayRole(candidateRole);
      }
      recognized = true;
    } else if (/\b(?:developer|engineer)\s+interview\b/.test(normalized)) {
      recognized = true;
      issue = "Which developer or engineering role do you mean? For example, Python Fullstack Developer or AI Engineer.";
    }
  }

  return { patch, recognized, issue };
}

function isResumeSetupRequest(value: string): boolean {
  return /\bresume(?:[- ]based)?\s+interview\b/.test(value)
    || /\binterview\s+(?:based\s+)?on\s+(?:my\s+)?resume\b/.test(value)
    || /\b(?:upload|use|analy[sz]e)\s+(?:my\s+)?resume\b/.test(value)
    || /^\s*resume(?:\s+resume)+\s*$/.test(value);
}

function setupSummary(state: MockInterviewFlowState): string {
  const focus = state.roundType === "hr" ? `HR interview${state.roleName ? ` for ${state.roleName}` : ""}` : state.interviewMode === "custom_topic"
    ? `Technical interview · topics: ${(state.topics?.length ? state.topics : state.subject ? [state.subject] : []).join(", ")}`
    : `Technical interview · role: ${state.roleName || "not set"}${state.customRoleSkills?.length ? ` · skills: ${state.customRoleSkills.join(", ")}` : ""}`;
  return `Your interview is ready:\n\n- ${focus}\n- Difficulty: ${state.difficulty}\n- Questions: ${state.questionCount}\n\nShall we start?`;
}

/** Shared continuation used by card selections and parsed text values. */
function continueConfiguration(state: MockInterviewFlowState): MockInterviewFlowResult {
  // Mock Interview difficulty is controlled by the learner's Job Readiness
  // level. Never ask for or preserve a separate interview difficulty choice.
  state = { ...state, difficulty: learnerDifficulty() };
  if (!state.roundType) return { state: { ...state, step: "choose_round" }, messages: [{ text: "Which interview would you like?", options: openingOptions() }] };
  if (state.roundType === "technical") {
    if (!state.interviewMode) return { state: { ...state, step: "choose_mode" }, messages: [{ text: "Would you like a suggested job role, custom topics, or a custom role and skills?", options: [...modeOptions, backOption] }] };
    if (state.interviewMode === "custom_topic" && !state.subject) return { state: { ...state, step: "awaiting_subject" }, messages: [{ text: "Which technical topics should the interview cover? Enter up to 10 topics, separated by commas or new lines.", options: [backOption] }] };
    if (state.interviewMode === "role" && !state.roleName) return { state: { ...state, step: "choose_role" }, messages: [{ text: "Choose a suggested job role or enter a custom role.", options: [...roleChoices(), { label: "Custom role + skills", value: "custom_role" }, backOption] }] };
    if (state.interviewMode === "role" && state.roleName && state.roleSkillsRequired && !state.customRoleSkills?.length) return { state: { ...state, step: "awaiting_role_skills" }, messages: [{ text: `What skills should the ${state.roleName} interview cover? Enter 1–10 skills, separated by commas or new lines.`, options: [backOption] }] };
  }
  if (!state.questionCount) return { state: { ...state, step: "choose_question_count" }, messages: [{ text: HOW_MANY, options: questionCountChoices }] };
  return { state: { ...state, step: "awaiting_confirmation", configurationConfirmed: false }, messages: [{ text: setupSummary(state), options: [startInterviewOption, editInterviewOption] }] };
}


function questionMessage(question: string, order: number, total?: number, realIndex?: number, transition?: string): MockInterviewMessage {
  const heading = `Question ${realIndex ?? order}${total ? ` of ${total}` : ""}`;
  return { text: `${transition ? `${transition}\n\n` : ""}${heading}:\n\n${question}`, options: exitOption };
}

async function begin(state: MockInterviewFlowState, difficulty: "beginner" | "intermediate" | "advanced", questionCount: 5 | 10 | 15 = 10, closedPrevious = false): Promise<MockInterviewFlowResult> {
  try {
    const q: MockInterviewQuestion = await startMockInterview(state.sessionToken!, {
      round_type: state.roundType!,
      interview_mode: state.roundType === "hr" ? "course" : state.interviewMode === "role" ? "role" : "custom_topic",
      ...(state.interviewMode === "role" ? { role_name: state.roleName } : { subject: state.subject }),
      ...(state.interviewMode === "role" && state.customRoleSkills?.length
        ? { resolved_subjects: state.customRoleSkills }
        : state.interviewMode === "custom_topic" && state.topics?.length
          ? { resolved_subjects: state.topics }
          : {}),
      ...(state.resumeContext ? { resume_context: state.resumeContext } : {}),
      difficulty,
      num_questions: questionCount,
    });
    const next: MockInterviewFlowState = {
      ...state, step: "in_interview", difficulty: q.difficulty ?? difficulty,
      roundType: q.round_type === "hr" ? "hr" : state.roundType,
      interviewMode: q.interview_mode ?? state.interviewMode,
      roleName: q.role_name ?? state.roleName,
      interviewId: q.interview_id,
      question: q.question, questionOrder: q.question_order,
      realQuestionIndex: q.real_question_index ?? q.question_order,
      totalQuestions: q.total_questions,
      questionCount,
      conversationalFlow: true,
      currentIntent: "awaiting_answer",
      awaitingCandidateAnswer: true,
      awaitingClarificationConfirmation: false,
      lastAgentMessage: q.question,
      agentTurnCount: 1,
      conversationTransition: !q.resumed_existing
        ? state.introSkipped
          ? "No problem. Let’s begin with the first question."
          : "Thank you for introducing yourself. Let’s begin with the first question."
        : undefined,
      error: undefined,
    };
    if (q.resumed_existing && q.awaiting_report) {
      // Every answer of the previous interview is in; only its report failed.
      // Finish it now instead of showing its last question again.
      const done = await finish(next);
      if (!closedPrevious && done.state.step !== "completed" && done.state.step !== "report_pending" && /not ready to complete/i.test(done.state.error ?? "")) {
        // That report can never be made, and it must not block the learner: close
        // the old interview (its answers stay scored) and start the one they asked for.
        const exited = await exitMockInterview(state.sessionToken!, q.interview_id, q.question_order).catch(() => null);
        if (exited) {
          const fresh = await begin(state, difficulty, questionCount, true);
          return { ...fresh, messages: [{ text: `Your previous interview could not be continued, so it was closed. ${exitScoreText(exited, q.total_questions)}` }, ...fresh.messages] };
        }
      }
      return {
        ...done,
        messages: [{
          text: done.state.step === "report_pending"
            ? "Your previous interview's saved answers are ready to review. The full report is still generating; retry it below."
            : "Your previous interview was finished. Here is the report; you can start a new interview after it.",
        }, ...done.messages],
      };
    }
    const question = questionMessage(q.question, q.question_order, q.total_questions, next.realQuestionIndex, next.conversationTransition);
    return {
      state: next,
      messages: q.resumed_existing
        ? [{ text: "Resuming your interview in progress." }, question]
        : [question],
    };
  } catch (error) {
    return { state: { ...state, step: "choose_question_count", error: errorText(error) }, messages: [{ text: `I couldn't start the interview: ${errorText(error)}. ${HOW_MANY}`, options: questionCountChoices }] };
  }
}

/** Confirmation is the only manual setup path into the existing start flow. */
function confirmConfiguration(state: MockInterviewFlowState, user: User): Promise<MockInterviewFlowResult> | MockInterviewFlowResult {
  state = { ...state, difficulty: learnerDifficulty() };
  if (!state.roundType || !state.difficulty || !state.questionCount
    || (state.roundType === "technical" && (!state.interviewMode
      || (state.interviewMode === "role" && (!state.roleName
        || (state.roleSkillsRequired && !state.customRoleSkills?.length)))
      || (state.interviewMode === "custom_topic" && !state.subject)))) {
    return continueConfiguration(state);
  }
  const difficulty = learnerDifficulty();
  const questionCount = state.questionCount;
  const confirmed = { ...state, difficulty, configurationConfirmed: true, candidateName: state.candidateName || user.name, conversationalFlow: true };
  if (confirmed.proctorSessionId) {
    return begin(confirmed, difficulty, questionCount);
  }
  const greeting = mockInterviewGreetingPrompt(confirmed);
  return {
    state: {
      ...confirmed,
      step: "awaiting_greeting",
      previousStep: "awaiting_confirmation",
      introSkipped: false,
      currentIntent: "greeting",
      awaitingCandidateAnswer: false,
      awaitingClarificationConfirmation: false,
      lastAgentMessage: greeting,
    },
    messages: [{ text: greeting, options: [skipIntroductionOption] }],
  };
}

const SAVE_RETRY_MS = 1_500;
const VERDICT_LABEL: Record<string, string> = { correct: "Correct", partial: "Partly correct", wrong: "Incorrect" };

/** The score for the questions answered before an exit, one line each. */
export function exitScoreText(exited: MockInterviewExit, totalQuestions?: number): string {
  if (exited.score_unavailable) return "Your answers were saved, but they could not be scored right now.";
  const answered = exited.scorecard ?? [];
  if (!answered.length) return "No questions were answered, so there is no score.";
  const marks = Number(exited.total_marks ?? 0);
  const out = Number(exited.max_marks ?? answered.length);
  const lines = answered.map((item, index) => {
    const verdict = VERDICT_LABEL[item.verdict ?? ""] ?? "Not scored";
    return `**Q${index + 1}.** ${item.question ?? ""}\n${verdict}${item.verdict_reason ? ` - ${item.verdict_reason}` : ""}`;
  });
  const of = totalQuestions ? ` of ${totalQuestions}` : "";
  return [`**Your score: ${Number.isInteger(marks) ? marks : marks.toFixed(1)} / ${out}** (${answered.length}${of} questions answered; unanswered questions are not scored)`, ...lines].join("\n\n");
}

async function finish(state: MockInterviewFlowState): Promise<MockInterviewFlowResult> {
  try {
    const summary = await endMockInterview(state.sessionToken!, state.interviewId!);
    if (summary.provisional || summary.report_status === "provisional") {
      return {
        state: { ...state, step: "report_pending", summary, question: undefined, error: undefined },
        messages: [{
          text: summary.report_message || "Your saved answers are available in a provisional report. The full AI evaluation is still processing.",
          options: [{ label: "Retry full report", value: "retry_report" }],
        }],
      };
    }
    return {
      state: { ...state, step: "completed", summary, question: undefined, currentIntent: "completed", conversationSpeech: "Interview complete. Your scores and answer feedback are ready." },
      messages: [{ text: "Interview complete. Your scores and answer feedback are below. You can download your PDF report here.", options: restartOption }],
    };
  } catch (error) {
    const hasProvisional = Boolean(state.summary?.provisional);
    return {
      state: {
        ...state,
        step: hasProvisional ? "report_pending" : "in_interview",
        question: undefined,
        error: errorText(error),
      },
      messages: [{
        text: `Your answers are saved, but the full report is still processing: ${errorText(error)}`,
        options: hasProvisional
          ? [{ label: "Retry full report", value: "retry_report" }]
          : [{ label: "Retry final report", value: "retry_report" }, ...exitOption],
      }],
    };
  }
}

/** Runs an assessment link's interview at once, with the organization's
 * settings (the gateway applies them too, whatever is sent from here). */
async function beginAssessment(sessionToken: string, launch: AssessmentLaunch): Promise<MockInterviewFlowResult> {
  try {
    const active = await getActiveMockInterview(sessionToken);
    // Only one interview runs at a time: a practice interview left open is closed first.
    if (active.active && active.interview_id) await exitMockInterview(sessionToken, active.interview_id, active.question_order).catch(() => undefined);
  } catch { /* Nothing open. */ }
  const { config } = launch;
  const state: MockInterviewFlowState = {
    step: "choose_question_count", sessionToken,
    roundType: config.round_type,
    interviewMode: config.round_type === "hr" ? "course" : config.role_name ? "role" : "custom_topic",
    roleName: config.role_name || undefined,
    subject: config.subject || undefined,
    proctorSessionId: launch.sessionId,
    assessmentTitle: launch.title,
  };
  const result = await begin(state, levelDifficulty(config.level), config.num_questions);
  if (result.state.step !== "in_interview") {
    return { state: { ...result.state, step: "error" }, messages: [{ text: `I couldn't start the assessment "${launch.title}": ${result.state.error ?? "please try again"}. Open the assessment link again to retry.` }] };
  }
  return { state: result.state, messages: [{ text: `Assessment: **${launch.title}**. This interview is proctored. Good luck!` }, ...result.messages] };
}

export async function openMockInterviewChat(user: User): Promise<MockInterviewFlowResult> {
  const state = { ...createInitialMockInterviewState(), candidateName: user.name };
  const launch = takeAssessmentLaunch();
  try {
    const session = await ensureMockInterviewSession(user.id, user.name, user.email);
    if (launch) return beginAssessment(session.sessionToken, launch);
    try {
      const active = await getActiveMockInterview(session.sessionToken);
      if (active.active && active.question && active.interview_id) {
        const resumed: MockInterviewFlowState = {
          step: "in_interview", sessionToken: session.sessionToken,
          candidateName: user.name,
          roundType: active.round_type === "hr" ? "hr" : "technical",
          interviewMode: active.interview_mode ?? "course",
          roleName: active.role_name ?? undefined,
          difficulty: active.difficulty ?? "intermediate",
          interviewId: active.interview_id, question: active.question,
          questionOrder: active.question_order, realQuestionIndex: active.real_question_index ?? active.question_order,
          totalQuestions: active.total_questions,
          questionCount: active.total_questions === 5 || active.total_questions === 10 || active.total_questions === 15
            ? active.total_questions : undefined,
          conversationalFlow: true,
          currentIntent: "awaiting_answer",
          awaitingCandidateAnswer: true,
          awaitingClarificationConfirmation: false,
          lastAgentMessage: active.question,
        };
        return { state: resumed, messages: [
          { text: "You have an interview in progress. Let's continue where you left off." },
          questionMessage(active.question, active.question_order, active.total_questions, resumed.realQuestionIndex),
        ] };
      }
    } catch { /* Setup remains available if the optional resume check fails. */ }
    return {
      state: { ...state, sessionToken: session.sessionToken, candidateName: user.name },
      messages: [{
        text: learnerGoal()
          ? `Hi ${user.name.split(" ")[0]}! Ready to practise for your ${displayRole(learnerGoal()!.targetRole)} interview? Pick an option.`
          : `Hi ${user.name.split(" ")[0]}! Which mock interview would you like to practise?`,
        options: openingOptions(),
      }],
    };
  } catch (error) {
    return { state: { ...state, step: "error", error: errorText(error) }, messages: [{ text: `I couldn't start Mock Interview: ${errorText(error)}`, options: [{ label: "Try again", value: "retry" }] }] };
  }
}

export async function handleMockInterviewResume(state: MockInterviewFlowState, file: File): Promise<MockInterviewFlowResult> {
  if (state.step !== "awaiting_resume") {
    return { state, messages: [{ text: "Choose Upload a resume from the opening Mock Interview options before attaching a resume." }] };
  }
  if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
    return { state, messages: [{ text: "Upload a PDF, DOCX, or TXT resume." }] };
  }
  try {
    if (!state.sessionToken) throw new Error("Your Mock Interview session expired. Please start a new chat and try again.");
    const resumeContext = await analyzeMockInterviewResume(state.sessionToken, file);
    const skills = resumeContext.skills.slice(0, 10);
    if (!skills.length && !resumeContext.projects.length && !resumeContext.experience.length && !resumeContext.internships.length) {
      return { state, messages: [{ text: "I couldn't identify resume skills, projects, work experience, or internships. Add those sections and upload the resume again." }] };
    }
    const targetRole = String(resumeContext.target_role || learnerGoal()?.targetRole || "Resume-Based Technical Interview").trim().slice(0, 150);
    const focus = [
      skills.length ? `skills (${skills.join(", ")})` : "listed technical background",
      resumeContext.projects.length ? "projects" : "",
      resumeContext.experience.length ? "work experience" : "",
      resumeContext.internships.length ? "internships" : "",
    ].filter(Boolean).join(", ");
    const nextState: MockInterviewFlowState = {
        ...state, step: "choose_question_count", previousStep: "awaiting_resume", roleSkillsRequired: false,
        roundType: "technical", interviewMode: "role", roleName: targetRole,
        customRoleSkills: skills.length ? skills : ["resume experience"],
        resumeName: file.name, resumeContext, error: undefined,
      };
    const configured = continueConfiguration(nextState);
    return { ...configured, messages: [{ text: `I analyzed your resume. The interview will cover ${focus} for ${targetRole}, including questions about your own projects and experience where available.` }, ...configured.messages] };
  } catch (error) {
    return { state, messages: [{ text: `I couldn't read that resume: ${errorText(error)} Upload a PDF, DOCX, or TXT file and try again.` }] };
  }
}

export async function handleMockInterviewText(state: MockInterviewFlowState, user: User, rawText: string, timing?: MockInterviewAnswerTiming): Promise<MockInterviewFlowResult> {
  const text = rawText.trim();
  const value = text.toLowerCase();

  if (!state.sessionToken) return openMockInterviewChat(user);
  if (state.step === "awaiting_confirmation") {
    if (["start_configured_interview", "start interview", "start", "yes", "yes, start", "let's start", "lets start"].includes(value)) {
      return confirmConfiguration(state, user);
    }
    if (value === "edit_configuration" || value === "edit settings" || value === "change settings") {
      return { state: { ...state, step: "choose_round", configurationConfirmed: false }, messages: [{ text: "Tell me what you would like to change, or choose an interview type below.", options: openingOptions() }] };
    }
  }

  const setupSteps: MockInterviewStep[] = ["choose_round", "choose_mode", "choose_role", "awaiting_role", "awaiting_role_skills", "awaiting_subject", "choose_difficulty", "choose_question_count", "awaiting_confirmation"];
  if (setupSteps.includes(state.step) && isResumeSetupRequest(value)) {
    return {
      state: { ...state, roundType: "technical", interviewMode: "role", roleName: undefined, customRoleSkills: undefined, roleSkillsRequired: false, step: "awaiting_resume", previousStep: state.step },
      messages: [{ text: RESUME_UPLOAD_PROMPT, options: [backOption] }],
    };
  }

  if (setupSteps.includes(state.step)) {
    const parsed = parseSetupText(text, state.step);
    if (parsed.recognized) {
      if (state.step === "awaiting_role" && parsed.patch.roleName) parsed.patch.roleSkillsRequired = true;
        let next = { ...state, previousStep: state.step };
      if (parsed.patch.roundType && next.roundType && parsed.patch.roundType !== next.roundType) {
          next = { ...next, interviewMode: undefined, roleName: undefined, subject: undefined, topics: undefined, customRoleSkills: undefined, roleSkillsRequired: undefined };
      }
      if (parsed.patch.roleName && next.roleName && parsed.patch.roleName.toLocaleLowerCase() !== next.roleName.toLocaleLowerCase()) {
          next = { ...next, customRoleSkills: undefined, subject: undefined, topics: undefined };
      }
      next = { ...next, ...parsed.patch, configurationConfirmed: false, error: undefined };
      if (parsed.issue) {
        const issueOptions = /question|count/i.test(parsed.issue) ? questionCountChoices
          : /topic, or .*job role/i.test(parsed.issue) ? modeOptions
          : /developer.*engineering.*role|specific.*job role/i.test(parsed.issue) ? [...roleChoices(), { label: "Custom role + skills", value: "custom_role" }, backOption]
                : openingOptions();
        const issueStep = /question|count/i.test(parsed.issue) ? "choose_question_count" as const
          : /technical topic, or/i.test(parsed.issue) ? "choose_mode" as const
          : /developer.*engineering.*role|specific.*job role/i.test(parsed.issue) ? "choose_role" as const
            : next.step;
        return { state: { ...next, step: issueStep }, messages: [{ text: parsed.issue, options: issueOptions }] };
      }
      return continueConfiguration(next);
    }
  }

  if (state.step === "awaiting_interview_close") {
    if (
      value === "show_feedback"
      || value === "view score and feedback"
      || isPostInterviewReportRequest(text)
    ) {
      const completed = await finish(state);
      return { ...completed, messages: [{ text: "Thanks for wrapping up. Here are your scores and feedback." }, ...completed.messages] };
    }
    if (isConversationalRepeatRequest(text)) {
      const prompt = state.conversationSpeech || MOCK_INTERVIEW_CLOSING_PROMPT;
      return {
        state: { ...state, agentTurnCount: (state.agentTurnCount ?? 0) + 1, conversationSpeech: prompt },
        messages: [{ text: prompt, options: [SHOW_FEEDBACK_OPTION] }],
      };
    }
    if ((state.closingQuestionCount ?? 0) >= 3) {
      return { state, messages: [{ text: "You’ve reached the three-question limit for closing questions. Choose View score and feedback whenever you’re ready.", options: [SHOW_FEEDBACK_OPTION] }] };
    }
    if (/^(?:skip(?:\s+(?:this|the\s+question|it))?|next\s+question|move\s+on|pass)[.!?\s]*$/i.test(text)) {
      const prompt = "The interview questions are complete. You can ask a closing question or choose View score and feedback to see your report.";
      return {
        state: { ...state, conversationTransition: undefined, conversationSpeech: prompt },
        messages: [{ text: prompt, options: [SHOW_FEEDBACK_OPTION] }],
      };
    }
    if (!timing?.timedOut && (isAmbiguousTechnicalTranscript(text) || isUnclearConversationTranscript(text))) {
      const clarifyPrompt = "I didn’t catch that clearly. Could you please repeat your question in plain English?";
      return {
        state: {
          ...state,
          conversationTransition: undefined,
          conversationSpeech: clarifyPrompt,
          lastAgentMessage: clarifyPrompt,
          agentTurnCount: (state.agentTurnCount ?? 1) + 1,
        },
        messages: [{ text: clarifyPrompt, options: [SHOW_FEEDBACK_OPTION] }],
      };
    }

    try {
      const response = await answerMockInterviewClosingQuestion(state.sessionToken, state.interviewId!, text, state.roleName || state.subject);
      const count = (state.closingQuestionCount ?? 0) + 1;
      const followUp = count < 3 ? "Would you like to ask another question, or view your score and feedback?" : "You can view your score and feedback now.";
      const spoken = `${response.answer} ${followUp}`;
      return {
        state: { ...state, closingQuestionCount: count, conversationTransition: undefined, conversationSpeech: spoken },
        messages: [{ text: `${response.answer}\n\n${followUp}`, options: [SHOW_FEEDBACK_OPTION] }],
      };
    } catch {
      const fallback = "I couldn’t answer that just now. You can try asking again, or view your score and feedback.";
      return { state: { ...state, conversationSpeech: fallback }, messages: [{ text: fallback, options: [SHOW_FEEDBACK_OPTION] }] };
    }
  }
  if (value === "restart" || value === "retry" || state.step === "completed" || state.step === "error") return openMockInterviewChat(user);

  if ((value === "back_selection" || value === "back") && ["choose_mode", "choose_role", "awaiting_role", "awaiting_role_skills", "awaiting_subject", "awaiting_resume", "choose_difficulty", "choose_question_count", "awaiting_confirmation", "awaiting_greeting", "awaiting_introduction"].includes(state.step)) {
    const fallback: Partial<Record<MockInterviewStep, MockInterviewStep>> = {
      choose_mode: "choose_round",
      choose_role: "choose_mode",
      awaiting_role: state.interviewMode === "role" ? "choose_mode" : "choose_role",
      awaiting_role_skills: "awaiting_role",
      awaiting_subject: "choose_mode",
      awaiting_resume: "choose_mode",
        choose_difficulty: state.customRoleSkills?.length ? "awaiting_role_skills"
          : state.topics?.length ? "awaiting_subject"
            : state.roleName ? "choose_role" : "choose_round",
      awaiting_confirmation: "choose_question_count",
      awaiting_greeting: "choose_question_count",
      awaiting_introduction: "choose_question_count",
      choose_question_count: state.customRoleSkills?.length ? "awaiting_role_skills"
        : state.topics?.length ? "awaiting_subject"
          : state.interviewMode === "role" && state.previousStep === "choose_role" ? "choose_role"
            : "choose_round",
    };
    const destination = state.previousStep ?? fallback[state.step];
    if (destination) {
      const prompt: Partial<Record<MockInterviewStep, MockInterviewMessage>> = {
        choose_round: { text: "Which mock interview would you like to practise?", options: openingOptions() },
        choose_mode: { text: "Choose a job role, custom topics, or a custom role with skills.", options: [...modeOptions, backOption] },
        choose_role: { text: "Choose a job role or enter your own.", options: [...roleChoices(), backOption] },
        awaiting_role: { text: "Enter the job role you want to practise (up to 150 characters).", options: [backOption] },
        awaiting_role_skills: { text: `What required skills should this ${state.roleName || "role"} interview cover? Enter 1–10 skills separated by commas or new lines.`, options: [backOption] },
        awaiting_subject: { text: "Enter one or more technical topics, separated by commas or new lines (up to 10).", options: [backOption] },
        awaiting_resume: { text: "Attach your resume as a text-based PDF, DOCX, or TXT file up to 5 MB, then press Send.", options: [backOption] },
        choose_difficulty: { text: HOW_MANY, options: questionCountChoices },
        awaiting_confirmation: { text: setupSummary(state), options: [startInterviewOption, editInterviewOption] },
        awaiting_greeting: { text: HOW_MANY, options: questionCountChoices },
        awaiting_introduction: { text: HOW_MANY, options: questionCountChoices },
        choose_question_count: { text: HOW_MANY, options: questionCountChoices },
      };
      return { state: { ...state, step: destination, previousStep: undefined, error: undefined }, messages: [prompt[destination] ?? { text: "Choose an interview option.", options: openingOptions() }] };
    }
  }

  if (state.step === "awaiting_greeting") {
    if (!text) {
      const greeting = mockInterviewGreetingPrompt(state);
      return { state, messages: [{ text: greeting, options: [skipIntroductionOption, backOption] }] };
    }
    if (isConversationalRepeatRequest(text)) {
      const greeting = mockInterviewGreetingPrompt(state);
      return {
        state: { ...state, agentTurnCount: (state.agentTurnCount ?? 0) + 1, conversationSpeech: greeting },
        messages: [{ text: greeting, options: [skipIntroductionOption, backOption] }],
      };
    }
    if (value === "skip_introduction" || isSkipIntroductionRequest(text)) {
      const questionCount = state.questionCount ?? 10;
      return begin({ ...state, step: "choose_question_count", previousStep: undefined, conversationalFlow: true, introSkipped: true, introSkippedConfirmPending: false }, state.difficulty ?? learnerDifficulty(), questionCount);
    }
    const askedBack = /\b(?:how\s+are\s+you|what\s+are\s+you\s+doing|how\s+about\s+you|and\s+you|how\s+you\s+doing)\b/i.test(text);
    const introPrompt = askedBack
      ? "I'm doing great, thanks for asking! Before we begin, could you briefly introduce yourself? This is a warm-up and will not count toward your score or question total."
      : mockInterviewOpeningPrompt(state.candidateName, true);
    return {
      state: {
        ...state,
        step: "awaiting_introduction",
        previousStep: "awaiting_greeting",
        conversationalFlow: true,
        introSkipped: false,
        introSkippedConfirmPending: false,
        currentIntent: "introduction",
        awaitingCandidateAnswer: false,
        lastAgentMessage: introPrompt,
        conversationContext: [...(state.conversationContext ?? []).slice(-6), `Candidate: ${text}`],
      },
      messages: [{ text: introPrompt, options: [skipIntroductionOption] }],
    };
  }

  if (state.step === "awaiting_introduction") {
    if (!text) return { state, messages: [{ text: mockInterviewOpeningPrompt(state.candidateName, state.previousStep === "awaiting_greeting"), options: [skipIntroductionOption, backOption] }] };
    if (isConversationalRepeatRequest(text)) {
      const prompt = state.lastAgentMessage || mockInterviewOpeningPrompt(state.candidateName, state.previousStep === "awaiting_greeting");
      return {
        state: { ...state, agentTurnCount: (state.agentTurnCount ?? 0) + 1, conversationSpeech: prompt },
        messages: [{ text: prompt, options: [skipIntroductionOption] }],
      };
    }
    const questionCount = state.questionCount ?? 10;
    if (value === "skip_introduction" || isSkipIntroductionRequest(text)) {
      return begin({
        ...state,
        step: "choose_question_count",
        previousStep: undefined,
        conversationalFlow: true,
        introSkipped: true,
        introSkippedConfirmPending: false,
      }, state.difficulty ?? learnerDifficulty(), questionCount);
    }
    // The introduction is a local warm-up: it is neither submitted nor scored.
    // Starting the interview only after this response keeps its timer stopped.
    return begin({
      ...state,
      step: "choose_question_count",
      previousStep: undefined,
      conversationalFlow: true,
      introSkipped: false,
      introSkippedConfirmPending: false,
      conversationContext: [...(state.conversationContext ?? []).slice(-6), `Introduction: ${text}`],
    }, state.difficulty ?? learnerDifficulty(), questionCount);
  }

  if (state.step === "choose_round") {
    const goal = learnerGoal();
    if (value === "profile_role" && goal) {
      return continueConfiguration({ ...state, roundType: "technical", interviewMode: "role", roleName: displayRole(goal.targetRole), roleSkillsRequired: false, previousStep: "choose_round" });
    }
    if (value.startsWith(SKILL_PREFIX) && goal) {
      const skill = text.slice(SKILL_PREFIX.length).trim();
      if (skill) {
        return continueConfiguration({ ...state, roundType: "technical", interviewMode: "custom_topic", subject: skill, previousStep: "choose_round" });
      }
    }
    if (value === "resume_upload") return { state: { ...state, roundType: "technical", interviewMode: "role", step: "awaiting_resume", previousStep: "choose_round" }, messages: [{ text: RESUME_UPLOAD_PROMPT, options: [backOption] }] };
    if (value === "hr") return continueConfiguration({ ...state, roundType: "hr", interviewMode: "course", roleName: undefined, subject: undefined, topics: undefined, customRoleSkills: undefined, roleSkillsRequired: false, previousStep: "choose_round" });
    if (value === "technical") return continueConfiguration({ ...state, roundType: "technical", interviewMode: undefined, roleName: undefined, subject: undefined, topics: undefined, customRoleSkills: undefined, roleSkillsRequired: undefined, previousStep: "choose_round" });
    return { state, messages: [{ text: "Please choose an interview type.", options: openingOptions() }] };
  }

  if (state.step === "choose_mode") {
    if (value === "role") return continueConfiguration({ ...state, interviewMode: "role", roleName: undefined, subject: undefined, topics: undefined, customRoleSkills: undefined, roleSkillsRequired: false, previousStep: "choose_mode" });
    if (value === "custom_topic") return continueConfiguration({ ...state, interviewMode: "custom_topic", roleName: undefined, customRoleSkills: undefined, roleSkillsRequired: false, subject: undefined, topics: undefined, previousStep: "choose_mode" });
    if (value === "custom_role") return { state: { ...state, interviewMode: "role", roleSkillsRequired: true, step: "awaiting_role", previousStep: "choose_mode" }, messages: [{ text: "Enter the job role you want to practise (up to 150 characters). I’ll ask for its required skills next.", options: [backOption] }] };
    return { state, messages: [{ text: "Choose an interview option.", options: [...modeOptions, backOption] }] };
  }

  if (state.step === "choose_role") {
    if (value === "custom_role") return { state: { ...state, roleSkillsRequired: true, step: "awaiting_role", previousStep: "choose_role" }, messages: [{ text: "Enter the job role you want to practise (up to 150 characters). I’ll ask for its required skills next.", options: [backOption] }] };
    const selected = roleChoices().find((option) => option.value.toLowerCase() === value && option.value !== "custom_role");
    if (selected) return continueConfiguration({ ...state, roundType: "technical", interviewMode: "role", roleName: selected.value, subject: undefined, topics: undefined, customRoleSkills: undefined, roleSkillsRequired: false, previousStep: "choose_role" });
    return { state, messages: [{ text: "Choose a listed role, or go Back and select Custom role + skills for a role you define.", options: [...roleChoices(), backOption] }] };
  }

  if (state.step === "awaiting_role") {
    if (!text || text.length > 150) return { state, messages: [{ text: "Enter a job role name of up to 150 characters.", options: [backOption] }] };
    return continueConfiguration({ ...state, roundType: "technical", interviewMode: "role", roleName: text, customRoleSkills: undefined, subject: undefined, topics: undefined, previousStep: "awaiting_role" });
  }

  if (state.step === "awaiting_role_skills") {
    const skills = parseCustomItems(text);
    if (!skills.length || skills.length > 10 || skills.some((skill) => skill.length > 150)) {
      return { state, messages: [{ text: "Enter between 1 and 10 skills. Separate them with commas or new lines; each skill can be up to 150 characters.", options: [backOption] }] };
    }
    return continueConfiguration({ ...state, customRoleSkills: skills, previousStep: "awaiting_role_skills" });
  }

  if (state.step === "awaiting_subject") {
    const topics = parseCustomItems(text);
    if (!topics.length || topics.length > 10 || topics.some((topic) => topic.length > 150)) {
      return { state, messages: [{ text: "Enter between 1 and 10 topics. Separate them with commas or new lines; each topic can be up to 150 characters.", options: [backOption] }] };
    }
    return continueConfiguration({ ...state, roundType: "technical", interviewMode: "custom_topic", subject: topics[0], topics, previousStep: "awaiting_subject" });
  }

  if (state.step === "choose_difficulty") {
    const next = continueConfiguration({ ...state, difficulty: learnerDifficulty() });
    if (value === "5" || value === "10" || value === "15") return handleMockInterviewText(next.state, user, value, timing);
    return next;
  }

  if (state.step === "choose_question_count") {
    if (value === "5" || value === "10" || value === "15") {
      const questionCount = Number(value) as 5 | 10 | 15;
      return continueConfiguration({ ...state, questionCount, previousStep: "choose_question_count" });
    }
    return { state, messages: [{ text: "Choose 5, 10, or 15 questions.", options: questionCountChoices }] };
  }

  if (state.step === "awaiting_confirmation") {
    if (value === "edit_configuration" || value === "edit settings" || value === "change settings") {
      return { state: { ...state, step: "choose_round", configurationConfirmed: false }, messages: [{ text: "Tell me what you would like to change, or choose an interview type below.", options: openingOptions() }] };
    }
    return { state, messages: [{ text: "Please confirm the settings, or tell me what you would like to change.", options: [startInterviewOption, editInterviewOption] }] };
  }

  if (state.step === "report_pending" && state.interviewId && value === "retry_report") {
    return finish(state);
  }

  if (state.step === "in_interview" && state.interviewId && state.questionOrder) {
    if (value === "retry_report") {
      const done = await finish(state);
      // Retrying can never help this one: close it and let the learner start again.
      if (done.state.step === "completed" || !/not ready to complete/i.test(done.state.error ?? "")) return done;
      const exited = await exitMockInterview(state.sessionToken, state.interviewId, state.questionOrder).catch(() => null);
      if (!exited) return done;
      return {
        state: { ...state, step: "completed", question: undefined, error: undefined },
        messages: [{ text: `This interview could not be continued, so it was closed. ${exitScoreText(exited, state.totalQuestions)}`, options: restartOption }],
      };
    }
    if (
      value === "exit_interview"
      || value === "exit_interview_inactive"
      || /^(?:exit|end|stop|quit)(?:\s+the)?\s+interview[.!?\s]*$/i.test(text)
      || /\b(?:(?:want|need|would\s+like)\s+to\s+(?:exit|end|stop|quit)|(?:exit|end|stop|quit)\s+(?:the|this)\s+interview)\b/i.test(text)
      || /\b(?:want|need|would\s+like)\s+(?:my\s+)?(?:feedback\s+and\s+results|results\s+and\s+feedback|score\s+and\s+feedback)\b/i.test(text)
    ) {
      try {
        const exited = await exitMockInterview(state.sessionToken, state.interviewId, state.questionOrder);
        const reason = value === "exit_interview_inactive"
          ? "The interview has ended because no answer was heard: nothing was said for 30 seconds after the question, or for 15 seconds after I asked \"Hey, are you there?\". Unanswered questions are not scored. Start a new interview whenever you're ready."
          : "You've exited the interview.";
        const text = [reason, exitScoreText(exited, state.totalQuestions)].filter(Boolean).join("\n\n");
        return { state: { ...state, step: "completed", question: undefined }, messages: [{ text, options: restartOption }] };
      } catch (error) {
        return { state, messages: [{ text: `I couldn't exit the interview: ${errorText(error)}`, options: exitOption }] };
      }
    }
    if (!text && !timing?.timedOut) return { state, messages: [{ text: "Speak or type an answer before submitting." }] };

    if (!timing?.timedOut && state.question) {
      const intent = classifyInInterviewIntent(text, state.awaitingClarificationConfirmation);
      const hasPendingReveal = state.pendingReveal?.questionOrder === state.questionOrder;
      const isPostRevealContinue = hasPendingReveal && (
        text === FINALIZE_REVEAL_ACTION
        || (
          intent !== "doubt"
          && intent !== "repeat_previous_feedback"
          && (
            intent === "confirm_continue"
            || intent === "repeat_question"
            || intent === "skip_question"
            || intent === "reveal_and_advance"
            || /\b(?:continue|proceed|move\s+on|next\s+question|go\s+ahead|got\s+it|understood|okay|ok|yes|ready|(?:don't|do\s+not)\s+have\s+(?:this|the)\s+explanation)\b/i.test(text)
          )
        )
      );
      if (isPostRevealContinue) {
        const result = await submitMockInterviewAnswer(state.sessionToken, state.interviewId, state.questionOrder, "", 0, false, { reveal: true });
        if (result.done || !result.question) {
          if (!state.proctorSessionId) {
            return {
              state: {
                ...state,
                step: "awaiting_interview_close",
                question: undefined,
                pendingReveal: undefined,
                currentIntent: "completed",
                awaitingCandidateAnswer: false,
                awaitingClarificationConfirmation: false,
                conversationTransition: undefined,
                conversationSpeech: MOCK_INTERVIEW_CLOSING_PROMPT,
                lastAgentMessage: MOCK_INTERVIEW_CLOSING_PROMPT,
                clarificationHistory: [],
                agentTurnCount: (state.agentTurnCount ?? 1) + 1,
              },
              messages: [{ text: MOCK_INTERVIEW_CLOSING_PROMPT, options: [SHOW_FEEDBACK_OPTION] }],
            };
          }
          return finish({ ...state, pendingReveal: undefined });
        }
        const nextQuestionOrder = result.question_order ?? (state.questionOrder + 1);
        const nextRealIndex = result.real_question_index ?? nextQuestionOrder;
        const totalQuestions = result.total_questions ?? state.totalQuestions ?? 10;
        const nextQuestion = result.question ?? "";
        const questionIntro = `Question ${nextRealIndex} of ${totalQuestions}: ${nextQuestion}`;
        return {
          state: {
            ...state,
            step: "in_interview",
            question: nextQuestion,
            questionOrder: nextQuestionOrder,
            realQuestionIndex: nextRealIndex,
            totalQuestions,
            pendingReveal: undefined,
            currentIntent: "awaiting_answer",
            awaitingCandidateAnswer: true,
            awaitingClarificationConfirmation: false,
            conversationTransition: undefined,
            conversationSpeech: questionIntro,
            lastAgentMessage: nextQuestion,
            clarificationHistory: [],
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: `Question ${nextRealIndex} of ${totalQuestions}:\n\n${nextQuestion}`, options: exitOption }],
        };
      }
      if (intent === "repeat_question") {
        const reply = `Sure! ${state.question}`;
        return {
          state: {
            ...state,
            currentIntent: "repeat_question",
            awaitingCandidateAnswer: true,
            awaitingClarificationConfirmation: false,
            conversationTransition: undefined,
            lastAgentMessage: reply,
            conversationSpeech: reply,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: reply, options: exitOption }],
        };
      }
      if (intent === "thinking_time") {
        const reply = "Sure, take a moment to think. Let me know when you're ready to answer.";
        return {
          state: {
            ...state,
            currentIntent: "thinking_time",
            awaitingCandidateAnswer: true,
            conversationTransition: undefined,
            lastAgentMessage: reply,
            conversationSpeech: reply,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: reply, options: exitOption }],
        };
      }
      if (intent === "confirm_continue") {
        const reply = `Great! Here is the question again:\n\n${state.question}`;
        return {
          state: {
            ...state,
            currentIntent: "awaiting_answer",
            awaitingCandidateAnswer: true,
            awaitingClarificationConfirmation: false,
            conversationTransition: undefined,
            lastAgentMessage: reply,
            conversationSpeech: reply,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: reply, options: exitOption }],
        };
      }
      if (intent === "skip_question") {
        const result = await submitMockInterviewAnswer(state.sessionToken, state.interviewId, state.questionOrder, "", 0, false, { skipped: true });
        const skipFeedback = "Okay, we'll skip this question and move on.";
        if (result.done) {
          return {
            state: {
              ...state,
              step: "awaiting_interview_close",
              question: undefined,
              currentIntent: "completed",
              awaitingCandidateAnswer: false,
              awaitingClarificationConfirmation: false,
              conversationTransition: skipFeedback,
              conversationSpeech: MOCK_INTERVIEW_CLOSING_PROMPT,
              agentTurnCount: (state.agentTurnCount ?? 1) + 1,
            },
            messages: [{ text: `${skipFeedback}\n\n${MOCK_INTERVIEW_CLOSING_PROMPT}`, options: [SHOW_FEEDBACK_OPTION] }],
          };
        }
        const nextQuestionOrder = result.question_order ?? (state.questionOrder + 1);
        const nextRealIndex = result.real_question_index ?? nextQuestionOrder;
        const totalQuestions = result.total_questions ?? state.totalQuestions ?? 10;
        const nextQuestion = result.question ?? "";
        const questionIntro = `Question ${nextRealIndex} of ${totalQuestions}: ${nextQuestion}`;
        return {
          state: {
            ...state,
            step: "in_interview",
            question: nextQuestion,
            questionOrder: nextQuestionOrder,
            realQuestionIndex: nextRealIndex,
            totalQuestions,
            currentIntent: "awaiting_answer",
            awaitingCandidateAnswer: true,
            awaitingClarificationConfirmation: false,
            conversationTransition: skipFeedback,
            conversationSpeech: `${skipFeedback} ${questionIntro}`,
            lastAgentMessage: nextQuestion,
            clarificationHistory: [],
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: `${skipFeedback}\n\nQuestion ${nextRealIndex} of ${totalQuestions}:\n\n${nextQuestion}`, options: exitOption }],
        };
      }
      if (intent === "reveal_and_advance") {
        let revealText = state.pendingReveal?.questionOrder === state.questionOrder ? state.pendingReveal.text : "";
        if (!revealText) {
          const result = await submitMockInterviewAnswer(state.sessionToken, state.interviewId, state.questionOrder, "", 0, false, { prepareReveal: true });
          const ideal = String(result.ideal_answer || "").trim();
          revealText = ideal
            ? `Here is the answer: ${ideal}`
            : "Here is the key idea: review this concept in your final report, and let's continue.";
        }
        return {
          state: {
            ...state,
            step: "in_interview",
            pendingReveal: { questionOrder: state.questionOrder, text: revealText },
            currentIntent: "reveal_and_advance",
            awaitingCandidateAnswer: false,
            awaitingClarificationConfirmation: false,
            conversationTransition: revealText,
            conversationSpeech: revealText,
            lastAgentMessage: revealText,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: revealText, options: exitOption }],
        };
      }
      if (intent === "repeat_previous_feedback") {
        const prev = state.lastEvaluationFeedback;
        const reply = prev
          ? [
              `For the previous question ("${prev.question}"): ${prev.feedback}`,
              prev.idealAnswer ? `Explanation: ${prev.idealAnswer}` : "No additional explanation was provided for that question.",
              `Let's continue with your current question:\n\n${state.question}`,
            ].join("\n\n")
          : `There is no previous evaluated feedback available yet. Let's continue with your current question:\n\n${state.question}`;
        return {
          state: {
            ...state,
            currentIntent: "repeat_question",
            awaitingCandidateAnswer: true,
            awaitingClarificationConfirmation: false,
            conversationTransition: undefined,
            lastAgentMessage: reply,
            conversationSpeech: reply,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
          },
          messages: [{ text: reply, options: exitOption }],
        };
      }
      if (intent === "doubt" || intent === "hint") {
        const focus = state.roundType === "hr" ? "HR interview" : state.roleName || state.subject;
        const priorHistory = state.clarificationHistory ?? [];
        let clarification: string;
        try {
          const response = await clarifyMockInterviewQuestion(
            state.sessionToken,
            state.interviewId,
            state.question,
            text,
            intent,
            focus,
            priorHistory.length ? priorHistory : undefined,
          );
          clarification = response.reply;
        } catch {
          clarification = intent === "hint"
            ? "Focus on the core concept behind the question and explain it in your own words with a simple example."
            : "Think about the key concept being asked in the question and share your best explanation.";
        }
        const followUp = intent === "hint"
          ? "Does that help? Ready to answer the question?"
          : "Is your doubt clear? Shall we continue with the interview question?";
        const reply = `${clarification}\n\n${followUp}`;
        const updatedHistory = [...priorHistory];
        const lastEntry = updatedHistory[updatedHistory.length - 1];
        if (!lastEntry || lastEntry.role !== "candidate" || lastEntry.text !== text) {
          updatedHistory.push({ role: "candidate", text });
        }
        updatedHistory.push({ role: "interviewer", text: clarification });
        return {
          state: {
            ...state,
            currentIntent: intent,
            awaitingCandidateAnswer: false,
            awaitingClarificationConfirmation: true,
            conversationTransition: undefined,
            lastAgentMessage: reply,
            conversationSpeech: reply,
            agentTurnCount: (state.agentTurnCount ?? 1) + 1,
            clarificationHistory: updatedHistory.slice(-6),
            conversationContext: [...(state.conversationContext ?? []).slice(-6), `${intent}: ${text}`],
          },
          messages: [{ text: reply, options: exitOption }],
        };
      }
    }

    if (!timing?.timedOut && isAmbiguousTechnicalTranscript(text)) {
      const clarifyPrompt = `I heard "${text}" — that sounded unclear for a technical answer. Could you please repeat or clarify what you meant?`;
      return {
        state: {
          ...state,
          currentIntent: "doubt",
          awaitingCandidateAnswer: true,
          conversationTransition: undefined,
          conversationSpeech: clarifyPrompt,
          lastAgentMessage: clarifyPrompt,
          agentTurnCount: (state.agentTurnCount ?? 1) + 1,
        },
        messages: [{ text: clarifyPrompt, options: exitOption }],
      };
    }

    try {
      const submit = () => submitMockInterviewAnswer(state.sessionToken!, state.interviewId!, state.questionOrder!, text, timing?.timeTakenSec, timing?.timedOut);
      // One slow moment must not stop the interview. The server keeps an answer
      // once, so sending it again is safe.
      const result = await submit().catch(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, SAVE_RETRY_MS));
        return submit();
      });
      const feedbackText = buildEvaluationFeedback(result, timing?.timedOut);
      if (result.done || !result.question) {
        if (!state.proctorSessionId) {
          const closingPrompt = timing?.timedOut
            ? "No worries. That was my last question. Do you have any questions or doubts? Reply when you’re ready, or choose View score and feedback to see your report."
            : MOCK_INTERVIEW_CLOSING_PROMPT;
          return {
            state: {
              ...state,
              step: "awaiting_interview_close",
              question: undefined,
              currentIntent: "closing",
              awaitingCandidateAnswer: false,
              awaitingClarificationConfirmation: false,
              conversationTransition: timing?.timedOut ? undefined : feedbackText,
              conversationSpeech: closingPrompt,
              lastAgentMessage: closingPrompt,
              clarificationHistory: [],
            },
            messages: [{ text: feedbackText }, { text: closingPrompt, options: [SHOW_FEEDBACK_OPTION] }],
          };
        }
        const completed = await finish(state);
        return { ...completed, messages: [{ text: feedbackText }, ...completed.messages] };
      }
      const order = result.question_order ?? state.questionOrder + 1;
      const realIndex = result.real_question_index ?? (state.realQuestionIndex ?? state.questionOrder) + 1;
      const transition = timing?.timedOut
        ? "No worries. Let’s move to the next question."
        : `${feedbackText} ${NEXT_QUESTION_TRANSITIONS[(realIndex - 2 + NEXT_QUESTION_TRANSITIONS.length) % NEXT_QUESTION_TRANSITIONS.length]}`;
      const next: MockInterviewFlowState = {
        ...state, question: result.question, questionOrder: order, realQuestionIndex: realIndex,
        totalQuestions: result.total_questions ?? state.totalQuestions,
        conversationalFlow: true,
        currentIntent: "awaiting_answer",
        awaitingCandidateAnswer: true,
        awaitingClarificationConfirmation: false,
        conversationTransition: transition,
        conversationSpeech: undefined,
        lastAgentMessage: result.question,
        clarificationHistory: [],
        lastEvaluationFeedback: {
          question: state.question ?? "",
          feedback: feedbackText,
          idealAnswer: result.ideal_answer ?? undefined,
        },
        agentTurnCount: (state.agentTurnCount ?? 1) + 1,
      };
      return { state: next, messages: [questionMessage(result.question, order, next.totalQuestions, realIndex, transition)] };
    } catch (error) {
      return { state, messages: [{ text: `I couldn't save that answer: ${errorText(error)} Please retry.` }] };
    }
  }

  return openMockInterviewChat(user);
}

export function isPostInterviewReportRequest(rawText: string): boolean {
  const normalized = rawText.trim().toLocaleLowerCase().replace(/[’']/g, "'");
  if (!normalized) return false;
  return (
    /\b(?:view|show|see|get|give|display|check|open|tell|review)\s+(?:me\s+)?(?:my\s+)?(?:interview\s+|final\s+)?(?:scores?|feedback|reports?|results?|performance)\b/.test(normalized)
    || /\b(?:give|show|tell|display)\s+(?:me\s+)?(?:feedback|scores?|results?|reports?)\s+(?:on|for|about)\s+(?:my\s+)?(?:performance|interview)\b/.test(normalized)
    || /\b(?:evaluate|assess|rate|review)\s+my\s+(?:performance|interview)\b/.test(normalized)
    || /\b(?:how\s+(?:did\s+i|i)\s+perform(?:ed)?|how\s+was\s+my\s+(?:performance|interview))\b/.test(normalized)
    || /\b(?:no\s+(?:questions|doubts)|that'?s\s+all|i'?m\s+done|finish\s+(?:the\s+)?interview)\b/.test(normalized)
  );
}

function isConversationalRepeatRequest(rawText: string): boolean {
  const normalized = rawText.trim().toLocaleLowerCase().replace(/[’']/g, "'");
  if (!normalized) return false;
  return (
    /^(?:please\s+)?(?:repeat(?:\s+(?:that|it|the\s+(?:question|instruction|instructions|prompt|greeting|intro|introduction|response)))?|say\s+(?:that|it)\s+again|pardon(?:\s+me)?|come\s+again)[.!?\s]*$/.test(normalized)
    || /\b(?:can|could|would)\s+you\s+(?:please\s+)?(?:repeat(?:\s+(?:that|it|the\s+(?:question|instruction|instructions|prompt|greeting|response)))?|say\s+(?:that|it)\s+again)\b/.test(normalized)
    || /\brepeat\s+the\s+(?:question|instruction|instructions|prompt|greeting|response)(?:\s*,?\s*please)?\b/.test(normalized)
    || /\b(?:i\s+)?(?:didn't|did\s+not)\s+(?:hear|catch)\s+(?:that|you|the\s+(?:question|instruction|prompt))\b/.test(normalized)
  );
}

function isSkipIntroductionRequest(rawText: string): boolean {
  const normalized = rawText.trim().toLocaleLowerCase().replace(/[’']/g, "'");
  return /\b(?:skip(?:\s+(?:the|this|that|it))?\s*(?:$|and\b|self[- ]?introduction|introduction|intro|introductory\s+questions?|preliminary\s+questions?|question|warm[- ]?up)|(?:want|need|would\s+like)\s+to\s+skip\b|(?:don't|do\s+not)\s+want\s+(?:to\s+)?(?:introduce\s+myself|answer\s+(?:this|that|these|the\s+)?(?:introductory|preliminary|greeting|how\s+are\s+you)?|(?:an?\s+)?(?:self[- ]?)?introduction)|(?:go|move|jump)\s+(?:(?:straight|directly)\s+)?to\s+(?:the\s+)?(?:actual\s+)?(?:interview(?:\s+section)?|questions)|(?:directly|straight)\s+(?:start|begin)\s+(?:the\s+)?interview|(?:want\s+to\s+)?start\s+(?:the\s+)?(?:technical\s+|hr\s+|actual\s+)?interview(?:\s+(?:questions|now|directly))?|(?:start|begin)\s+(?:with\s+)?(?:the\s+)?(?:first\s+)?(?:interview\s+)?questions?\b|(?:prefer|want|ready|let'?s)\s+(?:to\s+)?(?:start|begin)\s+(?:directly|straight(?:\s+away)?|now)\b|no\s+(?:self[- ]?)?introduction)\b/.test(normalized);
}

export function isUnclearConversationTranscript(rawText: string): boolean {
  const sentences = rawText
    .trim()
    .split(/[.!?]+/)
    .map((s) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (sentences.length < 2) return false;
  const fullNormalized = sentences.join(" ");
  if (/\b(?:what|why|how|explain|describe|define|clarify|tell\s+me|score|feedback|report|weak|strength|improve)\b/.test(fullNormalized)) {
    return false;
  }
  const prefixes = new Map<string, number>();
  for (const s of sentences) {
    const words = s.split(" ").filter(Boolean);
    if (words.length >= 3) {
      const prefix = words.slice(0, 3).join(" ");
      const count = (prefixes.get(prefix) ?? 0) + 1;
      prefixes.set(prefix, count);
      if (count >= 2) return true;
    }
  }
  return false;
}

export function isAmbiguousTechnicalTranscript(rawText: string): boolean {
  const normalized = rawText.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  const words = normalized.split(" ").filter(Boolean);
  if (words.length > 3) return false;
  return /\b(?:backless)\b/.test(normalized);
}

export function startWeakSkillsPracticeState(
  currentState: MockInterviewFlowState,
  session: {
    interview_id: number;
    question: string;
    question_order: number;
    real_question_index?: number;
    total_questions?: number;
  },
): MockInterviewFlowState {
  const questionOrder = session.question_order ?? 1;
  const realIndex = session.real_question_index ?? questionOrder;
  const totalQuestions = session.total_questions ?? 5;
  return {
    ...currentState,
    step: "in_interview",
    roundType: "technical",
    interviewMode: "weak_topic_practice",
    interviewId: session.interview_id,
    question: session.question,
    questionOrder,
    realQuestionIndex: realIndex,
    totalQuestions,
    questionCount: (totalQuestions === 10 || totalQuestions === 15 ? totalQuestions : 5),
    currentIntent: "awaiting_answer",
    awaitingCandidateAnswer: true,
    awaitingClarificationConfirmation: false,
    conversationTransition: undefined,
    conversationSpeech: `Question ${realIndex} of ${totalQuestions}: ${session.question}`,
    lastAgentMessage: session.question,
    pendingReveal: undefined,
    lastEvaluationFeedback: undefined,
    clarificationHistory: [],
    agentTurnCount: 1,
    error: undefined,
    summary: undefined,
  };
}

export function isNonAnswerInInterviewUtterance(rawText: string, awaitingConfirmation?: boolean): boolean {
  return classifyInInterviewIntent(rawText, awaitingConfirmation) !== "interview_answer";
}

function classifyInInterviewIntent(rawText: string, awaitingConfirmation?: boolean): MockInterviewConversationIntent {
  const normalized = rawText.trim().toLocaleLowerCase().replace(/[’']/g, "'");
  const isExplicitConfirmation = awaitingConfirmation && /^(?:yes|yeah|yep|yup|sure|ok|okay)\b.*\b(?:continue(?:\s+(?:the|with\s+the)\s+question)?|ready|go\s+ahead)\b/.test(normalized);
  if (
    !isExplicitConfirmation
    && (
      /\b(?:move|go|skip|proceed|continue)\s+(?:on\s+|with\s+)?to\s+(?:the\s+)?(?:next|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)?)\s+question\b/.test(normalized)
      || /\b(?:let'?s\s+)?(?:continue|proceed)\s+with\s+(?:the\s+)?next\s+question\b/.test(normalized)
      || /\b(?:move|go|skip)\s+(?:on\s+)?to\s+question\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(normalized)
      || /\b(?:skip\s+(?:this|the)\s+question|pass\s+(?:this|the)\s+question)\b/.test(normalized)
      || /\b(?:don't|do\s+not)\s+want\s+to\s+answer\s+(?:this|the\s+question|it)\b/.test(normalized)
      || /^(?:next\s+question|move\s+on|move\s+to\s+(?:the\s+)?next\s+question)[.!?\s]*$/.test(normalized)
      || /\b(?:don't|do\s+not)\s+know\s+(?:the\s+)?answer\b.*\b(?:next|continue|move\s+on|skip)\b/.test(normalized)
    )
  ) {
    return "skip_question";
  }
  if (/\b(?:don't|do\s+not|never)\s+(?:you\s+)?(?:tell|give|show|reveal)\b[^.!?]*\b(?:answer|solution)\b/.test(normalized)) {
    return "doubt";
  }
  const isQuestionClarification = /\b(?:explain\s+(?:what\s+)?(?:this|the)\s+question(?:\s+means)?|(?:don't|do\s+not)\s+understand\s+(?:what\s+you\s+are\s+asking|the\s+question)|what\s+do\s+you\s+mean\s+by|know\s+the\s+concept\s*,?\s*but)\b/.test(normalized);
  if (
    !isQuestionClarification
    && (
      /\b(?:just\s+)?(?:you\s+)?(?:tell|give|show)\s+me\s+(?:the\s+)?(?:correct\s+)?(?:answer|solution)\b/.test(normalized)
      || /\b(?:want|would\s+like)\s+to\s+(?:see|know|hear)\s+(?:the\s+)?(?:correct\s+)?(?:answer|solution)\b/.test(normalized)
      || /\b(?:can|could|would)\s+you\s+(?:please\s+)?(?:tell\s+me\s+(?:the\s+)?(?:correct\s+)?answer|show\s+me\s+(?:the\s+solution|how\s+to\s+solve\s+(?:it|this)))\b/.test(normalized)
      || /^(?:what\s+is\s+the\s+(?:correct\s+)?(?:answer|solution)|tell\s+me\s+the\s+(?:answer|solution))[.!?\s]*$/.test(normalized)
      || /\b(?:please\s+)?explain\s+(?:me\s+)?the\s+(?:correct\s+)?(?:answer|solution)\b/.test(normalized)
      || (/\b(?:don't|do\s+not)\s+(?:know|have)\s+(?:the|an)\s+answer\b/.test(normalized) && !/\bbecause\b/.test(normalized))
      || /\b(?:i\s+)?(?:cannot|can't|am\s+unable\s+to|i'm\s+unable\s+to)\s+answer(?:\s+(?:this|the\s+question|it))?\b/.test(normalized)
      || /\b(?:i\s+am|i'm)\s+not\s+familiar\s+with\s+(?:this|the|that)\b/.test(normalized)
      || (
        /\b(?:don't|do\s+not)\s+know\b/.test(normalized)
        && !/\bbecause\b/.test(normalized)
        && (
          /\b(?:can|could|would)\s+you\s+(?:please\s+)?(?:tell|explain)\b/.test(normalized)
          || /\babout\b.*\bexplain\b/.test(normalized)
        )
      )
      || /\bwould\s+know\s+the\s+answer\b/.test(normalized)
    )
  ) {
    return "reveal_and_advance";
  }
  if (
    /\b(?:repeat|show|tell|give)\b.*\b(?:previous|above|last|earlier)\b.*\b(?:explanation|feedback|evaluation|result)\b/.test(normalized)
    || /\b(?:explanation\s+and\s+(?:my\s+)?feedback|feedback\s+for\s+(?:the\s+)?(?:above|previous|last)\s+question)\b/.test(normalized)
  ) {
    return "repeat_previous_feedback";
  }
  if (
    /\b(?:still\s+have\s+(?:a\s+|one\s+)?doubt|another\s+(?:doubt|question)|not\s+clear|still\s+unclear|don't\s+understand\s+yet|do\s+not\s+understand\s+yet|explain\s+(?:that|it)\s+again)\b/.test(normalized)
  ) {
    return "doubt";
  }
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  const hasContinueCue = /\b(?:continue|proceed|resume|go\s+ahead|go\s+on)\b/.test(normalized)
    && !/\b(?:next\s+question|move\s+on\s+to|skip|pass)\b/.test(normalized);
  const hasReadyClearCue = /\b(?:doubt\s+is\s+clear|it(?:'?s|\s+is)\s+clear|got\s+it|understood|i(?:'?m|\s+am)\s+ready(?:\s+for\s+(?:the\s+(?:next\s+)?question|the\s+interview))?)\b/.test(normalized);
  if (
    awaitingConfirmation
    && (
      (wordCount <= 12 && (hasContinueCue || hasReadyClearCue))
      || /^(?:yes|yeah|yep|yup|sure|ok|okay|ready|clear)[.!?\s]*$/.test(normalized)
      || /^(?:yes|yeah|yep|yup|sure|ok|okay)\b.*\b(?:continue(?:\s+(?:the|with\s+the)\s+question)?|ready|go\s+ahead)\b/.test(normalized)
    )
  ) {
    return "confirm_continue";
  }
  if (/^(?:please\s+)?(?:you\s+)?(?:can\s+)?continue(?:\s+(?:the\s+|your\s+)?(?:explanation|feedback|interview|question))?(?:[,\s]+please)?[.!?\s]*$/.test(normalized)) {
    return "repeat_question";
  }
  if (/\b(?:repeat|say\s+(?:that|the\s+question)\s+again|pardon|didn't\s+(?:hear|catch)\s+(?:that|the\s+question)|one\s+more\s+time)\b/.test(normalized)) {
    return "repeat_question";
  }
  if (
    wordCount <= 12
    && /\b(?:moment|second|minute|time)\s+to\s+think\b|\b(?:let\s+me\s+think|give\s+me\s+(?:a\s+)?(?:moment|second|minute)|hold\s+on|wait\s+a\s+(?:moment|second))\b/.test(normalized)
  ) {
    return "thinking_time";
  }
  if (
    /\b(?:give\s+(?:me\s+)?a\s+hint|provide\s+(?:a\s+)?(?:hint|clue)|any\s+hint|need\s+a\s+(?:hint|clue)|a\s+hint|\bclue\b|where\s+to\s+start)\b/.test(normalized)
  ) {
    return "hint";
  }
  const isInabilityBecause = !/\b(?:but|however|though)\b/.test(normalized)
    && /^(?:i\s+)?(?:don't|do\s+not)\s+know\s+(?:the\s+)?answer\s+because\b/.test(normalized);
  const isStandaloneInability = isInabilityBecause || (
    wordCount <= 10
    && !/\b(?:but|because|however|though|since)\b/.test(normalized)
    && /\b(?:(?:i\s+)?(?:don't|do\s+not)\s+know(?:\s+(?:the\s+)?(?:answer|this|that|it))?|(?:i\s+am|i'm)\s+not\s+sure|(?:i\s+)?have\s+no\s+idea|(?:i\s+am|i'm)\s+unable\s+to\s+answer)\b/.test(normalized)
  );
  if (
    isStandaloneInability
    || /\b(?:didn't|don't|do\s+not)\s+understand\b/.test(normalized)
    || /\b(?:clarify|clarification|elaborate|rephrase|simplify|what\s+do\s+you\s+mean|i\s+have\s+(?:a\s+|one\s+)?doubt|doubt|hold\s+this\s+question|you\s+did\s+not\s+explain)\b/.test(normalized)
    || /\b(?:can|could|would)\s+you\b.*\b(?:explain|teach|tell\s+me|give\s+(?:me\s+)?an?\s+example|provide\s+an?\s+example|show\s+an?\s+example)\b/.test(normalized)
    || /^(?:can|could|would)\s+you\s+(?:please\s+)?answer(?:\s+(?:this|that|the\s+question|it))?[.!?\s]*$/.test(normalized)
    || /\bwhat\s+(?:is|are)\s+(?:the\s+)?differences?\s+between\b/.test(normalized)
    || /\bshow\s+me\s+how\s+to\b/.test(normalized)
    || /\b(?:tell\s+me\s+(?:more\s+)?about|explain\s+(?:me\s+)?about|what\s+are\s+(?:the\s+)?(?:major\s+)?features|need\s+(?:a\s+)?(?:simple\s+)?explanation|explain\s+how\s+(?:this|it)\s+works|teach\s+me\s+this)\b/.test(normalized)
    || /\bplease\s+explain\b/.test(normalized)
    || (
      wordCount <= 10
      && /^explain\s+(?:the\s+|a\s+|an\s+|me\s+(?:the\s+|about\s+)?)?[a-z0-9]/.test(normalized)
      && !/\b(?:because|means|refers\s+to|allows|is\s+used\s+to|is\s+used\s+for)\b/.test(normalized)
    )
    || /\bwhat\s+(?:does|do)\s+.+\s+mean\b/.test(normalized)
  ) {
    return "doubt";
  }
  return "interview_answer";
}

function buildEvaluationFeedback(result: MockInterviewAnswerResult, timedOut?: boolean): string {
  if (timedOut) return "Time expired - no answer submitted.";
  const verdict = String(result.answered_question_verdict?.verdict || result.verdict || "").toLowerCase();
  const reason = String(result.answered_question_verdict?.reason || result.verdict_reason || "").trim();
  const ideal = String(result.ideal_answer || "").trim();
  if (verdict === "correct") {
    return reason ? `Correct! ${reason}` : "Correct! You explained that clearly.";
  }
  if (verdict === "partial") {
    return reason
      ? `Partially correct. ${reason}`
      : "Partially correct. You covered part of the concept, though a key detail was missing.";
  }
  if (verdict === "wrong") {
    return `Not exactly. ${reason || ideal || "Let's review the key concept in your final report."}`;
  }
  return "Thanks for your answer.";
}
