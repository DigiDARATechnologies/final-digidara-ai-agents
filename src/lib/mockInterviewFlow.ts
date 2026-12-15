import type { ChatOption, User } from "../types";
import {
  endMockInterview, ensureMockInterviewSession, exitMockInterview, getActiveMockInterview, getMockInterviewConversation, mockInterviewTurn,
  startMockInterview, submitMockInterviewAnswer,
  type MockInterviewConversation, type MockInterviewExit, type MockInterviewQuestion, type MockInterviewStyle, type MockInterviewSummary,
  type MockInterviewTurnResult,
} from "./mockInterviewApi";
import { beginnerToAdvanced, displayRole, learnerGoal } from "./learnerContext";
import { levelDifficulty, takeAssessmentLaunch, type AssessmentLaunch } from "./proctoring";

export type MockInterviewStep = "choose_round" | "choose_mode" | "choose_role" | "awaiting_role" | "awaiting_subject" | "choose_difficulty" | "choose_question_count" | "choose_style" | "in_interview" | "report_pending" | "completed" | "error";
export interface MockInterviewFlowState {
  step: MockInterviewStep;
  sessionToken?: string;
  roundType?: "technical" | "hr";
  interviewMode?: "course" | "custom_topic" | "role" | "weak_topic_practice";
  subject?: string;
  roleName?: string;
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
  /** "conversational": a two-way chat with follow-ups (assessments always use "standard"). */
  style?: MockInterviewStyle;
  /** Conversational only: answering questions, or the candidate's own questions at the end. */
  phase?: "question" | "closing";
  /** Conversational only: what the interviewer says now (read aloud), when it is not just the question. */
  prompt?: string;
  /** Conversational only: counts turns, so every reply starts a new listening session. */
  turn?: number;
}
export interface MockInterviewMessage { text: string; options?: ChatOption[]; }
export interface MockInterviewFlowResult { state: MockInterviewFlowState; messages: MockInterviewMessage[]; }
export interface MockInterviewAnswerTiming { timeTakenSec: number; timedOut?: boolean; }

export const createInitialMockInterviewState = (): MockInterviewFlowState => ({ step: "choose_round" });

const roundOptions: ChatOption[] = [
  { label: "Technical interview", value: "technical", description: "Practice a job role or technical topic." },
  { label: "HR interview", value: "hr", description: "Practice behavioural and situational questions." },
];
const modeOptions: ChatOption[] = [
  { label: "Job role", value: "role", description: "Questions across the skills for a real job." },
  { label: "Custom topic", value: "custom_topic", description: "Focus on one technical subject." },
];
const roleOptions: ChatOption[] = [
  { label: "Python Fullstack Developer", value: "Python Fullstack Developer" },
  { label: "Data Analyst", value: "Data Analyst" },
  { label: "Digital Marketing Executive", value: "Digital Marketing Executive" },
  { label: "AI Engineer", value: "AI Engineer" },
  { label: "Prompt Engineer", value: "Prompt Engineer" },
  { label: "Enter another role", value: "custom_role" },
];
const questionCountOptions: ChatOption[] = [
  { label: "5 questions", value: "5", description: "Focused practice session." },
  { label: "10 questions", value: "10", description: "Complete interview practice session." },
  { label: "15 questions", value: "15", description: "Extended interview practice session." },
];
const styleOptions: ChatOption[] = [
  { label: "Conversational interview", value: "conversational", description: "A real two-way conversation: the interviewer reacts, asks follow-ups, and answers your questions." },
  { label: "Standard interview", value: "standard", description: "One question after another, no follow-ups." },
];
const HOW_STYLE = "How would you like the interview to run?";
const CONVERSATION_TIP = "This is a conversation: answer in your own words, or ask me to repeat the question, explain a term, or give you a hint.";
const restartOption: ChatOption[] = [{ label: "Start another interview", value: "restart" }];
const finishOption: ChatOption[] = [{ label: "Finish and get my report", value: "finish_interview" }];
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
    { label: `HR interview for ${role}`, value: "hr", description: "Behavioural and situational questions for your target role." },
  ];
}

