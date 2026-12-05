import { gatewayInvokeUrl, invokeAgent } from "./gatewayClient";
import { reportPointsActivity } from "./points";
import { sessionToken } from "./session";

const INVOKE_URL = gatewayInvokeUrl(
  import.meta.env.VITE_CERTIFICATE_AGENT_AGENT_NAME,
  "certificate_agent"
);

export async function checkCertificateAgentHealth(): Promise<boolean> {
  try {
    const res = await invokeAgent<{ status: string }>(INVOKE_URL, "health", {});
    return res.status === "ok";
  } catch {
    return false;
  }
}

export interface CertificateProfileResponse {
  token: string;
  sessionToken: string;
  user: {
    id: number | string;
    name: string;
    email: string;
  };
}

export async function ensureCertificateProfile(
  userId: string,
  name: string,
  email: string
): Promise<CertificateProfileResponse> {
  return invokeAgent<CertificateProfileResponse>(INVOKE_URL, "ensure_profile", {
    user_id: userId,
    name,
    email,
  });
}

export async function startCertificateExam(token: string, topic: string) {
  return invokeAgent(INVOKE_URL, "start_exam", { sessionToken: token, topic }, 1, 60_000);
}

export async function submitCertificateExam(
  token: string,
  examId: number,
  answers: Array<{ question_id: number; answer: string }>
) {
  return invokeAgent(INVOKE_URL, "submit_exam", {
    sessionToken: token,
    exam_id: examId,
    answers,
  });
}

export async function getCertificateExamHistory(token: string) {
  return invokeAgent<Array<Record<string, unknown>>>(INVOKE_URL, "get_history", {
    sessionToken: token,
  });
}

export async function getCertificateLeaderboard(topic?: string) {
  return invokeAgent<Array<Record<string, unknown>>>(INVOKE_URL, "get_leaderboard", {
    topic,
  });
}

export async function getCertificateExamDetail(token: string, examId: number) {
  return invokeAgent(INVOKE_URL, "get_exam_detail", {
    sessionToken: token,
    exam_id: examId,
  });
}

export async function getChatSessionQuestions(token: string, sessionId: string) {
  return invokeAgent(INVOKE_URL, "get_chat_session_questions", {
    sessionToken: token,
    session_id: sessionId,
  });
}

export async function getMyCertificates(token: string) {
  return invokeAgent<Array<Record<string, unknown>>>(INVOKE_URL, "get_my_certificates", {
    sessionToken: token,
  });
}

export interface CertificateRequestInterpretation {
  intent: "rename_certificate" | "email_certificate" | "download_certificate" | "list_certificates" | "start_new_exam"
    | "confirm" | "revise" | "cancel" | "question" | "provide_value" | "change_certificate" | "unknown";
  /** The answer to a question about the learner's certificates, or a short helpful reply. */
  reply?: string;
}

/** Understand a message about certificates. `certificateId` is the one the
 * learner is working on, so "what name is on it?" can be answered. */
export async function interpretCertificateRequest(token: string, message: string, context?: string, certificateId?: number) {
  return invokeAgent<CertificateRequestInterpretation>(INVOKE_URL, "interpret_certificate_request", {
    sessionToken: token,
    message,
    context,
    ...(certificateId ? { certificate_id: certificateId } : {}),
  });
}

export async function updateCertificateRecipient(token: string, certId: number, recipientName: string) {
  return invokeAgent<{ certificate_id: number; certificate_number: string; recipient_name: string }>(
    INVOKE_URL,
    "update_certificate_recipient",
    { sessionToken: token, cert_id: certId, recipient_name: recipientName },
  );
}

export async function requestCertificateEmailVerification(token: string, certId: number, email: string) {
  return invokeAgent<{ certificate_id: number; email: string; expires_in_minutes: number }>(
    INVOKE_URL,
    "request_certificate_email_verification",
    {
      sessionToken: token,
      cert_id: certId,
      email,
    },
  );
}

export async function verifyCertificateEmail(token: string, certId: number, email: string, code: string) {
  return invokeAgent<{ certificate_id: number; email: string }>(INVOKE_URL, "verify_certificate_email", {
    sessionToken: token,
    cert_id: certId,
    email,
    code,
  });
}

export async function downloadCertificatePdf(token: string, certId: number) {
  // Binary downloads bypass invokeAgent's JSON parser, so carry the same
  // SkillDARA gateway authorization header explicitly. The certificate
  // service still receives its own sessionToken in the action payload.
  const platformToken = sessionToken();
  const response = await fetch(INVOKE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(platformToken ? { Authorization: `Bearer ${platformToken}` } : {}),
    },
    body: JSON.stringify({
      action: "download_certificate",
      payload: { sessionToken: token, cert_id: certId },
    }),
  });

  reportPointsActivity(response.status);
  if (!response.ok) {
    let msg = "Certificate download failed";
    try {
      const err = await response.json();
      msg = err.error || err.detail || err.message || msg;
    } catch {}
    throw new Error(msg);
  }

  const disposition = response.headers.get("content-disposition");
  const filenameMatch = disposition?.match(/filename="?([^";]+)"?/);
  const filename = filenameMatch ? filenameMatch[1] : `certificate_${certId}.pdf`;

  return {
    blob: await response.blob(),
    filename,
  };
}

