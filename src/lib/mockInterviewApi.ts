import { gatewayInvokeUrl, invokeAgent } from "./gatewayClient";
import { audioBlobToBase64, baseAudioType } from "./voiceCapture";

const INVOKE_URL = gatewayInvokeUrl(import.meta.env.VITE_MOCK_INTERVIEW_AGENT_NAME, "mock_interview_agent");
const TIMEOUT_MS = Number(import.meta.env.VITE_MOCK_INTERVIEW_TIMEOUT_MS || 190000);

export interface MockInterviewQuestion {
  active?: boolean;
  interview_id: number;
  question_order: number;
  question: string;
  total_questions?: number;
  round_type?: string;
  interview_mode?: "course" | "custom_topic" | "role" | "weak_topic_practice";
  interview_style?: MockInterviewStyle;
  role_name?: string | null;
  difficulty?: "beginner" | "intermediate" | "advanced";
  resumed_existing?: boolean;
  /** Resumed an interview whose answers are all in; only its report is missing. */
  awaiting_report?: boolean;
  real_question_index?: number;
  is_followup?: boolean;
  /** Complete server-persisted main-question plan; rendered one question at a time. */
  question_plan?: Array<{
    question_order: number;
    question: string;
    topic_area?: string | null;
    subject_tag?: string | null;
    is_followup: false;
  }>;
}

/** "conversational": the interviewer reacts, asks follow-ups, and answers the
 * candidate's own questions (agents/mock_interview_agent/backend/routes/conversation.py). */
export type MockInterviewStyle = "standard" | "conversational";

export interface MockInterviewTurnResult {
  /** intro: greeting; stay: answered the candidate's question; follow_up: asked a
   * follow-up; next: moved to the next main question; closing: the candidate's
   * questions at the end; done: get the report. */
  action: "intro" | "stay" | "follow_up" | "next" | "closing" | "done";
  reply: string;
  done?: boolean;
  question?: string | null;
  question_order?: number | null;
  total_questions?: number;
  real_question_index?: number;
}

export interface MockInterviewConversation {
  interview_style: MockInterviewStyle;
  phase: "question" | "closing";
  question_order?: number | null;
  messages: Array<{ role: "interviewer" | "candidate"; kind: string; content: string; question_order?: number | null }>;
}

export interface MockInterviewAnswerResult {
  done?: boolean;
  verdict?: string | null;
  verdict_reason?: string | null;
  ideal_answer?: string | null;
  question?: string;
  question_order?: number;
  total_questions?: number;
  is_followup?: boolean;
  real_question_index?: number;
  answered_question_verdict?: { verdict?: string | null; reason?: string | null };
}

export interface MockInterviewResumeContext {
  skills: string[];
  projects: string[];
  experience: string[];
  internships: string[];
  target_role?: string;
}

export interface MockInterviewSummary {
  provisional?: boolean;
  report_status?: "provisional" | "completed";
  retryable?: boolean;
  report_message?: string;
  proctoring_note?: string;
  interview_id?: number;
  total_marks?: number;
  max_marks?: number;
  status_counts?: {
    correct?: number;
    partially_correct?: number;
    incorrect?: number;
    skipped?: number;
    revealed?: number;
    timed_out?: number;
  };
  overall_score?: number | null;
  technical_accuracy?: number | null;
  communication_clarity?: number | null;
  confidence?: number | null;
  strengths?: string;
  weaknesses?: string;
  feedback?: string;
  subject_breakdown?: {
    weak_subjects?: string[];
    strong_subjects?: string[];
    subjects?: Array<{ subject?: string; status?: string; score?: number }>;
  } | null;
  scorecard?: Array<{
    question_number?: number;
    question?: string;
    answer?: string;
    verdict?: string;
    verdict_reason?: string;
    ideal_answer?: string;
    marks?: number | null;
    status?: string;
  }>;
}

function invoke<T>(action: string, payload: Record<string, unknown>, timeoutMs = TIMEOUT_MS): Promise<T> {
  return invokeAgent<T>(INVOKE_URL, action, payload, 1, timeoutMs);
}

export async function checkMockInterviewHealth(): Promise<boolean> {
  try { return (await invoke<{ status: string }>("health", {})).status === "ok"; } catch { return false; }
}

export async function ensureMockInterviewSession(userId: string, name: string, email: string) {
  return invoke<{ sessionToken: string; student_id: number }>("ensure_session", { user_id: userId, name, email });
}

export function getActiveMockInterview(sessionToken: string) {
  return invoke<MockInterviewQuestion | { active: false }>("active_interview", { sessionToken });
}

export function startMockInterview(sessionToken: string, input: {
  round_type: "technical" | "hr";
  subject?: string;
  role_name?: string;
  resolved_subjects?: string[];
  resume_context?: MockInterviewResumeContext;
  difficulty: string;
  interview_mode: "course" | "custom_topic" | "role" | "weak_topic_practice";
  num_questions: 5 | 10 | 15;
  interview_style?: MockInterviewStyle;
}) {
  return invoke<MockInterviewQuestion>("start_interview", { sessionToken, ...input });
}

export async function analyzeMockInterviewResume(sessionToken: string, file: File): Promise<MockInterviewResumeContext> {
  if (!file || file.size === 0) throw new Error("The selected resume is empty.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Upload a resume smaller than 5 MB.");
  if (!/\.(pdf|docx|txt)$/i.test(file.name)) throw new Error("Upload a PDF, DOCX, or TXT resume.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return invoke<MockInterviewResumeContext>("analyze_resume", {
    sessionToken,
    filename: file.name,
    file_data: btoa(binary),
  }, 60_000);
}