/** Every interview runs at the learner's Job Readiness level: no choice is shown. */
function learnerDifficulty(): "beginner" | "intermediate" | "advanced" {
  return beginnerToAdvanced("mock_interview_agent");
}

const HOW_MANY = "How many questions would you like?";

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
      difficulty,
      num_questions: questionCount,
      ...(state.style === "conversational" ? { interview_style: "conversational" as const } : {}),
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
    if (state.style === "conversational" || q.interview_style === "conversational") {
      return q.resumed_existing ? resumeConversation({ ...next, style: "conversational" }) : openConversation(next);
    }
    const intro = q.resumed_existing ? "Resuming your interview in progress." : "Your interview has started. The question will be read aloud; you can speak or type your answer.";
    return { state: next, messages: [{ text: intro }, questionMessage(q.question, q.question_order, q.total_questions, next.realQuestionIndex)] };
  } catch (error) {
    return { state: { ...state, step: "choose_question_count", error: errorText(error) }, messages: [{ text: `I couldn't start the interview: ${errorText(error)}. ${HOW_MANY}`, options: questionCountOptions }] };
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

/** The interviewer's greeting, then the first question. */
async function openConversation(state: MockInterviewFlowState): Promise<MockInterviewFlowResult> {
  const base: MockInterviewFlowState = { ...state, style: "conversational", phase: "question", turn: 1 };
  // A conversation has no question numbers: the question is simply asked.
  const question = { text: state.question ?? "" };
  try {
    const opening = await mockInterviewTurn(state.sessionToken!, state.interviewId!, { kind: "intro" });
    return {
      state: { ...base, prompt: [opening.reply, state.question].filter(Boolean).join(" ") },
      messages: [{ text: opening.reply || CONVERSATION_TIP }, question],
    };
  } catch {
    return { state: { ...base, prompt: state.question }, messages: [{ text: CONVERSATION_TIP }, question] };
  }
}

/** What the interviewer said since the candidate last spoke. */
function latestInterviewerLines(conversation: MockInterviewConversation): string {
  const lines: string[] = [];
  for (const message of [...conversation.messages].reverse()) {
    if (message.role === "candidate") break;
    if (message.kind !== "intro") lines.unshift(message.content);
  }
  return lines.filter(Boolean).join(" ");
}

/** Back into a conversational interview after a reload: same question, same follow-up. */
async function resumeConversation(state: MockInterviewFlowState): Promise<MockInterviewFlowResult> {
  const conversation = await getMockInterviewConversation(state.sessionToken!, state.interviewId!).catch(() => null);
  const prompt = (conversation && latestInterviewerLines(conversation)) || state.question;
  const next: MockInterviewFlowState = {
    ...state, style: "conversational", turn: (state.turn ?? 0) + 1, prompt,
    phase: conversation?.phase === "closing" ? "closing" : "question",
  };
  return {
    state: next,
    messages: [
      { text: "You have an interview in progress. Let's continue where we left off." },
      next.phase === "closing" ? { text: prompt ?? "", options: finishOption } : { text: prompt ?? "" },
    ],
  };
}

/** The interviewer's reply to one candidate turn. */
async function applyTurn(state: MockInterviewFlowState, result: MockInterviewTurnResult): Promise<MockInterviewFlowResult> {
  const turn = (state.turn ?? 0) + 1;
  if (result.action === "done" || result.done) {
    const completed = await finish({ ...state, turn });
    return { ...completed, messages: [...(result.reply ? [{ text: result.reply }] : []), ...completed.messages] };
  }
  if (result.action === "closing") {
    return { state: { ...state, phase: "closing", prompt: result.reply, turn }, messages: [{ text: result.reply, options: finishOption }] };
  }
  if (result.action === "next") {
    if (!result.question || !result.question_order) {
      const completed = await finish({ ...state, turn });
      return { ...completed, messages: [...(result.reply ? [{ text: result.reply }] : []), ...completed.messages] };
    }
    const order = result.question_order;
    const realIndex = result.real_question_index ?? (state.realQuestionIndex ?? state.questionOrder ?? 0) + 1;
    const next: MockInterviewFlowState = {
      ...state, question: result.question, questionOrder: order, realQuestionIndex: realIndex,
      totalQuestions: result.total_questions ?? state.totalQuestions, turn,
      prompt: [result.reply, result.question].filter(Boolean).join(" "),
    };
    return {
      state: next,
      messages: [...(result.reply ? [{ text: result.reply }] : []), { text: result.question }],
    };
  }
  // "stay" (answered the candidate's question) or "follow_up": same main question.
  return { state: { ...state, prompt: result.reply, turn }, messages: [{ text: result.reply }] };
}

async function conversationalTurn(state: MockInterviewFlowState, text: string, timing?: MockInterviewAnswerTiming): Promise<MockInterviewFlowResult> {
  const closing = state.phase === "closing";
  const silent = !text && Boolean(timing?.timedOut);
  if (!text && !silent) return { state, messages: [{ text: "Speak or type something before sending." }] };
  const send = () => mockInterviewTurn(state.sessionToken!, state.interviewId!, {
    kind: silent ? (closing ? "finish" : "timeout") : "message",
    message: text,
    questionOrder: closing ? undefined : state.questionOrder,
    timeTakenSec: timing?.timeTakenSec,
  });
  try {
    // The server replays a turn it already handled, so sending again is safe.
    const result = await send().catch(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, SAVE_RETRY_MS));
      return send();
    });
    return applyTurn(state, result);
  } catch (error) {
    const prompt = "Sorry, I couldn't hear that properly on my side. Could you say it again?";
    return {
      state: { ...state, prompt, turn: (state.turn ?? 0) + 1 },
      messages: [{ text: `${prompt} (${errorText(error)})`, ...(closing ? { options: finishOption } : {}) }],
    };
  }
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
        if (active.interview_style === "conversational") return resumeConversation(resumed);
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