/** PDF report of a finished exam (pass or fail): each question, the learner's
 * answer, the correct answer and whether it was right. Chat exams are looked
 * up by session, form exams by exam id. */
export async function downloadExamReportPdf(
  token: string,
  target: { sessionId: string } | { examId: number },
) {
  const platformToken = sessionToken();
  const [action, payload] = "sessionId" in target
    ? ["download_chat_exam_report", { session_id: target.sessionId }]
    : ["download_exam_report", { exam_id: target.examId }];
  const response = await fetch(INVOKE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(platformToken ? { Authorization: `Bearer ${platformToken}` } : {}),
    },
    body: JSON.stringify({ action, payload: { sessionToken: token, ...payload } }),
  });

  reportPointsActivity(response.status);
  if (!response.ok || !(response.headers.get("content-type") || "").includes("application/pdf")) {
    let msg = "The exam report could not be downloaded";
    try {
      const err = await response.json();
      msg = err.error || err.detail || err.message || msg;
    } catch {}
    throw new Error(msg);
  }

  const disposition = response.headers.get("content-disposition");
  const filenameMatch = disposition?.match(/filename="?([^";]+)"?/);
  return {
    blob: await response.blob(),
    filename: filenameMatch ? filenameMatch[1] : "exam_report.pdf",
  };
}

export async function startCertificateChat(token: string, topic?: string) {
  return invokeAgent<{ session_id: string }>(INVOKE_URL, "start_chat", {
    sessionToken: token,
    topic,
  }, 1, 60_000);
}

export async function getCertificateChatSession(token: string, sessionId: string) {
  return invokeAgent(INVOKE_URL, "get_chat_session", {
    sessionToken: token,
    session_id: sessionId,
  });
}

export async function recoverCertificateForChatSession(token: string, sessionId: string) {
  return invokeAgent<{ certificate_id: number; certificate_number?: string }>(
    INVOKE_URL,
    "recover_chat_certificate",
    { sessionToken: token, session_id: sessionId },
  );
}

export interface ChatMessageData {
  id?: number | string;
  role: string;
  content: string;
  message_type?: string;
  metadata?: Record<string, any>;
}

export interface ChatStatusData {
  session_status: string;
  current_question_index: number;
  total_questions: number;
  score_percentage?: number | null;
  passed?: boolean | null;
  correct_answers?: number | null;
  /** The answer was for an already-answered question and was ignored. */
  stale?: boolean;
  is_final?: boolean;
}

export interface ChatTurnResponse {
  messages: ChatMessageData[];
  status?: ChatStatusData;
  error?: string;
}

export async function sendCertificateChatMessage(
  token: string,
  sessionId: string,
  message: string,
  questionIndex?: number,
): Promise<ChatTurnResponse> {
  const platformToken = sessionToken();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 60_000);

  try {
    const response = await fetch(INVOKE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(platformToken ? { Authorization: `Bearer ${platformToken}` } : {}),
      },
      body: JSON.stringify({
        action: "send_chat_message",
        payload: {
          sessionToken: token,
          session_id: sessionId,
          message,
          ...(questionIndex !== undefined ? { question_index: questionIndex } : {}),
        },
      }),
      signal: controller.signal,
    });

    reportPointsActivity(response.status);
    if (!response.ok) {
      let detail = response.statusText;
      try {
        const body = await response.json();
        detail = body.error ?? body.detail ?? body.message ?? detail;
      } catch {}
      throw new Error(detail);
    }

    const text = await response.text();
    const result: ChatTurnResponse = { messages: [] };

    // Fallback if backend returns direct JSON
    if (text.trim().startsWith("{")) {
      try {
        const jsonRes = JSON.parse(text);
        if (jsonRes.messages) return jsonRes;
      } catch {}
    }

    // Parse SSE format
    const lines = text.split("\n");
    let currentEvent = "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("event:")) {
        currentEvent = trimmed.replace("event:", "").trim();
      } else if (trimmed.startsWith("data:")) {
        const dataStr = trimmed.replace("data:", "").trim();
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (currentEvent === "message") {
            result.messages.push(parsed);
          } else if (currentEvent === "status") {
            result.status = parsed;
          } else if (currentEvent === "error") {
            result.error = parsed.error || "An error occurred";
          }
        } catch {}
      }
    }

    return result;
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      throw new Error("The chat request timed out (60s). Please try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function getCertificateChatSessions(token: string) {
  return invokeAgent<Array<Record<string, unknown>>>(INVOKE_URL, "get_chat_sessions", {
    sessionToken: token,
  });
}
