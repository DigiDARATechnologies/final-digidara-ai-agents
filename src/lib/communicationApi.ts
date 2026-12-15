import { gatewayInvokeUrl, invokeAgent } from "./gatewayClient";
import { audioBlobToBase64, baseAudioType } from "./voiceCapture";

const INVOKE_URL = gatewayInvokeUrl(import.meta.env.VITE_COMMUNICATION_AGENT_NAME, "communication_agent");
const WRITING_CHAT_FINISH_TIMEOUT_MS = Number(import.meta.env.VITE_WRITING_CHAT_FINISH_TIMEOUT_MS) || 180_000;

function invoke<T>(action: string, payload: Record<string, unknown> = {}, timeoutMs?: number): Promise<T> {
  return invokeAgent<T>(INVOKE_URL, action, payload, 1, timeoutMs);
}

export async function checkCommunicationHealth(): Promise<boolean> {
  try {
    const result = await invoke<{ status: string }>("health");
    return result.status === "ok";
  } catch {
    return false;
  }
}

export interface CommunicationUser {
  id: number;
  name: string;
  email: string;
  total_xp: number;
}

export interface BridgeIdentityResult {
  user: CommunicationUser;
  authToken: string;
}

export function bridgeIdentity(name: string, email: string) {
  return invoke<BridgeIdentityResult>("bridge_identity", { name, email });
}

export type Difficulty = "easy" | "medium" | "hard";

export interface DashboardData {
  sessions_completed: number;
  overall_score: number | null;
  speaking_average: number | null;
  speaking_completed: number;
  writing_average: number | null;
  writing_completed: number;
  pronunciation_average: number | null;
  pronunciation_completed: number;
  best_skill: { label: string; average: number | null };
  needs_work: { label: string; average: number | null };
  recent_activity: Array<Record<string, any>>;
  [key: string]: any;
}

export function getDashboard(authToken: string) {
  return invoke<DashboardData>("dashboard", { authToken });
}

export function getDailyChallengeToday(authToken: string) {
  return invoke<Record<string, any>>("daily_challenge_today", { authToken });
}

export function getHistory(authToken: string, page = 1) {
  return invoke<{ items: Array<Record<string, any>>; pagination: Record<string, any> }>("history_list", {
    authToken,
    page,
    per_page: 10,
  });
}

// ── Writing ────────────────────────────────────────────────────────────────

export interface WritingTurnResult {
  session_id: number;
  turn_id?: number;
  submitted_turn_id?: number;
  turn_number: number;
  total_turns: number;
  prompt?: string;
  mode: string;
  difficulty: string;
  topic_title?: string;
  done?: boolean;
  feedback?: {
    short_feedback?: string;
    feedback?: string;
    scores?: Record<string, number | null>;
    corrected_answer?: string;
    better_natural_answer?: string;
    mistakes?: Array<{ incorrect?: string; correct?: string; explanation?: string; type?: string }>;
    /** "incorrect phrase" → "corrected phrase" — reason, one string per correction. */
    mistake_points?: string[];
    vocabulary_suggestions?: Array<{ original?: string; suggestion?: string; example?: string }>;
  };
  last_turn_scores?: Record<string, any>;
}

export function startWriting(
  authToken: string,
  opts: { mode: "topic" | "daily"; difficulty: Difficulty; topicTitle?: string; topicDescription?: string },
) {
  return invoke<WritingTurnResult>("writing_start", {
    authToken,
    mode: opts.mode,
    difficulty: opts.difficulty,
    topic_source: opts.mode === "topic" ? "custom" : undefined,
    topic_title: opts.topicTitle,
    topic_description: opts.topicDescription,
  });
}

export function respondWriting(authToken: string, sessionId: number, answer: string, finalizeAfterSubmission = false, rewrite = false) {
  return invoke<WritingTurnResult>("writing_respond", {
    authToken, session_id: sessionId, answer, finalize_after_submission: finalizeAfterSubmission, ...(rewrite ? { rewrite: true } : {}),
  });
}

/** End a "Chat with AI" writing conversation: the server evaluates each of the
 * learner's messages and saves a completed session that has a PDF report. */