export async function handleMockInterviewText(state: MockInterviewFlowState, user: User, rawText: string, timing?: MockInterviewAnswerTiming): Promise<MockInterviewFlowResult> {
  const text = rawText.trim();
  const value = text.toLowerCase();

  if (!state.sessionToken) return openMockInterviewChat(user);
  if (value === "restart" || value === "retry" || state.step === "completed" || state.step === "error") return openMockInterviewChat(user);

  if (state.step === "choose_round") {
    const goal = learnerGoal();
    const difficulty = learnerDifficulty();
    if (value === "profile_role" && goal) {
      return {
        state: { ...state, roundType: "technical", interviewMode: "role", roleName: displayRole(goal.targetRole), difficulty, step: "choose_question_count" },
        messages: [{ text: `${displayRole(goal.targetRole)} interview. ${HOW_MANY}`, options: questionCountOptions }],
      };
    }
    if (value.startsWith(SKILL_PREFIX) && goal) {
      const skill = text.slice(SKILL_PREFIX.length).trim();
      if (skill) {
        return {
          state: { ...state, roundType: "technical", interviewMode: "custom_topic", subject: skill, difficulty, step: "choose_question_count" },
          messages: [{ text: `${displayRole(skill)} interview for ${displayRole(goal.targetRole)} roles. ${HOW_MANY}`, options: questionCountOptions }],
        };
      }
    }
    if (value === "hr") return { state: { ...state, roundType: "hr", interviewMode: "course", difficulty, step: "choose_question_count" }, messages: [{ text: `HR interview${goal ? ` for ${displayRole(goal.targetRole)} roles` : ""}. ${HOW_MANY}`, options: questionCountOptions }] };
    if (value === "technical") return { state: { ...state, roundType: "technical", step: "choose_mode" }, messages: [{ text: "Would you like questions for a job role or one technical topic?", options: modeOptions }] };
    return { state, messages: [{ text: "Please choose an interview type.", options: openingOptions() }] };
  }

  if (state.step === "choose_mode") {
    if (value === "role") return { state: { ...state, interviewMode: "role", step: "choose_role" }, messages: [{ text: "Choose a job role or enter your own.", options: roleChoices() }] };
    if (value === "custom_topic") return { state: { ...state, interviewMode: "custom_topic", step: "awaiting_subject" }, messages: [{ text: "Which technical topic should I interview you on? For example, Python, React, or MySQL." }] };
    return { state, messages: [{ text: "Choose a job role or custom topic.", options: modeOptions }] };
  }

  if (state.step === "choose_role") {
    if (value === "custom_role") return { state: { ...state, step: "awaiting_role" }, messages: [{ text: "Enter the job role you want to practise (up to 150 characters)." }] };
    const selected = roleChoices().find((option) => option.value.toLowerCase() === value && option.value !== "custom_role");
    if (selected) return { state: { ...state, roleName: selected.value, difficulty: learnerDifficulty(), step: "choose_question_count" }, messages: [{ text: `Great. ${selected.value} interview. ${HOW_MANY}`, options: questionCountOptions }] };
    return { state, messages: [{ text: "Choose a listed role or select Enter another role.", options: roleChoices() }] };
  }

  if (state.step === "awaiting_role" || state.step === "awaiting_subject") {
    if (!text || text.length > 150) return { state, messages: [{ text: "Enter a name of up to 150 characters." }] };
    const next = state.step === "awaiting_role" ? { roleName: text } : { subject: text };
    return { state: { ...state, ...next, difficulty: learnerDifficulty(), step: "choose_question_count" }, messages: [{ text: `${text} interview. ${HOW_MANY}`, options: questionCountOptions }] };
  }

  if (state.step === "choose_difficulty") {
    // A chat saved before levels were automatic: carry on at the learner's level.
    return { state: { ...state, difficulty: learnerDifficulty(), step: "choose_question_count" }, messages: [{ text: HOW_MANY, options: questionCountOptions }] };
  }

  if (state.step === "choose_question_count") {
    if (value === "5" || value === "10" || value === "15") {
      const questionCount = Number(value) as 5 | 10 | 15;
      return { state: { ...state, questionCount, step: "choose_style" }, messages: [{ text: HOW_STYLE, options: styleOptions }] };
    }
    return { state, messages: [{ text: "Choose 5, 10, or 15 questions.", options: questionCountOptions }] };
  }

  if (state.step === "choose_style") {
    if (value === "conversational" || value === "standard") {
      const questionCount = state.questionCount ?? 10;
      return begin({ ...state, style: value }, state.difficulty ?? learnerDifficulty(), questionCount);
    }
    return { state, messages: [{ text: HOW_STYLE, options: styleOptions }] };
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
    if (state.style === "conversational") {
      if (state.phase === "closing" && (value === "finish_interview" || value === "exit_interview" || value === "exit_interview_inactive")) {
        // Every answer is in: leaving now just ends the candidate's questions and makes the report.
        const goodbye = await mockInterviewTurn(state.sessionToken, state.interviewId, { kind: "finish" }).catch(() => null);
        const completed = await finish(state);
        return { ...completed, messages: [...(goodbye?.reply ? [{ text: goodbye.reply }] : []), ...completed.messages] };
      }
      if (value !== "exit_interview" && value !== "exit_interview_inactive") return conversationalTurn(state, text, timing);
      // Leaving a conversation early: it ends there and the whole conversation so far
      // is scored. With nothing answered yet there is nothing to score, so it just exits.
      const wrapped = await mockInterviewTurn(state.sessionToken, state.interviewId, { kind: "finish", timeTakenSec: timing?.timeTakenSec }).catch(() => null);
      if (wrapped && (wrapped.action === "done" || wrapped.done)) return applyTurn(state, wrapped);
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
