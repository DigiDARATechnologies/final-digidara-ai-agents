import type { ChatOption, User } from "../types";
import {
  analyzeMockInterviewResume, endMockInterview, ensureMockInterviewSession, exitMockInterview, getActiveMockInterview, startMockInterview, submitMockInterviewAnswer,
  type MockInterviewExit, type MockInterviewQuestion, type MockInterviewResumeContext, type MockInterviewSummary,
} from "./mockInterviewApi";
import { beginnerToAdvanced, displayRole, learnerGoal } from "./learnerContext";
import { levelDifficulty, takeAssessmentLaunch, type AssessmentLaunch } from "./proctoring";

export type MockInterviewStep = "choose_round" | "choose_mode" | "choose_role" | "awaiting_role" | "awaiting_role_skills" | "awaiting_subject" | "awaiting_resume" | "choose_difficulty" | "choose_question_count" | "in_interview" | "report_pending" | "completed" | "error";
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
  resumeName?: string;
  resumeContext?: MockInterviewResumeContext;
  difficulty?: "beginner" | "intermediate" | "advanced";
  questionCount?: 5 | 10 | 15;
  interviewId?: number;
  question?: string;
  questionOrder?: number;
  realQuestionIndex?: number;
  totalQuestions?: number;
  summary?: MockInterviewSummary;
  error?: string;
  /** An assessment link's attempt: the interview is proctored with its settings. */
  proctorSessionId?: string;
  assessmentTitle?: string;
}
export interface MockInterviewMessage { text: string; options?: ChatOption[]; }
export interface MockInterviewFlowResult { state: MockInterviewFlowState; messages: MockInterviewMessage[]; }
export interface MockInterviewAnswerTiming { timeTakenSec: number; timedOut?: boolean; }

export const createInitialMockInterviewState = (): MockInterviewFlowState => ({ step: "choose_round" });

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


function questionMessage(question: string, order: number, total?: number, realIndex?: number): MockInterviewMessage {
  const heading = `Question ${realIndex ?? order}${total ? ` of ${total}` : ""}`;
  return { text: `${heading}:\n\n${question}`, options: exitOption };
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
    const intro = q.resumed_existing ? "Resuming your interview in progress." : "Your interview has started. The question will be read aloud; you can speak or type your answer.";
    return { state: next, messages: [{ text: intro }, questionMessage(q.question, q.question_order, q.total_questions, next.realQuestionIndex)] };
  } catch (error) {
    return { state: { ...state, step: "choose_question_count", error: errorText(error) }, messages: [{ text: `I couldn't start the interview: ${errorText(error)}. ${HOW_MANY}`, options: questionCountChoices }] };
  }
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
      state: { ...state, step: "completed", summary, question: undefined },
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
  const state = createInitialMockInterviewState();
  const launch = takeAssessmentLaunch();
  try {
    const session = await ensureMockInterviewSession(user.id, user.name, user.email);
    if (launch) return beginAssessment(session.sessionToken, launch);
    try {
      const active = await getActiveMockInterview(session.sessionToken);
      if (active.active && active.question && active.interview_id) {
        const resumed: MockInterviewFlowState = {
          step: "in_interview", sessionToken: session.sessionToken,
          roundType: active.round_type === "hr" ? "hr" : "technical",
          interviewMode: active.interview_mode ?? "course",
          roleName: active.role_name ?? undefined,
          difficulty: active.difficulty ?? "intermediate",
          interviewId: active.interview_id, question: active.question,
          questionOrder: active.question_order, realQuestionIndex: active.real_question_index ?? active.question_order,
          totalQuestions: active.total_questions,
          questionCount: active.total_questions === 5 || active.total_questions === 10 || active.total_questions === 15
            ? active.total_questions : undefined,
        };
        return { state: resumed, messages: [
          { text: "You have an interview in progress. Let's continue where you left off." },
          questionMessage(active.question, active.question_order, active.total_questions, resumed.realQuestionIndex),
        ] };
      }
    } catch { /* Setup remains available if the optional resume check fails. */ }
    return {
      state: { ...state, sessionToken: session.sessionToken },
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
    return {
      state: {
        ...state, step: "choose_question_count", previousStep: "awaiting_resume",
        roundType: "technical", interviewMode: "role", roleName: targetRole,
        customRoleSkills: skills.length ? skills : ["resume experience"],
        resumeName: file.name, resumeContext, difficulty: learnerDifficulty(), error: undefined,
      },
      messages: [{ text: `I analyzed your resume. The interview will cover ${focus} for ${targetRole}, including questions about your own projects and experience where available. ${HOW_MANY}`, options: questionCountChoices }],
    };
  } catch (error) {
    return { state, messages: [{ text: `I couldn't read that resume: ${errorText(error)} Upload a PDF, DOCX, or TXT file and try again.` }] };
  }
}