export interface SubmitMockInterviewAnswerOptions {
  prepareReveal?: boolean;
  reveal?: boolean;
  skipped?: boolean;
}

export function submitMockInterviewAnswer(
  sessionToken: string,
  interviewId: number,
  questionOrder: number,
  answer: string,
  timeTakenSec = 0,
  timedOut = false,
  options?: SubmitMockInterviewAnswerOptions,
) {
  return invoke<MockInterviewAnswerResult>("submit_answer", {
    sessionToken, interview_id: interviewId, question_order: questionOrder,
    answer, time_taken_sec: Math.max(0, Math.min(600, Math.round(timeTakenSec))),
    timed_out: timedOut,
    ...(options?.prepareReveal ? { prepare_reveal: true } : {}),
    ...(options?.reveal ? { reveal: true } : {}),
    ...(options?.skipped ? { skipped: true } : {}),
    immediate_evaluation: true,
  });
}

/** One turn of a conversational interview: the candidate's message (an answer
 * or a question), silence ("timeout"), or "finish" during the closing questions. */
export function mockInterviewTurn(sessionToken: string, interviewId: number, input: {
  kind: "intro" | "message" | "timeout" | "finish";
  message?: string;
  questionOrder?: number;
  timeTakenSec?: number;
}) {
  return invoke<MockInterviewTurnResult>("interview_turn", {
    sessionToken, interview_id: interviewId, kind: input.kind, message: input.message ?? "",
    ...(input.questionOrder ? { question_order: input.questionOrder } : {}),
    time_taken_sec: Math.max(0, Math.min(600, Math.round(input.timeTakenSec ?? 0))),
  });
}

export function getMockInterviewConversation(sessionToken: string, interviewId: number) {
  return invoke<MockInterviewConversation>("interview_messages", { sessionToken, interview_id: interviewId });
}

export async function transcribeMockInterviewAudio(
  sessionToken: string,
  interviewId: number,
  questionOrder: number,
  audio: Blob,
  candidateName?: string,
) {
  return invoke<{ transcript: string; audio_path?: string | null }>("transcribe_audio", {
    sessionToken,
    interview_id: interviewId,
    question_order: questionOrder,
    candidate_name: candidateName?.slice(0, 100),
    audio_data: await audioBlobToBase64(audio),
    audio_type: baseAudioType(audio),
  });
}

/** Server-side transcription for the introduction and closing discussion,
 * which happen outside a scored interview question. */
export async function transcribeMockInterviewConversationAudio(sessionToken: string, audio: Blob, focus?: string, candidateName?: string): Promise<string> {
  const response = await invoke<{ transcript: string }>("transcribe_conversation", {
    sessionToken,
    focus: focus?.slice(0, 150),
    candidate_name: candidateName?.slice(0, 100),
    audio_data: await audioBlobToBase64(audio),
    audio_type: baseAudioType(audio),
  }, 60_000);
  return response.transcript;
}

/** The answer so far, transcribed while the candidate is still speaking (a
 * phone shows it live in the answer box). Nothing is saved server-side and
 * the gateway does not bill it; the answer of record is still the full
 * transcribeMockInterviewAudio call made on submit. */
export async function transcribeMockInterviewPreview(
  sessionToken: string,
  interviewId: number,
  questionOrder: number,
  audio: Blob,
) {
  return invoke<{ transcript: string }>("transcribe_preview", {
    sessionToken,
    interview_id: interviewId,
    question_order: questionOrder,
    audio_data: await audioBlobToBase64(audio),
    audio_type: baseAudioType(audio),
  });
}

export function endMockInterview(sessionToken: string, interviewId: number) {
  return invoke<MockInterviewSummary>("end_interview", { sessionToken, interview_id: interviewId });
}

export function answerMockInterviewClosingQuestion(sessionToken: string, interviewId: number, question: string, focus?: string) {
  return invoke<{ answer: string }>("answer_closing_question", {
    sessionToken, interview_id: interviewId, question, focus,
  });
}

/** An exit grades the questions already answered: their scorecard and marks
 * (out of the answered count), or score_unavailable when grading failed. */
export interface MockInterviewExit {
  status?: string;
  completed_question_count?: number;
  scorecard?: MockInterviewSummary["scorecard"];
  total_marks?: number;
  max_marks?: number;
  score_unavailable?: boolean;
}

export function exitMockInterview(sessionToken: string, interviewId: number, questionOrder?: number) {
  return invoke<MockInterviewExit>("exit_interview", { sessionToken, interview_id: interviewId, ...(questionOrder ? { question_order: questionOrder } : {}) });
}

export function clarifyMockInterviewQuestion(
  sessionToken: string,
  interviewId: number,
  currentQuestion: string,
  message: string,
  intent: "doubt" | "hint",
  focus?: string,
  history?: Array<{ role: "candidate" | "interviewer"; text: string }>,
) {
  return invoke<{ reply: string }>("clarify_question", {
    sessionToken,
    interview_id: interviewId,
    current_question: currentQuestion,
    message,
    intent,
    ...(focus ? { focus } : {}),
    ...(history?.length ? { history } : {}),
  }, 30_000);
}

export async function downloadMockInterviewReport(sessionToken: string, interviewId: number): Promise<void> {
  const report = await invoke<{ content_type: string; filename: string; data: string }>("download_report", {
    sessionToken, interview_id: interviewId,
  });
  if (report.content_type !== "application/pdf" || !report.data) throw new Error("The PDF report is unavailable.");
  const binary = atob(report.data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = report.filename || `Interview_Report_${interviewId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