export function finishWritingChat(
  authToken: string,
  topic: string,
  difficulty: Difficulty,
  history: Array<{ role: "assistant" | "user"; text: string }>,
) {
  return invoke<{ session_id: number; overall_score?: number | null; summary_feedback?: string; total_turns: number }>(
    "writing_chat_finish", { authToken, topic, difficulty, history }, WRITING_CHAT_FINISH_TIMEOUT_MS,
  );
}

export function endWriting(authToken: string, sessionId: number) {
  return invoke<Record<string, any>>("writing_end", { authToken, session_id: sessionId });
}
export async function downloadWritingReportPdf(authToken: string, sessionId: number): Promise<void> {
  const result = await invoke<{ success: boolean; session_id: number; filename: string; pdf_base64: string }>(
    "writing_report_pdf",
    { authToken, session_id: sessionId, format: "json" },
  );

  if (!result?.pdf_base64) {
    throw new Error("PDF report generation did not return data.");
  }

  const binaryString = window.atob(result.pdf_base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = result.filename || `Writing_Report_${sessionId}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}


export function writingChat(
  authToken: string,
  topic: string,
  difficulty: Difficulty,
  history: Array<{ role: "assistant" | "user"; text: string }>,
) {
  return invoke<{ reply: string; reaction?: string; next_question?: string; corrected_answer?: string | null }>("writing_chat", { authToken, topic, difficulty, history });
}

// ── Speaking ───────────────────────────────────────────────────────────────

export interface SpeakingTurnResult {
  session_id: number;
  turn_number?: number;
  total_turns?: number;
  next_question?: string;
  done?: boolean;
  message?: string;
  feedback?: {
    scores?: Record<string, number | null>;
    explanation?: string;
    status?: string;
    reaction?: string;
    severity?: "none" | "minor" | "medium" | "major";
    corrected_answer?: string | null;
    better_natural_answer?: string | null;
  };
  summary?: Record<string, any>;
}

export function startSpeaking(
  authToken: string,
  opts: { mode: "topic" | "daily"; difficulty: Difficulty; topicTitle?: string; topicDescription?: string },
) {
  return invoke<Record<string, any>>("speaking_start", {
    authToken,
    mode: opts.mode,
    difficulty: opts.difficulty,
    topic_source: opts.mode === "topic" ? "custom" : undefined,
    topic_title: opts.topicTitle,
    topic_description: opts.topicDescription,
  });
}

export function respondSpeaking(authToken: string, sessionId: number, answer: string) {
  return invoke<SpeakingTurnResult>("speaking_respond", { authToken, session_id: sessionId, answer });
}

export function endSpeaking(authToken: string, sessionId: number) {
  return invoke<Record<string, any>>("speaking_end", { authToken, session_id: sessionId });
}
export async function downloadSpeakingReportPdf(authToken: string, sessionId: number): Promise<void> {
  const result = await invoke<{ success: boolean; session_id: number; filename: string; pdf_base64: string }>(
    "speaking_report_pdf",
    { authToken, session_id: sessionId, format: "json" },
  );

  if (!result?.pdf_base64) {
    throw new Error("PDF report generation did not return data.");
  }

  const binaryString = window.atob(result.pdf_base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = result.filename || `Speaking_Report_${sessionId}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}


// ── Pronunciation ──────────────────────────────────────────────────────────

export type PronunciationMode = "word" | "sentence" | "daily" | "minimal_pairs";

export interface PronunciationItemPayload {
  item_id: string;
  practice_mode: string;
  content: { title?: string; practice_text?: string; practice_lines?: string[] };
  text?: string;
}

export function startPronunciationSession(authToken: string, practiceMode: PronunciationMode, difficulty: Difficulty) {
  return invoke<{ session_id: number; item: PronunciationItemPayload; total_questions: number }>(
    "pronunciation_session_start",
    { authToken, practice_mode: practiceMode, difficulty },
  );
}

export function startPronunciationAttempt(authToken: string, itemId: string) {
  return invoke<{ data: { attempt_id: string } }>("pronunciation_start_attempt", { authToken, item_id: itemId });
}

export function submitPronunciation(
  authToken: string,
  opts: {
    itemId: string;
    attemptId: string;
    sessionId: number;
    recognisedText: string;
    minimalPairResponses?: Array<{ recognised_text: string }>;
  },
) {
  return invoke<Record<string, any>>("pronunciation_submit", {
    authToken,
    item_id: opts.itemId,
    attempt_id: opts.attemptId,
    session_id: opts.sessionId,
    recognised_text: opts.recognisedText,
    minimal_pair_responses: opts.minimalPairResponses,
  });
}

export function endPronunciationSession(authToken: string, sessionId: number) {
  return invoke<Record<string, any>>("pronunciation_session_end", { authToken, session_id: sessionId });
}

// ── Group Discussion (GD) ──────────────────────────────────────────────────

export interface GdTopic {
  title: string;
  description?: string;
  difficulty?: string;
  source?: string;
}

export interface GdTurnItem {
  id: number;
  session_id: number;
  round_number: number;
  sequence_order: number;
  speaker: "agent_1" | "agent_2" | "human" | string;
  content: string;
  created_at?: string | null;
}

export interface GdStartResult {
  success: boolean;
  session_id: number;
  session: Record<string, any>;
  current_round: number;
  total_rounds: number;
  turns: GdTurnItem[];
}

export interface GdRespondResult {
  success: boolean;
  done: boolean;
  session_id: number;
  status: string;
  current_round: number;
  total_rounds: number;
  new_turns: GdTurnItem[];
  summary?: Record<string, any>;
}

export function getGdTopics(authToken: string, difficulty: Difficulty) {
  return invoke<{ success: boolean; difficulty: string; topics: GdTopic[] }>(
    "gd_topics",
    { authToken, difficulty },
  );
}

export function startGd(
  authToken: string,
  opts: { difficulty: Difficulty; topicTitle?: string; topicDescription?: string; topicSource?: string; totalRounds?: number },
) {
  return invoke<GdStartResult>("gd_start", {
    authToken,
    difficulty: opts.difficulty,
    topic_title: opts.topicTitle,
    topic_description: opts.topicDescription,
    topic_source: opts.topicSource,
    total_rounds: opts.totalRounds,
  });
}

export function respondGd(authToken: string, sessionId: number, answer: string, submissionId?: string) {
  return invoke<GdRespondResult>("gd_respond", {
    authToken,
    session_id: sessionId,
    answer,
    ...(submissionId ? { submission_id: submissionId } : {}),
  });
}

export function endGd(authToken: string, sessionId: number) {
  return invoke<{ success: boolean; done: boolean; session_id: number; status: string; summary: Record<string, any> }>(
    "gd_end",
    { authToken, session_id: sessionId },
  );
}

export function getGdSession(authToken: string, sessionId: number) {
  return invoke<{ success: boolean; session: Record<string, any> }>("gd_session", {
    authToken,
    session_id: sessionId,
  });
}

export async function downloadGdReportPdf(authToken: string, sessionId: number): Promise<void> {
  const result = await invoke<{ success: boolean; session_id: number; filename: string; pdf_base64: string }>(
    "gd_report_pdf",
    { authToken, session_id: sessionId, format: "json" },
  );

  if (!result?.pdf_base64) {
    throw new Error("PDF report generation did not return data.");
  }

  const binaryString = window.atob(result.pdf_base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = result.filename || `GD_Report_${sessionId}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

/** Transcribes a recorded spoken answer on the server (Whisper). Used on
 * phones, where the browser's own live speech recognition is unreliable —
 * see src/lib/voiceCapture.ts. */
/** The answer so far, while the student is still speaking on a phone (shown
 * live in the input box). Free at the gateway; the answer that is sent is
 * still transcribeCommunicationAudio's, once the recording stops. */
export async function previewCommunicationAudio(authToken: string, audio: Blob, promptContext?: string): Promise<string> {
  const result = await invokeAgent<{ transcript?: string }>(INVOKE_URL, "speaking_transcribe_preview", {
    authToken,
    audio_data: await audioBlobToBase64(audio),
    audio_type: baseAudioType(audio),
    ...(promptContext ? { prompt: promptContext } : {}),
  }, 0, 30_000);
  return (result.transcript ?? "").trim();
}

export async function transcribeCommunicationAudio(authToken: string, audio: Blob, promptContext?: string): Promise<string> {
  const result = await invokeAgent<{ transcript?: string }>(INVOKE_URL, "speaking_transcribe", {
    authToken,
    audio_data: await audioBlobToBase64(audio),
    audio_type: baseAudioType(audio),
    ...(promptContext ? { prompt: promptContext } : {}),
  }, 1, 90_000);
  return (result.transcript ?? "").trim();
}