export async function handleMockInterviewText(state: MockInterviewFlowState, user: User, rawText: string, timing?: MockInterviewAnswerTiming): Promise<MockInterviewFlowResult> {
  const text = rawText.trim();
  const value = text.toLowerCase();

  if (!state.sessionToken) return openMockInterviewChat(user);
  if (value === "restart" || value === "retry" || state.step === "completed" || state.step === "error") return openMockInterviewChat(user);

  if ((value === "back_selection" || value === "back") && ["choose_mode", "choose_role", "awaiting_role", "awaiting_role_skills", "awaiting_subject", "awaiting_resume", "choose_question_count"].includes(state.step)) {
    const fallback: Partial<Record<MockInterviewStep, MockInterviewStep>> = {
      choose_mode: "choose_round",
      choose_role: "choose_mode",
      awaiting_role: state.interviewMode === "role" ? "choose_mode" : "choose_role",
      awaiting_role_skills: "awaiting_role",
      awaiting_subject: "choose_mode",
      awaiting_resume: "choose_mode",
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
        choose_question_count: { text: HOW_MANY, options: questionCountChoices },
      };
      return { state: { ...state, step: destination, previousStep: undefined, error: undefined }, messages: [prompt[destination] ?? { text: "Choose an interview option.", options: openingOptions() }] };
    }
  }

  if (state.step === "choose_round") {
    const goal = learnerGoal();
    const difficulty = learnerDifficulty();
    if (value === "profile_role" && goal) {
      return {
        state: { ...state, roundType: "technical", interviewMode: "role", roleName: displayRole(goal.targetRole), difficulty, step: "choose_question_count", previousStep: "choose_round" },
        messages: [{ text: `${displayRole(goal.targetRole)} interview. ${HOW_MANY}`, options: questionCountChoices }],
      };
    }
    if (value.startsWith(SKILL_PREFIX) && goal) {
      const skill = text.slice(SKILL_PREFIX.length).trim();
      if (skill) {
        return {
          state: { ...state, roundType: "technical", interviewMode: "custom_topic", subject: skill, difficulty, step: "choose_question_count", previousStep: "choose_round" },
          messages: [{ text: `${displayRole(skill)} interview for ${displayRole(goal.targetRole)} roles. ${HOW_MANY}`, options: questionCountChoices }],
        };
      }
    }
    if (value === "resume_upload") return { state: { ...state, roundType: "technical", interviewMode: "role", step: "awaiting_resume", previousStep: "choose_round" }, messages: [{ text: "Attach your resume as a text-based PDF, DOCX, or TXT file up to 5 MB, then press Send. I’ll use its skills, projects, work experience, and internships to build the interview.", options: [backOption] }] };
    if (value === "hr") return { state: { ...state, roundType: "hr", interviewMode: "course", difficulty, step: "choose_question_count", previousStep: "choose_round" }, messages: [{ text: `HR interview${goal ? ` for ${displayRole(goal.targetRole)} roles` : ""}. ${HOW_MANY}`, options: questionCountChoices }] };
    if (value === "technical") return { state: { ...state, roundType: "technical", step: "choose_mode", previousStep: "choose_round" }, messages: [{ text: "Would you like questions for a job role, custom topics, or a custom role and skills?", options: [...modeOptions, backOption] }] };
    return { state, messages: [{ text: "Please choose an interview type.", options: openingOptions() }] };
  }

  if (state.step === "choose_mode") {
    if (value === "role") return { state: { ...state, interviewMode: "role", step: "choose_role", previousStep: "choose_mode" }, messages: [{ text: "Choose a job role or enter your own.", options: [...roleChoices(), backOption] }] };
    if (value === "custom_topic") return { state: { ...state, interviewMode: "custom_topic", step: "awaiting_subject", previousStep: "choose_mode" }, messages: [{ text: "Enter one or more technical topics, separated by commas or new lines (up to 10). For example: Python, REST APIs, and PostgreSQL.", options: [backOption] }] };
    if (value === "custom_role") return { state: { ...state, interviewMode: "role", step: "awaiting_role", previousStep: "choose_mode" }, messages: [{ text: "Enter the job role you want to practise (up to 150 characters). I’ll ask for its required skills next.", options: [backOption] }] };
    return { state, messages: [{ text: "Choose an interview option.", options: [...modeOptions, backOption] }] };
  }

  if (state.step === "choose_role") {
    if (value === "custom_role") return { state: { ...state, step: "awaiting_role", previousStep: "choose_role" }, messages: [{ text: "Enter the job role you want to practise (up to 150 characters). I’ll ask for its required skills next.", options: [backOption] }] };
    const selected = roleChoices().find((option) => option.value.toLowerCase() === value && option.value !== "custom_role");
    if (selected) return { state: { ...state, roleName: selected.value, difficulty: learnerDifficulty(), step: "choose_question_count", previousStep: "choose_role" }, messages: [{ text: `Great. ${selected.value} interview. ${HOW_MANY}`, options: questionCountChoices }] };
    return { state, messages: [{ text: "Choose a listed role, or go Back and select Custom role + skills for a role you define.", options: [...roleChoices(), backOption] }] };
  }

  if (state.step === "awaiting_role") {
    if (!text || text.length > 150) return { state, messages: [{ text: "Enter a job role name of up to 150 characters.", options: [backOption] }] };
    return { state: { ...state, roleName: text, customRoleSkills: undefined, step: "awaiting_role_skills", previousStep: "awaiting_role" }, messages: [{ text: `What required skills should this ${text} interview cover? Enter 1–10 skills separated by commas or new lines.`, options: [backOption] }] };
  }

  if (state.step === "awaiting_role_skills") {
    const skills = parseCustomItems(text);
    if (!skills.length || skills.length > 10 || skills.some((skill) => skill.length > 150)) {
      return { state, messages: [{ text: "Enter between 1 and 10 skills. Separate them with commas or new lines; each skill can be up to 150 characters.", options: [backOption] }] };
    }
    return { state: { ...state, customRoleSkills: skills, difficulty: learnerDifficulty(), step: "choose_question_count", previousStep: "awaiting_role_skills" }, messages: [{ text: `${state.roleName} interview focused on ${skills.join(", ")}. ${HOW_MANY}`, options: questionCountChoices }] };
  }

  if (state.step === "awaiting_subject") {
    const topics = parseCustomItems(text);
    if (!topics.length || topics.length > 10 || topics.some((topic) => topic.length > 150)) {
      return { state, messages: [{ text: "Enter between 1 and 10 topics. Separate them with commas or new lines; each topic can be up to 150 characters.", options: [backOption] }] };
    }
    return { state: { ...state, subject: topics[0], topics, difficulty: learnerDifficulty(), step: "choose_question_count", previousStep: "awaiting_subject" }, messages: [{ text: `Interview topics: ${topics.join(", ")}. ${HOW_MANY}`, options: questionCountChoices }] };
  }

  if (state.step === "choose_difficulty") {
    // A chat saved before levels were automatic: carry on at the learner's level.
    return { state: { ...state, difficulty: learnerDifficulty(), step: "choose_question_count", previousStep: "choose_round" }, messages: [{ text: HOW_MANY, options: questionCountChoices }] };
  }

  if (state.step === "choose_question_count") {
    if (value === "5" || value === "10" || value === "15") {
      const questionCount = Number(value) as 5 | 10 | 15;
      return begin({ ...state, questionCount }, state.difficulty ?? learnerDifficulty(), questionCount);
    }
    return { state, messages: [{ text: "Choose 5, 10, or 15 questions.", options: questionCountChoices }] };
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
    if (value === "exit_interview" || value === "exit_interview_inactive") {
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
    try {
      const submit = () => submitMockInterviewAnswer(state.sessionToken!, state.interviewId!, state.questionOrder!, text, timing?.timeTakenSec, timing?.timedOut);
      // One slow moment must not stop the interview. The server keeps an answer
      // once, so sending it again is safe.
      const result = await submit().catch(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, SAVE_RETRY_MS));
        return submit();
      });
      // Evaluation is performed in the final batch. Keep every turn's UI
      // consistent even if an older backend happens to return an immediate
      // verdict for one answer.
      const feedback: MockInterviewMessage[] = [{
        text: timing?.timedOut
          ? "Time expired - no answer submitted."
          : "Answer saved. Detailed feedback will appear in your final report.",
      }];
      if (result.done || !result.question) {
        const completed = await finish(state);
        return { ...completed, messages: [...feedback, ...completed.messages] };
      }
      const order = result.question_order ?? state.questionOrder + 1;
      const realIndex = result.real_question_index ?? (state.realQuestionIndex ?? state.questionOrder) + 1;
      const next: MockInterviewFlowState = {
        ...state, question: result.question, questionOrder: order, realQuestionIndex: realIndex,
        totalQuestions: result.total_questions ?? state.totalQuestions,
      };
      return { state: next, messages: [...feedback, questionMessage(result.question, order, next.totalQuestions, realIndex)] };
    } catch (error) {
      return { state, messages: [{ text: `I couldn't save that answer: ${errorText(error)} Please retry.` }] };
    }
  }

  return openMockInterviewChat(user);
}
