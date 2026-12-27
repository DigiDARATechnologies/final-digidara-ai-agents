import { useEffect, useRef, useState } from "react";
import useSpeechRecognition from "../hooks/useSpeechRecognition";
import { microphoneErrorMessage } from "../lib/voiceCapture";
import { isEnglishNoticeEcho, isEnglishText, SPEAK_ENGLISH_MESSAGE } from "../lib/englishOnly";
import { downloadMockInterviewReport, transcribeMockInterviewAudio, transcribeMockInterviewConversationAudio, transcribeMockInterviewPreview } from "../lib/mockInterviewApi";
import { AFTER_PROMPT_END_MS, AWAY_PROMPT, secondsUntilAction, silenceAction } from "../lib/answerSilence";
import { isSpeaking as isVoiceEngineSpeaking, speakNatural as speakBrowserText, stopSpeaking } from "../lib/voiceEngine";
import { speakBrowserText as speakDirectBrowserTts, unlockSpeechSynthesis } from "../lib/browserSpeech";
import { analyserReader, VoiceDetector } from "../lib/voiceActivity";
import { IS_VITE_DEV } from "../lib/buildFlags";
import { acquireMicrophone, getWarmMicrophoneState, inspectMediaStreamAudio, releaseWarmMicrophone, warmMicrophone } from "../lib/micWarm";
import { AgentSpeechTracker, isAgentTextEcho } from "../lib/agentSpeechEcho";
import { FINALIZE_REVEAL_ACTION, isNonAnswerInInterviewUtterance, isPostInterviewReportRequest, MOCK_INTERVIEW_CLOSING_PROMPT, mockInterviewGreetingPrompt, mockInterviewOpeningPrompt, type MockInterviewAnswerTiming, type MockInterviewFlowState } from "../lib/mockInterviewFlow";

/** Phone live preview: how often the answer so far is re-transcribed, and at
 * most how many times per answer (about two minutes of speech). */
const PREVIEW_INTERVAL_MS = 3_000;
const MAX_PREVIEWS = 40;

interface Props {
  state: MockInterviewFlowState;
  busy: boolean;
  onAnswer: (answer: string, timing: MockInterviewAnswerTiming) => void;
  onViewFeedback?: () => void;
  /** "inactive": ended automatically because the candidate never answered. */
  onExit: (reason?: "inactive") => void;
  onRetryReport?: () => void;
  onPracticeWeakTopics?: (subjects: string[]) => void;
}

function score(value: number | null | undefined): string {
  return value == null ? "-" : `${value}/10`;
}

function feedbackPoints(value?: string): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch { /* Older reports contain plain text. */ }
  return value.split(/\r?\n/).map((line) => line.replace(/^\s*[-*\d.)]+\s*/, "").trim()).filter(Boolean);
}

function compactFeedback(value?: string): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
  if (sentences.length <= 280) return sentences;
  return `${sentences.slice(0, 277).trimEnd()}...`;
}

function isQuestionEcho(answer: string, question?: string): boolean {
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const normalizedAnswer = normalize(answer);
  return Boolean(normalizedAnswer && question && normalizedAnswer === normalize(question));
}

/** Ignore Whisper empty-audio prompt hallucinations or interviewer echoes. */
function isTranscriptionPromptHallucination(transcript: string): boolean {
  const normalized = transcript.toLocaleLowerCase().replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  return (
    normalized.includes("transcribe every spoken word")
    || normalized.includes("use the correct spelling of technical terminology")
    || normalized.includes("listen carefully for indian personal names")
    || normalized.includes("common technical terminology includes:")
    || normalized.includes("use that spelling only if the name is spoken")
    || normalized.includes("transcribe a candidate's spoken self-introduction")
    || normalized.includes("preserve code-switching; do not translate")
    || normalized.includes("optional recognition vocabulary, not facts about this candidate")
    || normalized.includes("வணக்கம், நான் சுரேஷ்")
    || normalized.includes("நெக்ரு மெமோரியல்")
    || normalized.includes("புதனம்பட்டி")
  );
}

/** Ignore the interviewer's spoken prompt if the microphone catches its tail. */
export function isConversationPromptEcho(transcript: string, prompt: string): boolean {
  if (isTranscriptionPromptHallucination(transcript)) return true;
  return isAgentTextEcho(transcript, prompt);
}

function normalizedTranscriptContent(text: string): string {
  return text.toLocaleLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function deduplicateAdjacentSentences(value: string): string {
  const sentences = value.trim().split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (sentences.length < 2) return value.trim();
  const deduped: string[] = [];
  for (const sentence of sentences) {
    const norm = normalizedTranscriptContent(sentence);
    const wordCount = norm ? norm.split(" ").length : 0;
    const prevNorm = deduped.length ? normalizedTranscriptContent(deduped[deduped.length - 1]) : "";
    if (wordCount >= 3 && norm === prevNorm) continue;
    deduped.push(sentence);
  }
  return deduped.join(" ");
}

function isResumeSpeechCommand(text: string): boolean {
  const normalized = text.trim().toLocaleLowerCase().replace(/[’']/g, "'");
  if (!normalized) return false;
  return /^(?:please\s+)?(?:you\s+)?(?:continue|go\s+ahead|go\s+on|proceed|resume|finish\s+(?:your\s+)?explanation)(?:[,\s]+(?:please|continue|you|your\s+explanation|with\s+(?:the\s+)?explanation))*[.!?\s]*$/.test(normalized);
}

function voiceInterruptionLog(event: string, details?: Record<string, unknown>): void {
  if (!IS_VITE_DEV) return;
  try {
    console.info(`[VOICE-INTERRUPTION] ${event}`, {
      ts: new Date().toISOString(),
      ...(details ?? {}),
    });
  } catch {
    // Ignore console errors.
  }
}

export type InterruptionDecisionStatus =
  | "accepted"
  | "rejected_noise"
  | "rejected_non_english"
  | "rejected_ai_echo"
  | "rejected_stale"
  | "rejected_duplicate"
  | "rejected_short_or_meaningless"
  | "rejected_no_interruption_intent";

export interface InterruptionDecision {
  accepted: boolean;
  status: InterruptionDecisionStatus;
}

const NOISE_HALLUCINATION_PHRASES = new Set([
  "thank you",
  "thank you very much",
  "thanks",
  "thanks for watching",
  "thank you for watching",
  "please subscribe",
  "like and subscribe",
  "bye",
  "bye bye",
  "goodbye",
  "see you",
  "you",
  "hello",
  "hi",
  "hey",
  "okay",
  "ok",
  "yes",
  "no",
  "yeah",
  "yep",
  "nope",
  "subtitles by",
  "subtitles by amara org",
  "applause",
  "clapping",
  "clap",
  "music",
  "laughter",
  "cough",
  "coughing",
  "sneeze",
  "sigh",
  "breathing",
  "typing",
  "rustling",
  "clicking",
  "noise",
  "silence",
  "inaudible",
  "unintelligible",
]);

const NOISE_FILLER_WORDS = new Set([
  "uh", "um", "ah", "eh", "oh", "hm", "hmm", "mm", "mhm", "mmm", "uhh", "umm", "ahh", "ha", "la", "na", "sh", "ps",
  "applause", "clapping", "cough", "coughing", "sigh", "breathing", "typing", "rustling", "music", "noise",
]);

const NON_SPEECH_AUDIO_TAG_PATTERN = /^\s*(?:\[[^\]]+\]|\([^)]+\)|\*[^*]+\*|♪.*)\s*$/;
const INLINE_NON_SPEECH_TAG_PATTERN = /\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪[^♪]*♪?/g;
const QUESTION_START_OR_CUE_PATTERN = /(?:^(?:what|why|how|when|where|who|which|whose|whom|can\s+(?:you|i)|could\s+(?:you|i)|would\s+you|will\s+you|may\s+i|do\s+you|did\s+you|is\s+there|are\s+there|is\s+this|are\s+these|tell\s+me|give\s+me)\b|\bmean\s+by\b)/i;
const INTERRUPTION_INTENT_PATTERN = /\b(?:wait|stop|hold\s+on|hang\s+on|one\s+second|one\s+moment|excuse\s+me|sorry|pause|repeat|rephrase|clarify|explain|elaborate|help|tell\s+me|say\s+(?:that|it)\s+again|give\s+(?:me\s+)?an?\s+example|don(?:'?|\s+)t\s+(?:understand|get)|do\s+not\s+understand|didn(?:'?|\s+)t\s+get|can(?:'?|\s+)t\s+understand|not\s+sure|no\s+idea|confused|doubt|have\s+a\s+question|ask\s+(?:a\s+)?(?:quick\s+|small\s+|one\s+)?(?:something|question|doubt)|say\s+something|know\s+the\s+answer|i(?:'?|\s+)m\s+ready|i\s+am\s+ready|continue|resume|go\s+ahead|go\s+on|skip|next\s+question|move\s+on)\b/i;
const CONVERSATIONAL_INTERRUPTION_PATTERN = /^(?:i|i'm|i\s+m|i've|i\s+ve|we|please|sorry|actually|excuse|can\s+(?:you|i)|could\s+(?:you|i)|would\s+you|will\s+you|may\s+i|what|why|how|tell\s+me|give\s+me|explain|repeat|help|let\s+me|wait|stop|continue)\b/i;

function isPureStopCue(text: string): boolean {
  const normalized = normalizedTranscriptContent(text);
  return /^(?:wait|stop|pause|hold on|hang on|one second|one moment|excuse me)$/.test(normalized);
}

export function validateEnglishInterruption(
  transcript: string,
  currentSpokenText: string,
  capturedAt?: number,
  options?: {
    turnStartedAt?: number;
    now?: number;
    seenTranscripts?: Set<string>;
  },
): InterruptionDecision {
  const now = options?.now ?? Date.now();
  if (capturedAt !== undefined) {
    if (options?.turnStartedAt !== undefined && capturedAt < options.turnStartedAt) {
      return { accepted: false, status: "rejected_stale" };
    }
    if (now - capturedAt > 8_000) {
      return { accepted: false, status: "rejected_stale" };
    }
  }

  const trimmed = transcript.trim();
  if (!trimmed || trimmed.length < 2) {
    return { accepted: false, status: "rejected_short_or_meaningless" };
  }
  if (NON_SPEECH_AUDIO_TAG_PATTERN.test(trimmed)) {
    return { accepted: false, status: "rejected_noise" };
  }
  const withoutTags = trimmed.replace(INLINE_NON_SPEECH_TAG_PATTERN, " ").replace(/\s+/g, " ").trim();
  if (!withoutTags || withoutTags.length < 2) {
    return { accepted: false, status: "rejected_noise" };
  }
  if (!isEnglishText(withoutTags)) {
    return { accepted: false, status: "rejected_non_english" };
  }
  if (isTranscriptionPromptHallucination(withoutTags)) {
    return { accepted: false, status: "rejected_noise" };
  }
  if (isConversationPromptEcho(withoutTags, currentSpokenText)) {
    return { accepted: false, status: "rejected_ai_echo" };
  }

  const normalized = normalizedTranscriptContent(withoutTags);
  if (!normalized) {
    return { accepted: false, status: "rejected_short_or_meaningless" };
  }
  if (options?.seenTranscripts?.has(normalized)) {
    return { accepted: false, status: "rejected_duplicate" };
  }
  if (NOISE_HALLUCINATION_PHRASES.has(normalized)) {
    return { accepted: false, status: "rejected_noise" };
  }

  const words = normalized.split(" ").filter(Boolean);
  if (!words.length || words.every((word) => NOISE_FILLER_WORDS.has(word))) {
    return { accepted: false, status: "rejected_noise" };
  }

  if (words.length === 1) {
    if (/^(?:stop|wait|pause|continue|resume|repeat|doubt|skip|why|explain)$/.test(words[0])) {
      return { accepted: true, status: "accepted" };
    }
    return { accepted: false, status: "rejected_short_or_meaningless" };
  }

  const hasSubstantialQuestion = words.length >= 4 && QUESTION_START_OR_CUE_PATTERN.test(normalized);
  const hasInterruptionIntent = INTERRUPTION_INTENT_PATTERN.test(normalized);
  const nonFillerDistinct = new Set(words.filter((w) => !NOISE_FILLER_WORDS.has(w))).size;
  const hasConversationalAddress = words.length >= 3 && nonFillerDistinct >= 2 && CONVERSATIONAL_INTERRUPTION_PATTERN.test(normalized);
  if (hasSubstantialQuestion || hasInterruptionIntent || hasConversationalAddress) {
    return { accepted: true, status: "accepted" };
  }
  return { accepted: false, status: "rejected_no_interruption_intent" };
}

function combineDraftAndSpeech(previousDraft: string, nextSpeech: string): string {
  const prev = deduplicateAdjacentSentences(previousDraft);
  const next = deduplicateAdjacentSentences(nextSpeech);
  if (!prev) return next;
  if (!next) return prev;
  const normPrev = normalizedTranscriptContent(prev);
  const normNext = normalizedTranscriptContent(next);
  if (!normNext) return prev;
  if (!normPrev) return next;
  if (normNext === normPrev || normNext.startsWith(normPrev)) return next;
  if (normPrev === normNext || normPrev.endsWith(normNext) || (normNext.split(" ").length >= 3 && normPrev.includes(normNext))) {
    return prev;
  }
  return deduplicateAdjacentSentences(`${prev} ${next}`);
}

export default function MockInterviewPanel({ state, busy, onAnswer, onViewFeedback, onExit, onRetryReport, onPracticeWeakTopics }: Props) {
  const conversationStage = state.step === "awaiting_greeting" || state.step === "awaiting_introduction" || state.step === "awaiting_interview_close";
  const isGreeting = state.step === "awaiting_greeting";
  const isIntroduction = state.step === "awaiting_introduction";
  const introductionLocale = typeof navigator !== "undefined"
    && [navigator.language, ...(navigator.languages || [])].some((language) => language.toLowerCase().startsWith("ta"))
    ? "ta-IN"
    : "en-IN";
  const speechLocale = isIntroduction ? introductionLocale : "en-US";
  const conversationFocus = state.step === "awaiting_introduction"
    ? "candidate self-introduction"
    : state.roleName || state.subject || "mock interview";
  const introductionFinalTranscriptRef = useRef(false);
  const introductionTextEditedRef = useRef(false);
  const closingQuestionTextEditedRef = useRef(false);
  const conversationSubmittedRef = useRef(false);
  const latestConversationTranscriptRef = useRef("");
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const transcribeConversation = (audio: Blob) => {
    if (!state.sessionToken) return Promise.reject(new Error("Your interview session expired. Please reopen the interview."));
    return transcribeMockInterviewConversationAudio(state.sessionToken, audio, conversationFocus, state.candidateName);
  };
  const speech = useSpeechRecognition(
    speechLocale,
    conversationStage ? transcribeConversation : undefined,
    conversationStage ? transcribeConversation : undefined,
    conversationStage,
  );
  const [conversationAnswer, setConversationAnswer] = useState("");
  const [conversationMicError, setConversationMicError] = useState("");
  const [spokenAnswer, setSpokenAnswer] = useState("");
  const [typedAnswer, setTypedAnswer] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("");
  const [ttsError, setTtsError] = useState("");
  const [closingFeedbackDoneKey, setClosingFeedbackDoneKey] = useState("");
  const [micState, setMicState] = useState<"idle" | "speaking" | "listening" | "processing" | "unavailable">("idle");
  const [voiceDiag, setVoiceDiag] = useState({
    srAvailable: false,
    srStatus: "idle",
    onstartCount: 0,
    onresultCount: 0,
    lastError: "",
    onendCount: 0,
    lastTranscript: "",
    decision: "none",
  });
  const currentSpokenTextRef = useRef("");
  const retrySpeechRef = useRef<() => void>(() => {});
  const interruptSpeechRef = useRef<(bargeInTranscript?: string) => void>(() => {});
  const resumeSpeechRef = useRef<() => void>(() => {});
  const playbackRef = useRef<{
    originalText: string;
    remainingText: string;
    type: "question" | "clarification" | "feedback" | "instruction";
    interrupted: boolean;
  }>({ originalText: "", remainingText: "", type: "question", interrupted: false });
  const speechEpochRef = useRef(0);
  const agentSpeechTrackerRef = useRef(new AgentSpeechTracker());
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [hasCapturedAudio, setHasCapturedAudio] = useState(false);
  const submittedRef = useRef(false);
  const spokenRef = useRef("");
  const typedRef = useRef("");
  const typedEditedRef = useRef(false);
  const draftQuestionKeyRef = useRef("");
  const frozenDraftRef = useRef("");
  const currentTurnDraftRef = useRef("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const capturedAudioRef = useRef<Blob | null>(null);
  const onAnswerRef = useRef(onAnswer);
  onAnswerRef.current = onAnswer;
  const onViewFeedbackRef = useRef(onViewFeedback);
  onViewFeedbackRef.current = onViewFeedback;
  const beginAnswerRef = useRef<() => void>(() => {});
  const stopSpeechRef = useRef(speech.stop);
  stopSpeechRef.current = speech.stop;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  // Silence handling (see lib/answerSilence.ts).
  const answeringSinceRef = useRef(0);
  const lastVoiceAtRef = useRef<number | null>(null);
  const promptedAtRef = useRef<number | null>(null);
  const micPausedRef = useRef(false);
  // A microphone is actually on (recording, or the browser recognizer). With
  // none, the candidate can only type, so nothing happens automatically.
  const micActiveRef = useRef(false);
  const vadStopRef = useRef<(() => void) | null>(null);
  // The volume meter is actually measuring. A phone can create it suspended
  // (not started from a tap), and then it only ever reads silence.
  const vadWorkingRef = useRef(false);
  // The interviewer's own voice is playing ("Hey, are you there?"). Tracked
  // here rather than read from speechSynthesis.speaking, which Android Chrome
  // can leave stuck at true -- that silenced the meter for the whole answer.
  const ttsActiveRef = useRef(false);
  const lastPreviewTextRef = useRef("");
  const lastAcceptedTranscriptRef = useRef("");
  const audioActivityAtRef = useRef(0);
  const audibleSignalAtRef = useRef(0);
  const lastRmsLogAtRef = useRef(0);
  const trackListenerCleanupRef = useRef<(() => void) | null>(null);
  const muteObservationRef = useRef<{ onSignal: () => void; cancel: () => void } | null>(null);
  const previewFailuresRef = useRef(0);
  const [awayPrompt, setAwayPrompt] = useState(false);
  const [silenceHint, setSilenceHint] = useState("");
  // Phone live preview.
  const previewSessionRef = useRef(0);
  const previewInFlightRef = useRef(false);
  const previewCountRef = useRef(0);
  const previewChunksRef = useRef(0);
  const lastPreviewAtRef = useRef(0);
  const submitAnswerRef = useRef<(answer: string) => Promise<void>>(async () => {});
  const revealFinalizeSentRef = useRef("");

  const isLive = state.step === "in_interview" && Boolean(state.question && state.interviewId && state.questionOrder);
  const questionKey = isLive ? `${state.interviewId}:${state.questionOrder}` : "";
  const spokenTurnKey = isLive ? `${state.interviewId}:${state.questionOrder}:${state.agentTurnCount ?? 0}` : "";
  const closingFeedbackKey = state.step === "awaiting_interview_close" && state.conversationTransition
    ? `${state.interviewId ?? "new"}:${state.conversationTransition}`
    : "";
  const pendingClosingFeedback = Boolean(closingFeedbackKey && closingFeedbackDoneKey !== closingFeedbackKey);
  const conversationalPromptKey = state.step === "awaiting_greeting" || state.step === "awaiting_introduction" || state.step === "awaiting_interview_close"
    ? `${state.step}:${state.interviewId ?? "new"}:${state.agentTurnCount ?? 0}:${pendingClosingFeedback ? `feedback:${state.conversationTransition}` : state.conversationSpeech ?? ""}` : "";
  const recordingSupported = typeof window !== "undefined"
    && "MediaRecorder" in window
    && Boolean(navigator.mediaDevices?.getUserMedia);
  // Why the recorder could not start, shown instead of a bare "unavailable".
  const micErrorRef = useRef("");

  function acceptConversationTranscript(transcript: string, final = false) {
    const prompt = isGreeting
      ? mockInterviewGreetingPrompt(state)
      : isIntroduction
        ? state.lastAgentMessage || mockInterviewOpeningPrompt(state.candidateName, state.previousStep === "awaiting_greeting")
        : state.conversationSpeech || MOCK_INTERVIEW_CLOSING_PROMPT;
    if (isConversationPromptEcho(transcript, prompt)) return;
    if (agentSpeechTrackerRef.current.isEcho(transcript, [prompt, state.conversationTransition, state.conversationSpeech, currentSpokenTextRef.current])) return;
    if (playbackRef.current.interrupted && isResumeSpeechCommand(transcript)) {
      voiceInterruptionLog("resume_command_detected", { stage: state.step, final });
      latestConversationTranscriptRef.current = "";
      setConversationAnswer("");
      resumeSpeechRef.current();
      return;
    }
    const trimmed = transcript.trim();
    if (isIntroduction || isGreeting) {
      if (introductionTextEditedRef.current) return;
      if (introductionFinalTranscriptRef.current && !final) return;
      if (!final && trimmed) latestConversationTranscriptRef.current = trimmed;
      const effectiveText = final ? (trimmed || latestConversationTranscriptRef.current) : transcript;
      if (final && !effectiveText) return;
      if (final) introductionFinalTranscriptRef.current = true;
      setConversationAnswer(effectiveText);
      if (effectiveText) setConversationMicError("");
      if (final && effectiveText && !busyRef.current && !conversationSubmittedRef.current) {
        conversationSubmittedRef.current = true;
        voiceInterruptionLog("transcript_submitted", { section: state.step, questionOrder: state.questionOrder ?? null, transcript: effectiveText });
        onAnswerRef.current(effectiveText, { timeTakenSec: 0 });
      }
      return;
    }
    if (closingQuestionTextEditedRef.current) return;
    if (!final && trimmed) latestConversationTranscriptRef.current = trimmed;
    const effectiveText = final ? (trimmed || latestConversationTranscriptRef.current) : transcript;
    setConversationAnswer(effectiveText);
    if (effectiveText) setConversationMicError("");
    if (final && effectiveText && !busyRef.current && !conversationSubmittedRef.current) {
      conversationSubmittedRef.current = true;
      voiceInterruptionLog("transcript_submitted", { section: state.step, questionOrder: state.questionOrder ?? null, transcript: effectiveText });
      if (isPostInterviewReportRequest(effectiveText) && onViewFeedbackRef.current) {
        onViewFeedbackRef.current();
      } else {
        onAnswerRef.current(effectiveText, { timeTakenSec: 0 });
      }
    }
  }

  function toggleConversationMicrophone() {
    if (speech.transcribing) return;
    if (speech.listening) {
      speech.stop();
      return;
    }
    if (!speech.supported) {
      setMicState("unavailable");
      setConversationMicError("Microphone unavailable: speech recognition is not supported in this browser. Retry microphone access or switch to a supported browser.");
      return;
    }
    setConversationMicError("");
    if (micState === "unavailable" || Boolean(conversationMicError || speech.error)) {
      releaseWarmMicrophone();
      warmMicrophone();
    }
    setMicState("listening");
    if (isIntroduction) {
      introductionFinalTranscriptRef.current = false;
      introductionTextEditedRef.current = false;
    } else {
      closingQuestionTextEditedRef.current = false;
    }
    const started = speech.start(acceptConversationTranscript, {
      autoStopOnSilence: true,
      silenceMs: 5_000,
      requireSpeech: true,
      finalFromPreview: true,
      allowNonEnglish: isIntroduction,
      onPreviewError: (error) => setConversationMicError(`Live transcription failed: ${error instanceof Error ? error.message : "service unavailable"}. It will retry after you pause.`),
    });
    if (!started) {
      setMicState("unavailable");
      setConversationMicError(speech.error || "The microphone could not start. Please type your response.");
    }
  }

  function submitConversationAnswer() {
    const answer = conversationAnswer.trim();
    if (!answer || busy || conversationSubmittedRef.current) return;
    conversationSubmittedRef.current = true;
    if (isIntroduction && (speech.listening || speech.transcribing)) {
      introductionTextEditedRef.current = true;
      speech.cancel();
    } else if (speech.listening || speech.transcribing) {
      speech.cancel();
    }
    onAnswer(answer, { timeTakenSec: 0 });
    setConversationAnswer("");
  }

  // Keep a warm microphone stream ready across turns so barge-in and listening
  // start without cold device-open delays.
  useEffect(() => {
    voiceInterruptionLog("component_mounted");
    warmMicrophone();
    const tracker = agentSpeechTrackerRef.current;
    return () => {
      tracker.clear();
      releaseWarmMicrophone();
    };
  }, []);

  useEffect(() => {
    if (conversationStage && speech.error) {
      setMicState("unavailable");
    }
  }, [conversationStage, speech.error]);

  useEffect(() => {
    if (state.step === "completed") {
      releaseWarmMicrophone();
    }
  }, [state.step]);

  useEffect(() => {
    if (!conversationalPromptKey) return;
    conversationSubmittedRef.current = false;
    latestConversationTranscriptRef.current = "";
    setConversationAnswer("");
    let active = true;
    let bargeInSubmitTimer: number | undefined;
    const scheduleBargeInSubmit = () => {
      if (!active || conversationSubmittedRef.current) return;
      if (!latestConversationTranscriptRef.current.trim()) return;
      window.clearTimeout(bargeInSubmitTimer);
      bargeInSubmitTimer = window.setTimeout(() => {
        if (!active || conversationSubmittedRef.current) return;
        const latest = latestConversationTranscriptRef.current.trim();
        if (latest) acceptConversationTranscript(latest, true);
      }, 5_000);
    };
    const startListening = () => {
      if (!active || ttsActiveRef.current) return;
      voiceInterruptionLog("listening_restarted", { section: state.step, ttsActive: ttsActiveRef.current, srActive: speech.listening, playbackId: speechEpochRef.current });
      if (!speech.supported) {
        setMicState("unavailable");
        setConversationMicError("Microphone unavailable: speech recognition is not supported in this browser. Retry microphone access or switch to a supported browser.");
        return;
      }
      setConversationMicError("");
      setMicState("listening");
      if (isIntroduction) {
        introductionFinalTranscriptRef.current = false;
        introductionTextEditedRef.current = false;
      } else {
        closingQuestionTextEditedRef.current = false;
      }
      const started = speech.start((transcript, final) => {
        if (!active) return;
        if (bargeInSubmitTimer !== undefined) {
          window.clearTimeout(bargeInSubmitTimer);
          bargeInSubmitTimer = undefined;
        }
        acceptConversationTranscript(transcript, final);
        if (!final && transcript.trim()) scheduleBargeInSubmit();
      }, {
        autoStopOnSilence: true,
        silenceMs: 5_000,
        requireSpeech: true,
        finalFromPreview: true,
        allowNonEnglish: isIntroduction,
        onVoiceDetected: () => {
          if (bargeInSubmitTimer !== undefined) scheduleBargeInSubmit();
        },
        onPreviewError: (error) => setConversationMicError(`Live transcription failed: ${error instanceof Error ? error.message : "service unavailable"}. It will retry after you pause.`),
      });
      if (!started) {
        setMicState("unavailable");
        voiceInterruptionLog("listening_failed", { section: state.step, questionOrder: state.questionOrder ?? null, reason: "speech_start_failed" });
        setConversationMicError("Microphone unavailable. Please allow microphone access and retry.");
      } else {
        voiceInterruptionLog("listening_started", { section: state.step, questionOrder: state.questionOrder ?? null, micState: "listening" });
      }
    };
    const prompt = state.step === "awaiting_greeting"
      ? mockInterviewGreetingPrompt(state)
      : state.step === "awaiting_introduction"
        ? state.lastAgentMessage || mockInterviewOpeningPrompt(state.candidateName, state.previousStep === "awaiting_greeting")
        : pendingClosingFeedback && state.conversationTransition
          ? state.conversationTransition
          : state.conversationSpeech || MOCK_INTERVIEW_CLOSING_PROMPT;
    const playbackType: "feedback" | "instruction" = pendingClosingFeedback ? "feedback" : "instruction";
    const finishClosingFeedback = () => {
      if (!active || !pendingClosingFeedback || !closingFeedbackKey) return false;
      ttsActiveRef.current = false;
      setMicState("idle");
      setClosingFeedbackDoneKey(closingFeedbackKey);
      return true;
    };
    const speakText = (textToSpeak: string, useDirect = false) => {
      if (!active) return;
      const myEpoch = ++speechEpochRef.current;
      setTtsError("");
      currentSpokenTextRef.current = textToSpeak;
      if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
        speech.stop();
        const trackedId = agentSpeechTrackerRef.current.start(textToSpeak);
        voiceInterruptionLog("tts_start", { section: state.step, ttsActive: true, srActive: false, playbackId: myEpoch, chars: textToSpeak.length });
        setMicState("speaking");
        ttsActiveRef.current = true;
        const handlers = {
          onPieceStart: (_idx: number, _piece: string, remaining: string) => {
            if (!active || speechEpochRef.current !== myEpoch) return;
            playbackRef.current.remainingText = remaining;
            agentSpeechTrackerRef.current.updateProgress(trackedId, remaining);
          },
          onEnd: () => {
            agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            playbackRef.current.interrupted = false;
            playbackRef.current.remainingText = "";
            if (finishClosingFeedback()) return;
            ttsActiveRef.current = false;
            startListening();
          },
          onError: () => {
            agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            playbackRef.current.interrupted = false;
            playbackRef.current.remainingText = "";
            if (finishClosingFeedback()) return;
            ttsActiveRef.current = false;
            setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
            startListening();
          },
        };
        const promise = useDirect
          ? speakDirectBrowserTts(textToSpeak, handlers)
          : speakBrowserText(textToSpeak, handlers, true);
        void promise
          .then((started) => {
            if (!started) agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            if (!started) {
              if (finishClosingFeedback()) return;
              ttsActiveRef.current = false;
              setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
              startListening();
            }
          })
          .catch(() => {
            agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            if (finishClosingFeedback()) return;
            ttsActiveRef.current = false;
            setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
            startListening();
          });
      } else {
        if (finishClosingFeedback()) return;
        startListening();
      }
    };
    const speakPrompt = () => {
      playbackRef.current = {
        originalText: prompt,
        remainingText: prompt,
        type: playbackType,
        interrupted: false,
      };
      speakText(prompt, false);
    };
    interruptSpeechRef.current = (bargeInTranscript?: string) => {
      if (!active) return;
      const trimmedBargeIn = (bargeInTranscript || "").trim();
      voiceInterruptionLog("interruption_callback_invoked", {
        section: state.step,
        ttsActive: ttsActiveRef.current,
        srActive: true,
        playbackId: speechEpochRef.current,
        transcript: trimmedBargeIn || undefined,
      });
      if (trimmedBargeIn && isResumeSpeechCommand(trimmedBargeIn) && playbackRef.current.interrupted) {
        resumeSpeechRef.current();
        return;
      }
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      playbackRef.current.interrupted = true;
      voiceInterruptionLog("tts_stop_requested", { section: state.step, ttsActive: false, srActive: false, playbackId: speechEpochRef.current, remainingChars: playbackRef.current.remainingText.length });
      agentSpeechTrackerRef.current.cancel();
      stopSpeaking();
      voiceInterruptionLog("tts_stopped", { section: state.step, ttsActive: false, srActive: false, playbackId: speechEpochRef.current });
      startListening();
      if (trimmedBargeIn && !isPureStopCue(trimmedBargeIn) && !isResumeSpeechCommand(trimmedBargeIn)) {
        voiceInterruptionLog("candidate_transcript_accepted", { section: state.step, ttsActive: false, srActive: true, playbackId: speechEpochRef.current, transcript: trimmedBargeIn });
        acceptConversationTranscript(trimmedBargeIn, false);
        scheduleBargeInSubmit();
      }
    };
    resumeSpeechRef.current = () => {
      if (!active || !playbackRef.current.interrupted) return;
      const textToResume = playbackRef.current.remainingText || playbackRef.current.originalText;
      if (!textToResume) return;
      playbackRef.current.interrupted = false;
      speech.cancel();
      latestConversationTranscriptRef.current = "";
      setConversationAnswer("");
      voiceInterruptionLog("remaining_speech_resumed", { stage: state.step, chars: textToResume.length });
      speakText(textToResume, false);
    };
    retrySpeechRef.current = () => {
      unlockSpeechSynthesis();
      playbackRef.current = {
        originalText: prompt,
        remainingText: prompt,
        type: playbackType,
        interrupted: false,
      };
      speakText(prompt, true);
    };
    speakPrompt();
    return () => {
      active = false;
      window.clearTimeout(bargeInSubmitTimer);
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      retrySpeechRef.current = () => {};
      interruptSpeechRef.current = () => {};
      resumeSpeechRef.current = () => {};
      speech.stop();
      stopSpeaking();
      setMicState("idle");
    };
    // Prompt speech should only restart when the interview enters a prompt stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationalPromptKey]);

  /** The browser's own recognizer is only a fallback for a browser that
   * cannot record: whenever the recording runs, on every device, the live
   * text and the answer of record both come from OpenAI's GPT transcription. */
  function startLiveTranscript(recordingStarted: boolean, onText: (text: string) => void = acceptVoiceTranscript): boolean {
    if (!speech.supported || recordingStarted) return false;
    return speech.start(onText);
  }

  function microphoneStatus(recordingStarted: boolean, startedListening: boolean, retry = false): string {
    micActiveRef.current = recordingStarted || startedListening;
    if (recordingStarted) {
      setMicState("listening");
      if (startedListening) return retry ? "No answer detected. Please answer the question." : "Microphone is on";
      return `${retry ? "No answer detected. " : ""}Your words appear below as you speak. Stop talking for 7 seconds to submit.`;
    }
    if (startedListening) {
      setMicState("listening");
      return retry ? "No answer detected. Please answer the question." : "Browser transcription active";
    }
    setMicState("unavailable");
    return micErrorRef.current
      ? `${micErrorRef.current} Please retry microphone access.`
      : retry ? "No answer detected. Microphone unavailable — please retry microphone access." : "Microphone unavailable. Please allow microphone access and retry.";
  }

  /** The candidate was heard: the silence rules now wait for a pause. */
  function markVoice() {
    lastVoiceAtRef.current = Date.now();
    if (promptedAtRef.current !== null) {
      promptedAtRef.current = null;
      setAwayPrompt(false);
    }
  }

  function resetSilenceTracking() {
    answeringSinceRef.current = Date.now();
    lastVoiceAtRef.current = null;
    promptedAtRef.current = null;
    micPausedRef.current = false;
    micActiveRef.current = false;
    previewSessionRef.current += 1;
    previewInFlightRef.current = false;
    previewCountRef.current = 0;
    previewChunksRef.current = 0;
    lastPreviewAtRef.current = 0;
    lastPreviewTextRef.current = "";
    lastAcceptedTranscriptRef.current = "";
    audioActivityAtRef.current = 0;
    audibleSignalAtRef.current = 0;
    lastRmsLogAtRef.current = 0;
    previewFailuresRef.current = 0;
    setAwayPrompt(false);
    setSilenceHint("");
  }

  function isAgentSpeechEcho(text: string): boolean {
    if (isQuestionEcho(text, state.question) || isQuestionEcho(text, AWAY_PROMPT)) return true;
    return agentSpeechTrackerRef.current.isEcho(text, [
      state.question,
      state.conversationTransition,
      currentSpokenTextRef.current,
      AWAY_PROMPT,
    ]);
  }

  /** `fromPreview`: text from the phone's live preview transcription, which
   * lags behind the voice and so is not itself a sign of speaking. */
  function acceptVoiceTranscript(text: string, fromPreview = false, capturedAt?: number) {
    if (text.trim() === FINALIZE_REVEAL_ACTION) return;
    // Another language is never shown or kept as the answer (English only).
    if (text && !isEnglishText(text)) return;
    if (!text || submittedRef.current) return;
    if (isTranscriptionPromptHallucination(text)) return;
    if (isAgentSpeechEcho(text)) return;
    // The browser recognizer can pick up the interviewer's own voice.
    if (!fromPreview && ttsActiveRef.current) return;
    const normalized = normalizedTranscriptContent(text);
    if (!normalized) return;
    if (playbackRef.current.interrupted && isResumeSpeechCommand(text)) {
      if (normalized === lastAcceptedTranscriptRef.current) return;
      lastAcceptedTranscriptRef.current = normalized;
      voiceInterruptionLog("resume_command_detected", { source: fromPreview ? "preview" : "live" });
      resumeSpeechRef.current();
      return;
    }
    if (normalized === lastAcceptedTranscriptRef.current) return;
    lastAcceptedTranscriptRef.current = normalized;
    if (fromPreview) {
      lastVoiceAtRef.current = Math.max(lastVoiceAtRef.current ?? 0, capturedAt ?? Date.now());
      if (promptedAtRef.current !== null) {
        promptedAtRef.current = null;
        setAwayPrompt(false);
      }
    } else {
      markVoice();
    }
    const cleanText = deduplicateAdjacentSentences(text);
    const isControlUtterance = isNonAnswerInInterviewUtterance(cleanText, state.awaitingClarificationConfirmation);
    const combined = combineDraftAndSpeech(frozenDraftRef.current, cleanText);
    if (!state.awaitingClarificationConfirmation && !isControlUtterance) {
      currentTurnDraftRef.current = cleanText;
    }
    const displayText = isControlUtterance ? cleanText : combined;
    spokenRef.current = displayText;
    setSpokenAnswer(displayText);
    if (!typedEditedRef.current) {
      typedRef.current = displayText;
      setTypedAnswer(displayText);
    }
  }

  /** Listens to the recording's own microphone stream for speech, so the
   * silence rules work on phones, where no browser recognizer runs. */
  function startVoiceDetection(stream: MediaStream) {
    vadStopRef.current?.();
    const AudioContextCtor = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    let context: AudioContext;
    try {
      context = new AudioContextCtor();
      const audioContext = context;
      const updateWorking = () => { vadWorkingRef.current = audioContext.state === "running"; };
      // Started without a tap, a phone may keep it suspended until the next
      // one: resume on the first touch, and until then the live preview does
      // not wait for the meter to hear speech.
      const resumeOnTouch = () => { void audioContext.resume?.().then(updateWorking, updateWorking); };
      document.addEventListener("pointerdown", resumeOnTouch);
      document.addEventListener("touchstart", resumeOnTouch);
      audioContext.onstatechange = updateWorking;
      updateWorking();
      void audioContext.resume?.().then(updateWorking, updateWorking);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      // Speech, not a fan, TV, or background noise (lib/voiceActivity.ts).
      const read = analyserReader(analyser, new VoiceDetector({
        minLevel: 0.03,
        aboveNoise: 3.2,
        voiceBand: 0.45,
        holdFrames: 3,
      }));
      let peakRms = 0;
      const timer = window.setInterval(() => {
        if (micPausedRef.current || ttsActiveRef.current) return;
        const sample = read();
        if (sample.rms > peakRms) peakRms = sample.rms;
        const now = Date.now();
        if (sample.rms > 0.002) {
          muteObservationRef.current?.onSignal();
        }
        if (sample.rms >= 0.008) {
          audibleSignalAtRef.current = now;
        }
        if (sample.speaking) {
          audioActivityAtRef.current = now;
          if (promptedAtRef.current !== null) {
            promptedAtRef.current = null;
            setAwayPrompt(false);
          }
        }
        if (IS_VITE_DEV && now - lastRmsLogAtRef.current >= 2000) {
          lastRmsLogAtRef.current = now;
          voiceInterruptionLog("mic_audio_rms", {
            rms: Number(sample.rms.toFixed(4)),
            peakRms: Number(peakRms.toFixed(4)),
            speaking: sample.speaking,
          });
        }
      }, 100);
      vadStopRef.current = () => {
        window.clearInterval(timer);
        document.removeEventListener("pointerdown", resumeOnTouch);
        document.removeEventListener("touchstart", resumeOnTouch);
        vadWorkingRef.current = false;
        if (context.state !== "closed") void context.close();
        vadStopRef.current = null;
      };
    } catch {
      // No level meter: the browser recognizer's text (desktop) still counts
      // as speech, and the question timer still applies.
    }
  }

  function closeAudioStream() {
    vadStopRef.current?.();
    muteObservationRef.current?.cancel();
    muteObservationRef.current = null;
    trackListenerCleanupRef.current?.();
    trackListenerCleanupRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  }

  async function beginAudioCapture(forceFresh = false): Promise<boolean> {
    if (!recordingSupported) return false;
    // Mobile Web Speech may end after a pause even while MediaRecorder is
    // correctly capturing the full answer. Restart only recognition in that
    // case; resetting this recorder would discard the answer's first part.
    if (!forceFresh && mediaRecorderRef.current?.state === "recording") return true;
    if (!forceFresh && mediaRecorderRef.current?.state === "paused") {
      mediaRecorderRef.current.resume();
      setRecording(true);
      return true;
    }
    closeAudioStream();
    audioChunksRef.current = [];
    capturedAudioRef.current = null;
    setHasCapturedAudio(false);
    micErrorRef.current = "";
    try {
      if (forceFresh) {
        releaseWarmMicrophone();
        warmMicrophone();
      }
      const stream = await acquireMicrophone();
      const streamState = inspectMediaStreamAudio(stream);
      voiceInterruptionLog("mic_stream_acquired", {
        section: state.step,
        questionOrder: state.questionOrder ?? null,
        active: streamState.active,
        usable: streamState.usable,
        muted: streamState.muted,
        failureReason: streamState.failureReason,
        tracks: streamState.tracks,
      });
      if (!streamState.usable) {
        micErrorRef.current = streamState.failureReason === "ended"
          ? "Your microphone was disconnected. Please reconnect it and retry microphone access."
          : streamState.failureReason === "disabled"
            ? "Your microphone track is disabled. Please enable it and retry microphone access."
            : "Your microphone stream is inactive. Please retry microphone access.";
        stream.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current = null;
        setRecording(false);
        setMicState("unavailable");
        return false;
      }
      const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      const candidateTypes = appleMobile
        ? ["audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm"]
        : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4", "audio/mp4;codecs=mp4a.40.2"];
      const preferredType = typeof MediaRecorder.isTypeSupported === "function"
        ? candidateTypes.find((type) => MediaRecorder.isTypeSupported(type))
        : undefined;
      const recorder = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      let muteTimer: number | undefined;
      let sawSignal = false;
      const cancelMuteTimer = () => {
        if (muteTimer !== undefined) {
          window.clearTimeout(muteTimer);
          muteTimer = undefined;
        }
      };
      const startMuteObservation = () => {
        if (muteTimer !== undefined || sawSignal) return;
        muteTimer = window.setTimeout(() => {
          muteTimer = undefined;
          if (sawSignal || mediaStreamRef.current !== stream) return;
          const latestState = inspectMediaStreamAudio(stream);
          if (latestState.muted) {
            voiceInterruptionLog("mic_track_muted_persisted", { section: state.step, questionOrder: state.questionOrder ?? null });
            micErrorRef.current = "Your microphone is muted at the system or browser level. Please unmute it and retry microphone access.";
            if (mediaRecorderRef.current?.state === "recording") {
              try { mediaRecorderRef.current.pause(); } catch { /* Ignore */ }
            }
            setRecording(false);
            setMicState("unavailable");
            setVoiceStatus("Your microphone is muted at the system or browser level. Please unmute it and retry microphone access.");
          }
        }, 2500);
      };
      muteObservationRef.current = {
        onSignal: () => {
          sawSignal = true;
          cancelMuteTimer();
        },
        cancel: cancelMuteTimer,
      };
      if (streamState.muted) startMuteObservation();
      const audioTracks = typeof stream.getAudioTracks === "function"
        ? stream.getAudioTracks()
        : typeof stream.getTracks === "function"
          ? stream.getTracks()
          : [];
      const trackCleanups: Array<() => void> = [];
      for (const track of audioTracks) {
        if (typeof track.addEventListener === "function") {
          const onUnmute = () => {
            voiceInterruptionLog("mic_track_unmuted", { section: state.step, questionOrder: state.questionOrder ?? null });
            cancelMuteTimer();
          };
          const onMute = () => {
            voiceInterruptionLog("mic_track_muted", { section: state.step, questionOrder: state.questionOrder ?? null });
            sawSignal = false;
            startMuteObservation();
          };
          const onEnded = () => {
            cancelMuteTimer();
            voiceInterruptionLog("mic_track_ended", { section: state.step, questionOrder: state.questionOrder ?? null });
            micErrorRef.current = "Your microphone was disconnected. Please reconnect it and retry microphone access.";
            setRecording(false);
            setMicState("unavailable");
            setVoiceStatus("Your microphone was disconnected. Please reconnect it and retry microphone access.");
          };
          track.addEventListener("unmute", onUnmute);
          track.addEventListener("mute", onMute);
          track.addEventListener("ended", onEnded);
          trackCleanups.push(() => {
            track.removeEventListener("unmute", onUnmute);
            track.removeEventListener("mute", onMute);
            track.removeEventListener("ended", onEnded);
          });
        }
      }
      trackListenerCleanupRef.current = () => { trackCleanups.forEach((fn) => fn()); };
      startVoiceDetection(stream);
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      });
      await new Promise<void>((resolve, reject) => {
        recorder.addEventListener("start", () => resolve(), { once: true });
        recorder.addEventListener("error", () => reject(new Error("Audio recording could not start.")), { once: true });
        recorder.start(250);
      });
      setRecording(true);
      return true;
    } catch (error) {
      micErrorRef.current = microphoneErrorMessage(error);
      mediaRecorderRef.current = null;
      setRecording(false);
      closeAudioStream();
      return false;
    }
  }

  async function finishAudioCapture(): Promise<Blob | null> {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      closeAudioStream();
      return capturedAudioRef.current;
    }
    if (recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        recorder.addEventListener("stop", () => resolve(), { once: true });
        recorder.stop();
      });
    }
    const type = recorder.mimeType || audioChunksRef.current[0]?.type || "audio/webm";
    const blob = audioChunksRef.current.length ? new Blob(audioChunksRef.current, { type }) : null;
    mediaRecorderRef.current = null;
    closeAudioStream();
    setRecording(false);
    if (blob?.size) {
      capturedAudioRef.current = blob;
      setHasCapturedAudio(true);
    }
    return blob;
  }

  function discardAudioCapture() {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    capturedAudioRef.current = null;
    setRecording(false);
    setHasCapturedAudio(false);
    closeAudioStream();
  }

  useEffect(() => {
    if (!spokenTurnKey) return;
    let active = true;
    let starting = false;
    submittedRef.current = false;
    typedEditedRef.current = false;
    capturedAudioRef.current = null;
    setHasCapturedAudio(false);
    if (draftQuestionKeyRef.current !== questionKey) {
      draftQuestionKeyRef.current = questionKey;
      frozenDraftRef.current = "";
      currentTurnDraftRef.current = "";
      spokenRef.current = "";
      typedRef.current = "";
      setSpokenAnswer("");
      setTypedAnswer("");
    } else {
      if (currentTurnDraftRef.current) {
        frozenDraftRef.current = combineDraftAndSpeech(frozenDraftRef.current, currentTurnDraftRef.current);
        currentTurnDraftRef.current = "";
      }
      const preserved = frozenDraftRef.current;
      spokenRef.current = preserved;
      typedRef.current = preserved;
      setSpokenAnswer(preserved);
      setTypedAnswer(preserved);
    }

    async function startAnswering() {
      if (!active || submittedRef.current || starting) return;
      starting = true;
      try {
        ttsActiveRef.current = false;
        voiceInterruptionLog("listening_restarted", { section: state.step, ttsActive: false, srActive: true, playbackId: speechEpochRef.current, questionOrder: state.questionOrder });
        resetSilenceTracking();
        setVoiceStatus(recordingSupported || speech.supported ? "Starting microphone..." : "Microphone unavailable.");
        if (!recordingSupported && !speech.supported) {
          setMicState("unavailable");
          return;
        }
        voiceInterruptionLog("mic_start", { section: state.step, ttsActive: ttsActiveRef.current, srActive: false, playbackId: speechEpochRef.current });
        const recordingStarted = await beginAudioCapture();
        if (!active || submittedRef.current || ttsActiveRef.current) {
          discardAudioCapture();
          return;
        }
        const startedListening = startLiveTranscript(recordingStarted, (text) => {
          if (active) acceptVoiceTranscript(text);
        });
        voiceInterruptionLog(recordingStarted || startedListening ? "listening_started" : "listening_failed", {
          section: state.step,
          questionOrder: state.questionOrder ?? null,
          recordingStarted,
          startedListening,
        });
        setVoiceStatus(microphoneStatus(recordingStarted, startedListening));
      } finally {
        starting = false;
      }
    }
    beginAnswerRef.current = () => { void startAnswering(); };

    const spokenQuestion = state.conversationSpeech || [state.conversationTransition, state.question].filter(Boolean).join("\n\n");
    const playbackType: "question" | "clarification" | "feedback" | "instruction" = state.awaitingClarificationConfirmation
      ? "clarification"
      : state.conversationTransition
        ? "feedback"
        : "question";
    const speakTextWithTracking = (textToSpeak: string, useDirect = false) => {
      if (!active) return;
      const myEpoch = ++speechEpochRef.current;
      setTtsError("");
      currentSpokenTextRef.current = textToSpeak;
      if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
        // Stop microphone capture while interviewer is speaking.
        stopSpeechRef.current();
        discardAudioCapture();
        const trackedId = agentSpeechTrackerRef.current.start(textToSpeak);
        ttsActiveRef.current = true;
        voiceInterruptionLog("tts_start", { stage: state.step, type: playbackType, chars: textToSpeak.length });
        setMicState("speaking");
        setVoiceStatus("Speaking...");
        const handlers = {
          onPieceStart: (_idx: number, _piece: string, remaining: string) => {
            if (!active || speechEpochRef.current !== myEpoch) return;
            playbackRef.current.remainingText = remaining;
            agentSpeechTrackerRef.current.updateProgress(trackedId, remaining);
          },
          onEnd: () => {
            agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            playbackRef.current.interrupted = false;
            playbackRef.current.remainingText = "";
            if (state.pendingReveal && state.pendingReveal.questionOrder === state.questionOrder) {
              if (revealFinalizeSentRef.current === spokenTurnKey) return;
              revealFinalizeSentRef.current = spokenTurnKey;
              ttsActiveRef.current = false;
              setMicState("processing");
              onAnswerRef.current(FINALIZE_REVEAL_ACTION, { timeTakenSec: 0 });
              return;
            }
            startAnswering();
          },
          onError: () => {
            agentSpeechTrackerRef.current.end(trackedId);
            if (!active || speechEpochRef.current !== myEpoch) return;
            setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
            startAnswering();
          },
        };
        const promise = useDirect
          ? speakDirectBrowserTts(textToSpeak, handlers)
          : speakBrowserText(textToSpeak, handlers, true);
        void promise.then((started) => {
          if (!started) agentSpeechTrackerRef.current.end(trackedId);
          if (!active || speechEpochRef.current !== myEpoch) return;
          if (!started) {
            setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
            startAnswering();
          }
        }).catch(() => {
          agentSpeechTrackerRef.current.end(trackedId);
          if (!active || speechEpochRef.current !== myEpoch) return;
          setTtsError("Interviewer audio could not play automatically. Click Retry audio to hear it.");
          startAnswering();
        });
      } else {
        startAnswering();
      }
    };
    const speakTurn = () => {
      playbackRef.current = {
        originalText: spokenQuestion,
        remainingText: spokenQuestion,
        type: playbackType,
        interrupted: false,
      };
      speakTextWithTracking(spokenQuestion, false);
    };
    interruptSpeechRef.current = (bargeInTranscript?: string) => {
      if (!active) return;
      const trimmedBargeIn = (bargeInTranscript || "").trim();
      voiceInterruptionLog("interruption_callback_invoked", {
        section: state.step,
        ttsActive: ttsActiveRef.current,
        srActive: true,
        playbackId: speechEpochRef.current,
        transcript: trimmedBargeIn || undefined,
      });
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      playbackRef.current.interrupted = true;
      voiceInterruptionLog("tts_stop_requested", { section: state.step, ttsActive: false, srActive: false, playbackId: speechEpochRef.current, remainingChars: playbackRef.current.remainingText.length });
      agentSpeechTrackerRef.current.cancel();
      stopSpeaking();
      voiceInterruptionLog("tts_stopped", { section: state.step, ttsActive: false, srActive: false, playbackId: speechEpochRef.current });
      void startAnswering();
      if (trimmedBargeIn && !isPureStopCue(trimmedBargeIn) && !isResumeSpeechCommand(trimmedBargeIn)) {
        voiceInterruptionLog("candidate_transcript_accepted", { section: state.step, ttsActive: false, srActive: true, playbackId: speechEpochRef.current, transcript: trimmedBargeIn });
        acceptVoiceTranscript(trimmedBargeIn);
      }
    };
    resumeSpeechRef.current = () => {
      if (!active || !playbackRef.current.interrupted) return;
      const textToResume = playbackRef.current.remainingText || playbackRef.current.originalText;
      if (!textToResume) return;
      playbackRef.current.interrupted = false;
      spokenRef.current = frozenDraftRef.current;
      typedRef.current = frozenDraftRef.current;
      setSpokenAnswer(frozenDraftRef.current);
      setTypedAnswer(frozenDraftRef.current);
      voiceInterruptionLog("remaining_speech_resumed", { chars: textToResume.length });
      speakTextWithTracking(textToResume, false);
    };
    retrySpeechRef.current = () => {
      unlockSpeechSynthesis();
      playbackRef.current = {
        originalText: spokenQuestion,
        remainingText: spokenQuestion,
        type: playbackType,
        interrupted: false,
      };
      speakTextWithTracking(spokenQuestion, true);
    };
    speakTurn();

    return () => {
      active = false;
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      beginAnswerRef.current = () => {};
      retrySpeechRef.current = () => {};
      interruptSpeechRef.current = () => {};
      resumeSpeechRef.current = () => {};
      stopSpeechRef.current();
      discardAudioCapture();
      stopSpeaking();
      setMicState("idle");
    };
    // Every new question or interviewer conversational turn starts a fresh speech + mic cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spokenTurnKey]);

  useEffect(() => {
    if (state.step !== "completed" || !state.summary) return;
    if (!("speechSynthesis" in window && "SpeechSynthesisUtterance" in window)) return;
    let active = true;
    const myEpoch = ++speechEpochRef.current;
    const message = state.conversationSpeech || "Interview complete. Your scores and answer feedback are ready.";
    currentSpokenTextRef.current = message;
    ttsActiveRef.current = true;
    setMicState("speaking");
    interruptSpeechRef.current = () => {
      if (!active) return;
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      stopSpeaking();
      setMicState("idle");
    };
    const trackedSummaryId = agentSpeechTrackerRef.current.start(message);
    void speakBrowserText(message, {
      onEnd: () => {
        agentSpeechTrackerRef.current.end(trackedSummaryId);
        if (!active || speechEpochRef.current !== myEpoch) return;
        ttsActiveRef.current = false;
        setMicState("idle");
      },
      onError: () => {
        agentSpeechTrackerRef.current.end(trackedSummaryId);
        if (!active || speechEpochRef.current !== myEpoch) return;
        ttsActiveRef.current = false;
        setMicState("idle");
      },
    }, true);
    return () => {
      active = false;
      speechEpochRef.current += 1;
      ttsActiveRef.current = false;
      agentSpeechTrackerRef.current.cancel(trackedSummaryId);
      interruptSpeechRef.current = () => {};
      setMicState("idle");
      stopSpeaking();
    };
  }, [state.step, state.summary, state.conversationSpeech]);

  // Voice barge-in: detect genuine English candidate speech while the
  // interviewer is speaking, rejecting Tamil, background noise, and AI echo.
  useEffect(() => {
    voiceInterruptionLog("interruption_effect_entered", { micState, ttsActive: ttsActiveRef.current });
    if (micState !== "speaking") return;
    const SpeechRecognitionAPI = typeof window !== "undefined"
      ? ((window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition
        || (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition)
      : undefined;
    const recognitionLang = typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en-")
      ? navigator.language
      : "en-US";
    voiceInterruptionLog("recognition_api_checked", { available: Boolean(SpeechRecognitionAPI), lang: recognitionLang });
    setVoiceDiag((prev) => ({
      ...prev,
      srAvailable: Boolean(SpeechRecognitionAPI),
      srStatus: SpeechRecognitionAPI ? "starting" : "unavailable",
      decision: "none",
    }));

    let stopped = false;
    const turnStartedAt = Date.now();
    const seenTranscripts = new Set<string>();
    let clipCleanup: (() => void) | null = null;
    const startClipFallback = () => {
      if (stopped || clipCleanup || !ttsActiveRef.current || !state.sessionToken) return;
      if (typeof MediaRecorder === "undefined" || typeof window === "undefined") return;
      const AudioContextCtor = window.AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      setVoiceDiag((prev) => ({ ...prev, srStatus: "clip_fallback" }));
      let fallbackStopped = false;
      let timer: number | undefined;
      let clipTimer: number | undefined;
      let context: AudioContext | null = null;
      let streamRef: MediaStream | null = null;
      let recorderRef: MediaRecorder | null = null;
      let headerChunk: Blob | null = null;
      const rollingChunks: Blob[] = [];
      let checkingClip = false;
      void acquireMicrophone().then((stream) => {
        if (stopped || fallbackStopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef = stream;
        context = new AudioContextCtor();
        void context.resume?.();
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(analyser);
        const read = analyserReader(analyser, new VoiceDetector({
          minLevel: 0.028,
          aboveNoise: 2.0,
          voiceBand: 0.42,
          holdFrames: 2,
        }));
        try {
          const recorder = new MediaRecorder(stream);
          recorderRef = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data.size <= 0) return;
            if (!headerChunk) {
              headerChunk = ev.data;
            } else {
              rollingChunks.push(ev.data);
              if (rollingChunks.length > 6) rollingChunks.shift();
            }
          };
          recorder.start(250);
        } catch {
          // Recorder unavailable; cannot verify clips.
          return;
        }
        const startedAt = performance.now();
        let since = 0;
        let lastSpokeAt = 0;
        timer = window.setInterval(() => {
          if (stopped || fallbackStopped || !ttsActiveRef.current || checkingClip) return;
          const { speaking } = read();
          const now = performance.now();
          if (now - startedAt < 450) {
            since = 0;
            lastSpokeAt = 0;
            return;
          }
          if (speaking) {
            since = since || now;
            lastSpokeAt = now;
          } else if (since && now - lastSpokeAt > 80) {
            since = 0;
          }
          if (since && now - since >= 240) {
            since = 0;
            checkingClip = true;
            clipTimer = window.setTimeout(() => {
              if (stopped || fallbackStopped || !ttsActiveRef.current || !state.sessionToken) {
                checkingClip = false;
                return;
              }
              const parts = headerChunk ? [headerChunk, ...rollingChunks] : [...rollingChunks];
              rollingChunks.length = 0;
              const clip = parts.length ? new Blob(parts, { type: recorderRef?.mimeType || "audio/webm" }) : null;
              if (!clip?.size) {
                checkingClip = false;
                return;
              }
              const capturedAt = Date.now();
              void transcribeMockInterviewConversationAudio(state.sessionToken, clip, conversationFocus, state.candidateName)
                .then((res) => {
                  if (stopped || fallbackStopped || !ttsActiveRef.current) return;
                  const rawTranscript = typeof res === "string"
                    ? res
                    : (res as { transcript?: string } | null | undefined)?.transcript;
                  const transcript = String(rawTranscript || "").trim();
                  const norm = normalizedTranscriptContent(transcript);
        const trackedClipEcho = agentSpeechTrackerRef.current.isEcho(transcript, [currentSpokenTextRef.current], capturedAt);
        const decision = trackedClipEcho
          ? { accepted: false, status: "rejected_ai_echo" as const }
          : validateEnglishInterruption(
            transcript,
            currentSpokenTextRef.current,
            capturedAt,
            { turnStartedAt, seenTranscripts },
          );
                  if (norm) seenTranscripts.add(norm);
                  setVoiceDiag((prev) => ({
                    ...prev,
                    onresultCount: prev.onresultCount + 1,
                    lastTranscript: transcript,
                    decision: decision.status,
                  }));
                  if (decision.accepted) {
                    stopped = true;
                    interruptSpeechRef.current(transcript);
                  }
                })
                .catch(() => { /* Ignore transient clip transcription error */ })
                .finally(() => { checkingClip = false; });
            }, 350);
          }
        }, 20);
      }).catch(() => { /* No microphone available */ });
      clipCleanup = () => {
        fallbackStopped = true;
        window.clearInterval(timer);
        window.clearTimeout(clipTimer);
        if (recorderRef && recorderRef.state !== "inactive") {
          try { recorderRef.stop(); } catch { /* Ignore */ }
        }
        streamRef?.getTracks().forEach((track) => track.stop());
        if (context && context.state !== "closed") void context.close();
      };
    };

    if (!SpeechRecognitionAPI) {
      voiceInterruptionLog("recognition_unavailable");
      startClipFallback();
      return () => {
        stopped = true;
        clipCleanup?.();
      };
    }

    let fatalError = false;
    let retryCount = 0;
    let emptyCycleCount = 0;
    let hadResultThisCycle = false;
    let restartTimer: number | undefined;

    const recognition = new (SpeechRecognitionAPI as new () => {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onstart: (() => void) | null;
      onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((event?: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      abort: () => void;
    })();
    recognition.lang = recognitionLang;
    recognition.continuous = true;
    recognition.interimResults = true;
    voiceInterruptionLog("recognition_init", { lang: recognition.lang });

    const startRecognition = () => {
      if (stopped || fatalError || !ttsActiveRef.current) return;
      hadResultThisCycle = false;
      voiceInterruptionLog("recognition_start_attempt", { retryCount, emptyCycleCount });
      setVoiceDiag((prev) => ({ ...prev, srStatus: emptyCycleCount > 0 || retryCount > 0 ? "restarting" : "starting" }));
      try {
        recognition.start();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        voiceInterruptionLog("recognition_start_error", { message });
        setVoiceDiag((prev) => ({ ...prev, srStatus: "error", lastError: message }));
        if (retryCount < 3) {
          retryCount += 1;
          voiceInterruptionLog("recognition_restart_scheduled", { delayMs: 250, retryCount });
          restartTimer = window.setTimeout(startRecognition, 250);
        } else {
          fatalError = true;
          startClipFallback();
        }
      }
    };

    recognition.onstart = () => {
      const baseDetails = {
        section: state.step,
        questionOrder: state.questionOrder ?? null,
        ttsActive: ttsActiveRef.current,
        voiceEngineSpeaking: isVoiceEngineSpeaking(),
        speechSynthesisSpeaking: typeof window !== "undefined" && Boolean(window.speechSynthesis?.speaking),
        srActive: true,
        playbackId: speechEpochRef.current,
      };
      voiceInterruptionLog("recognition_start", baseDetails);
      if (IS_VITE_DEV) {
        void getWarmMicrophoneState().then((mic) => {
          voiceInterruptionLog("recognition_mic_state", { section: state.step, questionOrder: state.questionOrder ?? null, ...mic });
        });
      }
      setVoiceDiag((prev) => ({ ...prev, srStatus: "active", onstartCount: prev.onstartCount + 1 }));
    };
    recognition.onresult = (event) => {
      if (stopped || !ttsActiveRef.current) return;
      retryCount = 0;
      hadResultThisCycle = true;
      emptyCycleCount = 0;
      voiceInterruptionLog("recognition_onresult", { section: state.step, ttsActive: ttsActiveRef.current, srActive: true, playbackId: speechEpochRef.current, resultIndex: event.resultIndex, length: event.results.length });
      const capturedAt = Date.now();
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const resultItem = event.results[i] as { isFinal?: boolean; 0?: { transcript?: string } } | undefined;
        const transcript = String(resultItem?.[0]?.transcript || "").trim();
        if (!transcript) continue;
        const isFinalResult = resultItem?.isFinal !== false;
        voiceInterruptionLog(isFinalResult ? "final_transcript_received" : "interim_transcript_received", {
          section: state.step,
          ttsActive: ttsActiveRef.current,
          srActive: true,
          playbackId: speechEpochRef.current,
          transcript,
        });
        const norm = normalizedTranscriptContent(transcript);
        const wordsCount = norm.split(" ").filter(Boolean).length;
        if (!isFinalResult && wordsCount < 2) {
          voiceInterruptionLog("interim_skipped_short", {
            section: state.step,
            questionOrder: state.questionOrder ?? null,
            transcript,
            wordsCount,
          });
          continue;
        }
        const trackedSrEcho = agentSpeechTrackerRef.current.isEcho(transcript, [currentSpokenTextRef.current], capturedAt);
        const decision = trackedSrEcho
          ? { accepted: false, status: "rejected_ai_echo" as const }
          : validateEnglishInterruption(
            transcript,
            currentSpokenTextRef.current,
            capturedAt,
            { turnStartedAt, seenTranscripts },
          );
        voiceInterruptionLog("interruption_validation", {
          section: state.step,
          questionOrder: state.questionOrder ?? null,
          micState,
          ttsActive: ttsActiveRef.current,
          srActive: true,
          playbackId: speechEpochRef.current,
          transcript,
          echoRejected: decision.status === "rejected_ai_echo",
          englishValid: decision.status !== "rejected_non_english",
          result: decision.status,
        });
        setVoiceDiag((prev) => ({
          ...prev,
          onresultCount: prev.onresultCount + 1,
          lastTranscript: transcript,
          decision: decision.status,
        }));
        if (!decision.accepted) {
          if (norm && isFinalResult) seenTranscripts.add(norm);
          continue;
        }
        if (norm) seenTranscripts.add(norm);
        stopped = true;
        window.clearTimeout(restartTimer);
        try { recognition.abort(); } catch { /* Ignore */ }
        interruptSpeechRef.current(transcript);
        return;
      }
    };
    recognition.onerror = (event) => {
      const code = event?.error || "unknown";
      // Intentional cleanup via recognition.abort() emits "aborted" in Chrome.
      if (stopped && code === "aborted") {
        voiceInterruptionLog("recognition_aborted_cleanup", { section: state.step, questionOrder: state.questionOrder ?? null, ttsActive: ttsActiveRef.current });
        return;
      }
      voiceInterruptionLog("recognition_onerror", {
        section: state.step,
        questionOrder: state.questionOrder ?? null,
        ttsActive: ttsActiveRef.current,
        voiceEngineSpeaking: isVoiceEngineSpeaking(),
        speechSynthesisSpeaking: typeof window !== "undefined" && Boolean(window.speechSynthesis?.speaking),
        error: code,
      });
      setVoiceDiag((prev) => ({ ...prev, srStatus: "error", lastError: code }));
      if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture") {
        fatalError = true;
        startClipFallback();
      } else if (retryCount < 3) {
        retryCount += 1;
        if (code === "network" && retryCount >= 2) {
          fatalError = true;
          startClipFallback();
        }
      } else {
        fatalError = true;
        startClipFallback();
      }
    };
    recognition.onend = () => {
      voiceInterruptionLog("recognition_onend", { section: state.step, ttsActive: ttsActiveRef.current, srActive: false, playbackId: speechEpochRef.current, stopped, fatalError, retryCount, emptyCycleCount });
      setVoiceDiag((prev) => ({ ...prev, srStatus: stopped ? "stopped" : prev.srStatus, onendCount: prev.onendCount + 1 }));
      if (stopped || fatalError || !ttsActiveRef.current) return;
      if (!hadResultThisCycle) emptyCycleCount += 1;
      if (emptyCycleCount >= 6 || retryCount >= 3) {
        fatalError = true;
        startClipFallback();
        return;
      }
      voiceInterruptionLog("recognition_restart_scheduled", { delayMs: 150, retryCount, emptyCycleCount });
      restartTimer = window.setTimeout(startRecognition, 150);
    };

    // Brief 60ms delay lets any just-aborted SpeechRecognition session finish
    // tearing down before starting the barge-in listener.
    restartTimer = window.setTimeout(startRecognition, 60);
    return () => {
      stopped = true;
      window.clearTimeout(restartTimer);
      clipCleanup?.();
      setVoiceDiag((prev) => ({ ...prev, srStatus: "stopped" }));
      try { recognition.abort(); } catch { /* Ignore */ }
    };
  }, [micState, conversationalPromptKey, spokenTurnKey]);

  async function submitAnswer(answer: string) {
    if (!isLive || busy || transcribing || submittedRef.current) return;
    const initialAnswer = answer.trim();
    if (initialAnswer === FINALIZE_REVEAL_ACTION) return;
    if (playbackRef.current.interrupted && isResumeSpeechCommand(initialAnswer)) {
      resumeSpeechRef.current();
      return;
    }
    if (!typedEditedRef.current && isAgentSpeechEcho(initialAnswer)) {
      spokenRef.current = "";
      typedRef.current = "";
      setSpokenAnswer("");
      setTypedAnswer("");
      setVoiceStatus("That was the interview question, not an answer. Please speak or type your answer.");
      return;
    }
    const hasAudio = recording
      || hasCapturedAudio
      || Boolean(mediaRecorderRef.current)
      || Boolean(capturedAudioRef.current?.size);
    if (!initialAnswer && !hasAudio) {
      setVoiceStatus("Speak your answer using the microphone before submitting.");
      return;
    }
    submittedRef.current = true;
    setMicState("processing");
    speech.stop();
    const shouldImproveTranscript = !typedEditedRef.current
      && hasAudio
      && Boolean(state.sessionToken && state.interviewId && state.questionOrder);
    if (shouldImproveTranscript) {
      setTranscribing(true);
      setVoiceStatus("Transcribing your recording with OpenAI...");
    }
    const recordedAudio = await finishAudioCapture();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    // Every agent works in English only: another language is not an answer.
    let notEnglish = Boolean(initialAnswer) && !isEnglishText(initialAnswer);
    let finalAnswer = notEnglish ? "" : initialAnswer;
    if (shouldImproveTranscript && recordedAudio?.size && state.sessionToken && state.interviewId && state.questionOrder) {
      try {
        const result = state.candidateName
          ? await transcribeMockInterviewAudio(state.sessionToken, state.interviewId, state.questionOrder, recordedAudio, state.candidateName)
          : await transcribeMockInterviewAudio(state.sessionToken, state.interviewId, state.questionOrder, recordedAudio);
        if (result.transcript?.trim() && !isEnglishText(result.transcript)) {
          notEnglish = true;
          finalAnswer = "";
        } else if (result.transcript?.trim() && !isEnglishNoticeEcho(result.transcript)) {
          notEnglish = false;
          const cleanTranscript = isAgentSpeechEcho(result.transcript.trim()) ? "" : deduplicateAdjacentSentences(result.transcript.trim());
          const isControl = Boolean(cleanTranscript) && isNonAnswerInInterviewUtterance(cleanTranscript, state.awaitingClarificationConfirmation);
          finalAnswer = isControl ? cleanTranscript : combineDraftAndSpeech(frozenDraftRef.current, cleanTranscript);
          if (cleanTranscript && !isControl) {
            currentTurnDraftRef.current = cleanTranscript;
          }
          spokenRef.current = finalAnswer;
          typedRef.current = finalAnswer;
          setSpokenAnswer(finalAnswer);
          setTypedAnswer(finalAnswer);
        }
      } catch {
        setVoiceStatus(initialAnswer
          ? "OpenAI transcription was unavailable. Using the live transcript."
          : "OpenAI could not transcribe this recording. Please start the microphone and try again.");
      } finally {
        setTranscribing(false);
      }
    } else if (shouldImproveTranscript) {
      setVoiceStatus("Using the live transcript because no complete audio recording was available.");
      setTranscribing(false);
    }
    if (!finalAnswer) {
      // Empty room audio can be hallucinated as the prompt question because
      // the transcription request includes that question for technical-term
      // context. Do not grade the prompt as the candidate's response.
      submittedRef.current = false;
      resetSilenceTracking();
      const listenAgain = async () => {
        const recordingStarted = recordingSupported ? await beginAudioCapture() : false;
        const startedListening = startLiveTranscript(recordingStarted);
        setVoiceStatus(notEnglish ? SPEAK_ENGLISH_MESSAGE : microphoneStatus(recordingStarted, startedListening, true));
      };
      if (notEnglish) {
        // Say it first, then listen again, so the notice is not recorded as the answer.
        setVoiceStatus(SPEAK_ENGLISH_MESSAGE);
        let resumed = false;
        const resume = () => { if (!resumed) { resumed = true; void listenAgain(); } };
        const started = await speakBrowserText(SPEAK_ENGLISH_MESSAGE, { onEnd: resume, onError: resume }).catch(() => false);
        if (!started) resume();
        return;
      }
      await listenAgain();
      return;
    }
    voiceInterruptionLog("transcript_submitted", { section: state.step, questionOrder: state.questionOrder ?? null, transcript: finalAnswer });
    onAnswerRef.current(finalAnswer, { timeTakenSec: 0, timedOut: false });
  }

  submitAnswerRef.current = submitAnswer;

  /** Re-transcribe the answer so far so it appears in the box while the
   * candidate is still speaking. */
  function refreshLivePreview() {
    const recorder = mediaRecorderRef.current;
    const chunks = audioChunksRef.current;
    if (!state.sessionToken || !state.interviewId || !state.questionOrder) return;
    if (!recorder || recorder.state !== "recording" || previewInFlightRef.current) return;
    if (previewCountRef.current >= MAX_PREVIEWS || chunks.length <= previewChunksRef.current) return;
    previewInFlightRef.current = true;
    previewCountRef.current += 1;
    previewChunksRef.current = chunks.length;
    const capturedAt = Date.now();
    lastPreviewAtRef.current = capturedAt;
    const session = previewSessionRef.current;
    const audio = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "audio/webm" });
    transcribeMockInterviewPreview(state.sessionToken, state.interviewId, state.questionOrder, audio)
      .then((result) => {
        if (session !== previewSessionRef.current || submittedRef.current) return;
        if (previewFailuresRef.current >= 2) setVoiceStatus(microphoneStatus(true, false));
        previewFailuresRef.current = 0;
        const text = result.transcript?.trim() ?? "";
        if (!text || !isEnglishText(text) || isEnglishNoticeEcho(text) || isAgentSpeechEcho(text)) return;
        if (!normalizedTranscriptContent(text)) return;
        if (normalizedTranscriptContent(text) !== normalizedTranscriptContent(lastPreviewTextRef.current)) {
          lastPreviewTextRef.current = text;
          acceptVoiceTranscript(text, true, capturedAt);
        }
      })
      .catch((error) => {
        // One missed preview only delays the live text; the full recording is
        // still transcribed on submit. Repeated failures are shown.
        if (session !== previewSessionRef.current || submittedRef.current) return;
        previewFailuresRef.current += 1;
        if (previewFailuresRef.current === 2) {
          const reason = error instanceof Error && error.message ? ` (${error.message})` : "";
          setVoiceStatus(`Live text isn't available right now${reason}. Keep speaking - your whole answer is still turned into text when you submit.`);
        }
      })
      .finally(() => {
        if (session === previewSessionRef.current) previewInFlightRef.current = false;
      });
  }

  function askAreYouThere() {
    promptedAtRef.current = Date.now();
    setAwayPrompt(true);
    if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
      ttsActiveRef.current = true;
      const trackedAwayId = agentSpeechTrackerRef.current.start(AWAY_PROMPT);
      const done = () => {
        agentSpeechTrackerRef.current.end(trackedAwayId);
        ttsActiveRef.current = false;
      };
      // A safety net in case the browser never reports the end.
      window.setTimeout(done, 4_000);
      void speakBrowserText(AWAY_PROMPT, { onEnd: done, onError: done }).then((started) => { if (!started) done(); });
    }
  }

  function endForInactivity() {
    submittedRef.current = true;
    speech.stop();
    discardAudioCapture();
    setAwayPrompt(false);
    setVoiceStatus("No answer was heard, so the interview has ended.");
    onExitRef.current("inactive");
  }

  useEffect(() => {
    if (!isLive || micState === "speaking" || submittedRef.current || busy || transcribing) return;
    const check = () => {
      if (submittedRef.current) return;
      const snapshot = {
        now: Date.now(),
        answeringSince: answeringSinceRef.current,
        lastVoiceAt: lastVoiceAtRef.current,
        promptedAt: promptedAtRef.current,
        manual: !micActiveRef.current || micPausedRef.current || typedEditedRef.current,
      };
      const next = secondsUntilAction(snapshot);
      if (state.awaitingClarificationConfirmation) {
        setSilenceHint("");
      } else {
        setSilenceHint(!next ? ""
          : next.action === "submit" ? `Pause detected - submitting your answer in ${next.seconds}s. Keep talking to continue.`
            : `No answer yet - the interview ends in ${next.seconds}s unless you start speaking.`);
      }
      const action = silenceAction(snapshot);
      if (action === "submit") {
        const candidateText = (typedRef.current || spokenRef.current).trim();
        const hasNewUtterance = !state.awaitingClarificationConfirmation
          || candidateText !== frozenDraftRef.current.trim();
        const previewPending = previewInFlightRef.current && snapshot.now - lastPreviewAtRef.current < 2_500;
        if (!previewPending && candidateText && hasNewUtterance) {
          void submitAnswerRef.current(candidateText);
        }
      }
      else if (action === "prompt" && !state.awaitingClarificationConfirmation) askAreYouThere();
      else if (action === "end" && !state.awaitingClarificationConfirmation) endForInactivity();
      // Live text (GPT transcription). Wait for the meter to hear audio only
      // when the meter is known to work; otherwise every new stretch of audio is sent.
      else if (!speech.listening
        && (audioActivityAtRef.current > lastPreviewAtRef.current || audibleSignalAtRef.current > lastPreviewAtRef.current || !vadWorkingRef.current)
        && snapshot.now - lastPreviewAtRef.current >= PREVIEW_INTERVAL_MS) refreshLivePreview();
    };
    const timer = window.setInterval(check, 250);
    return () => window.clearInterval(timer);
    // Refs carry the live values; restart only when the answer window changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionKey, micState, busy, transcribing, state.awaitingClarificationConfirmation]);

  async function downloadReport() {
    if (!state.sessionToken || !state.interviewId || downloading) return;
    setDownloadError("");
    setDownloading(true);
    try {
      await downloadMockInterviewReport(state.sessionToken, state.interviewId);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "The PDF could not be downloaded.");
    } finally {
      setDownloading(false);
    }
  }

  if ((state.step === "completed" || state.step === "report_pending") && state.summary) {
    const summary = state.summary;
    const metrics = [
      ["Overall score", summary.overall_score],
      ["Knowledge score", summary.technical_accuracy],
      ["Communication score", summary.communication_clarity],
      ["Confidence score", summary.confidence],
    ] as const;
    return <section className="mock-interview-panel mock-interview-report" aria-label="Mock interview report">
      <div className="mock-interview-header"><div><small>{summary.provisional ? "REPORT PENDING" : "INTERVIEW COMPLETE"}</small><h3>Your interview report</h3></div></div>
      {summary.provisional && <div className="mock-interview-report-pending" role="status" aria-live="polite">
        <p>{summary.report_message || "Your saved answer scores are available. The full AI evaluation is still processing."}</p>
        {onRetryReport && <button type="button" className="btn btn-primary" onClick={onRetryReport} disabled={busy}>Retry full report</button>}
      </div>}
      {summary.proctoring_note && <p className="mock-interview-proctoring-note">{summary.proctoring_note}</p>}
      <div className="mock-interview-scores">{metrics.map(([label, value]) => <div key={label} className="mock-interview-score"><span>{label}</span><strong>{score(value)}</strong></div>)}</div>
      {summary.provisional && <p className="mock-interview-scorecard-total">Provisional score from saved per-question verdicts.</p>}
      {summary.max_marks != null && <p className="mock-interview-scorecard-total">Correct-answer score: {summary.total_marks ?? 0} / {summary.max_marks} ({summary.max_marks} questions)</p>}
      {(() => {
        const counts = summary.status_counts ?? (summary.scorecard?.length ? summary.scorecard.reduce(
          (acc, item) => {
            if (item.status === "skipped") acc.skipped += 1;
            else if (item.status === "revealed") acc.revealed += 1;
            else if (item.status === "timed_out") acc.timed_out += 1;
            else if (item.verdict === "correct") acc.correct += 1;
            else if (item.verdict === "partial") acc.partially_correct += 1;
            else if (item.verdict === "wrong") acc.incorrect += 1;
            return acc;
          },
          { correct: 0, partially_correct: 0, incorrect: 0, skipped: 0, revealed: 0, timed_out: 0 },
        ) : null);
        if (!counts) return null;
        const parts = [
          `Correct: ${counts.correct ?? 0}`,
          `Partially correct: ${counts.partially_correct ?? 0}`,
          `Incorrect: ${counts.incorrect ?? 0}`,
          `Skipped: ${counts.skipped ?? 0}`,
          `Answer revealed: ${counts.revealed ?? 0}`,
        ];
        if ((counts.timed_out ?? 0) > 0) parts.push(`Timed out: ${counts.timed_out}`);
        return <p className="mock-interview-scorecard-breakdown">{parts.join(" · ")}</p>;
      })()}
      {summary.feedback && <p className="mock-interview-report-feedback">{compactFeedback(summary.feedback)}</p>}
      {(summary.strengths || summary.weaknesses) && <div className="mock-interview-feedback-grid">
        <div className="mock-interview-strengths"><strong>Strengths</strong>{feedbackPoints(summary.strengths).map((point, index) => <p key={index}>{point}</p>)}</div>
        <div className="mock-interview-weaknesses"><strong>Areas to Improve</strong>{feedbackPoints(summary.weaknesses).map((point, index) => <p key={index}>{point}</p>)}</div>
      </div>}
      <div className="mock-interview-report-actions">
        {Boolean(summary.subject_breakdown?.weak_subjects?.length) && onPracticeWeakTopics && <button type="button" className="btn btn-outline mock-interview-weak-topic-action" onClick={() => onPracticeWeakTopics(summary.subject_breakdown?.weak_subjects || [])} disabled={busy}>Practice Weak Skills</button>}
        {!summary.provisional && <button type="button" className="btn btn-primary" onClick={downloadReport} disabled={downloading}>{downloading ? "Preparing PDF..." : "Download PDF report"}</button>}
      </div>
      {downloadError && <p className="mock-interview-error" role="alert">{downloadError}</p>}
    </section>;
  }

  const effectiveMicState = (micState === "unavailable" || Boolean(conversationMicError || speech.error))
    ? "unavailable"
    : micState;
  const voiceDiagPanel = IS_VITE_DEV ? (
    <aside data-testid="voice-diag-panel" className="mock-interview-voice-diag" style={{ marginTop: 10, padding: "8px 10px", fontSize: 12, borderRadius: 8, background: "rgba(15, 23, 42, 0.05)", border: "1px solid rgba(15, 23, 42, 0.12)" }}>
      <strong>Voice Diagnostics (dev)</strong>
      <div>state={state.step} | mic={effectiveMicState} | tts={String(ttsActiveRef.current)} | sr={voiceDiag.srAvailable ? "yes" : "no"} ({voiceDiag.srStatus})</div>
      <div>onstart={voiceDiag.onstartCount} | onresult={voiceDiag.onresultCount} | onend={voiceDiag.onendCount} | error={voiceDiag.lastError || "none"}</div>
      <div>transcript={voiceDiag.lastTranscript || "-"} | decision={voiceDiag.decision}</div>
    </aside>
  ) : null;

  if (state.step === "awaiting_greeting") return <section className="mock-interview-panel" aria-label="Interview greeting">
    <div className="mock-interview-header"><div><small>INTERVIEW WARM-UP</small><h3>Welcome</h3></div></div>
    <p>{mockInterviewGreetingPrompt(state)}</p>
    <p className="mock-interview-voice-status" aria-live="polite">This greeting is a warm-up and does not count toward your question total.</p>
    <div className={`mock-interview-voice${speech.listening ? " listening" : ""}`}>
      <span className="mock-interview-voice-status" aria-live="polite"><i aria-hidden="true" />{micState === "speaking" ? "Speaking" : speech.transcribing || busy ? "Processing" : micState === "unavailable" || conversationMicError || speech.error ? "Microphone unavailable" : speech.listening ? "Listening — speak your reply" : "Ready to listen"}</span>
      <button type="button" className="btn btn-outline" disabled={busy || speech.transcribing} onClick={toggleConversationMicrophone}>{speech.transcribing ? "Processing..." : speech.listening ? "Stop microphone" : conversationMicError || speech.error || micState === "unavailable" ? "Retry microphone" : "Start microphone"}</button>
    </div>
    {(conversationMicError || speech.error) && <p className="mock-interview-error" role="alert">{conversationMicError || speech.error}</p>}
    {ttsError && <div className="mock-interview-error" role="alert"><span>{ttsError}</span> <button type="button" className="btn btn-outline" onClick={() => retrySpeechRef.current()}>Retry audio</button></div>}
    <span className="mock-interview-answer-label">Your spoken transcript</span>
    <div id="mock-interview-greeting" className="mock-interview-transcript-box" role="region" aria-label="Your greeting transcript">{conversationAnswer || "Listening for your spoken reply..."}</div>
    <div className="mock-interview-actions">
      <button type="button" className="btn btn-primary" disabled={busy || !conversationAnswer.trim()} onClick={() => { unlockSpeechSynthesis(); submitConversationAnswer(); }}>Continue</button>
      <button type="button" className="btn btn-outline" disabled={busy || speech.transcribing} onClick={() => { unlockSpeechSynthesis(); speech.cancel(); onAnswer("skip_introduction", { timeTakenSec: 0 }); }}>Skip introduction</button>
    </div>
    {voiceDiagPanel}
  </section>;

  if (state.step === "awaiting_introduction") return <section className="mock-interview-panel" aria-label="Interview introduction">
    <div className="mock-interview-header"><div><small>INTERVIEW WARM-UP</small><h3>Tell me about yourself</h3></div></div>
    <p>{state.lastAgentMessage || mockInterviewOpeningPrompt(state.candidateName, state.previousStep === "awaiting_greeting")}</p>
    <p className="mock-interview-voice-status" aria-live="polite">Your introduction is not scored and does not count toward the question total.</p>
    <div className={`mock-interview-voice${speech.listening ? " listening" : ""}`}>
      <span className="mock-interview-voice-status" aria-live="polite"><i aria-hidden="true" />{micState === "speaking" ? "Speaking" : speech.transcribing || busy ? "Processing" : micState === "unavailable" || conversationMicError || speech.error ? "Microphone unavailable" : speech.listening ? "Listening — speak your introduction" : "Ready to listen"}</span>
      <button type="button" className="btn btn-outline" disabled={busy || speech.transcribing} onClick={toggleConversationMicrophone}>{speech.transcribing ? "Processing..." : speech.listening ? "Stop microphone" : conversationMicError || speech.error || micState === "unavailable" ? "Retry microphone" : "Start microphone"}</button>
    </div>
    {(conversationMicError || speech.error) && <p className="mock-interview-error" role="alert">{conversationMicError || speech.error}</p>}
    {ttsError && <div className="mock-interview-error" role="alert"><span>{ttsError}</span> <button type="button" className="btn btn-outline" onClick={() => retrySpeechRef.current()}>Retry audio</button></div>}
    <span className="mock-interview-answer-label">Your spoken transcript</span>
    <div id="mock-interview-introduction" className="mock-interview-transcript-box" role="region" aria-label="Your introduction transcript">{conversationAnswer || "Listening for your spoken introduction..."}</div>
    <div className="mock-interview-actions">
      <button type="button" className="btn btn-primary" disabled={busy || !conversationAnswer.trim()} onClick={() => { unlockSpeechSynthesis(); submitConversationAnswer(); }}>Continue to interview</button>
      <button type="button" className="btn btn-outline" disabled={busy || speech.transcribing} onClick={() => { unlockSpeechSynthesis(); speech.cancel(); onAnswer("skip_introduction", { timeTakenSec: 0 }); }}>Skip introduction</button>
    </div>
    {voiceDiagPanel}
  </section>;

  if (state.step === "awaiting_interview_close") return <section className="mock-interview-panel" aria-label="Interview closing">
    <div className="mock-interview-header"><div><small>INTERVIEW COMPLETE</small><h3>Before your feedback</h3></div></div>
    {state.conversationTransition && <p>{state.conversationTransition}</p>}
    {!pendingClosingFeedback && <p>{state.conversationSpeech || MOCK_INTERVIEW_CLOSING_PROMPT}</p>}
    <div className={`mock-interview-voice${speech.listening ? " listening" : ""}`}>
      <span className="mock-interview-voice-status" aria-live="polite"><i aria-hidden="true" />{micState === "speaking" ? "Speaking" : speech.transcribing || busy ? "Processing" : micState === "unavailable" || conversationMicError || speech.error ? "Microphone unavailable" : speech.listening ? "Listening — speak your question" : "Ready to listen"}</span>
      <button type="button" className="btn btn-outline" disabled={busy || speech.transcribing} onClick={toggleConversationMicrophone}>{speech.transcribing ? "Processing..." : speech.listening ? "Stop microphone" : conversationMicError || speech.error || micState === "unavailable" ? "Retry microphone" : "Start microphone"}</button>
    </div>
    {(conversationMicError || speech.error) && <p className="mock-interview-error" role="alert">{conversationMicError || speech.error}</p>}
    {ttsError && <div className="mock-interview-error" role="alert"><span>{ttsError}</span> <button type="button" className="btn btn-outline" onClick={() => retrySpeechRef.current()}>Retry audio</button></div>}
    <span className="mock-interview-answer-label">Your spoken transcript</span>
    <div id="mock-interview-closing-question" className="mock-interview-transcript-box" role="region" aria-label="Your closing question transcript">{conversationAnswer || "Speak a closing question or view your feedback."}</div>
    <div className="mock-interview-actions">
      <button type="button" className="btn btn-outline" disabled={busy || !conversationAnswer.trim()} onClick={submitConversationAnswer}>Ask question</button>
      <button type="button" className="btn btn-primary" disabled={busy || !onViewFeedback} onClick={onViewFeedback}>View score and feedback</button>
    </div>
    {voiceDiagPanel}
  </section>;

  if (!isLive) return null;
  const activeAnswer = typedAnswer.trim() || spokenAnswer.trim();
  const canSubmit = Boolean(activeAnswer) || recording || hasCapturedAudio || Boolean(mediaRecorderRef.current);
  const currentQuestion = state.realQuestionIndex ?? state.questionOrder ?? 1;
  const totalQuestions = state.totalQuestions ?? 10;
  const progressPercent = Math.min(100, Math.max(0, (currentQuestion / totalQuestions) * 100));
  return <section className="mock-interview-panel" aria-label="Live mock interview">
    <div className="mock-interview-header"><div><small>LIVE INTERVIEW</small><p className="mock-interview-round">{state.roundType === "hr" ? "HR interview" : state.roleName || state.subject} · {state.difficulty}</p></div>
      <div className="mock-interview-progress" aria-label={`Question ${currentQuestion} of ${totalQuestions}`}><span>{currentQuestion}/{totalQuestions}</span><div className="mock-interview-progress-track"><i style={{ width: `${progressPercent}%` }} /></div></div>
    </div>
    {state.conversationTransition && <p className="mock-interview-conversation-transition">{state.conversationTransition}</p>}
    {state.conversationSpeech
      && state.conversationSpeech !== state.question
      && state.conversationSpeech !== state.conversationTransition
      && !(state.conversationTransition && state.conversationSpeech.startsWith(state.conversationTransition))
      && <p className="mock-interview-conversation-transition">{state.conversationSpeech}</p>}
    <div className="mock-interview-question"><span className="mock-interview-question-number" aria-hidden="true">{currentQuestion}.</span><span>{state.question}</span></div>
    <div className={`mock-interview-voice${speech.listening || recording ? " listening" : ""}`}>
      <span className="mock-interview-voice-status" aria-live="polite"><i aria-hidden="true" /><strong>{transcribing || busy ? "Processing" : micState === "speaking" ? "Speaking" : micState === "unavailable" || Boolean(speech.error) ? "Microphone unavailable" : micState === "listening" || recording || speech.listening ? "Listening" : "Idle"}</strong>{voiceStatus ? ` - ${voiceStatus}` : ""}</span>
      <div>
        {micState === "speaking" && <button type="button" className="btn btn-outline" onClick={() => { interruptSpeechRef.current(); }}>Start answering now</button>}
        <button type="button" className="btn btn-outline" disabled={busy || transcribing || micState === "speaking"} onClick={() => {
          if (recording || speech.listening) {
            micPausedRef.current = true;
            speech.stop();
            if (mediaRecorderRef.current?.state === "recording") {
              mediaRecorderRef.current.pause();
              setRecording(false);
            }
            setMicState("idle");
            setVoiceStatus("Microphone paused - restart it to continue answering.");
          } else {
            const retrying = micState === "unavailable" || Boolean(speech.error);
            micPausedRef.current = false;
            if (lastVoiceAtRef.current !== null) lastVoiceAtRef.current = Date.now();
            else answeringSinceRef.current = Date.now();
            setVoiceStatus("Starting microphone...");
            void beginAudioCapture(retrying).then((recordingStarted) => {
              setVoiceStatus(microphoneStatus(recordingStarted, startLiveTranscript(recordingStarted)));
            });
          }
        }}>{recording || speech.listening ? "Pause microphone" : micState === "unavailable" || speech.error ? "Retry microphone" : "Start microphone"}</button>
      </div>
    </div>
    {speech.error && <p className="mock-interview-error" role="alert">{speech.error} Microphone unavailable — please retry microphone access.</p>}
    {ttsError && <div className="mock-interview-error" role="alert"><span>{ttsError}</span> <button type="button" className="btn btn-outline" onClick={() => retrySpeechRef.current()}>Retry audio</button></div>}
    {awayPrompt && <p className="mock-interview-away" role="alert"><strong>{AWAY_PROMPT}</strong> Start answering the question - if nothing is heard in {Math.round(AFTER_PROMPT_END_MS / 1000)} seconds, the interview ends.</p>}
    {silenceHint && <p className="mock-interview-silence-hint" aria-live="polite">{silenceHint}</p>}
    <span className="mock-interview-answer-label">Your spoken transcript</span>
    <div id="mock-interview-answer" className="mock-interview-transcript-box" role="region" aria-label="Your spoken answer transcript">{activeAnswer || "Speak your answer into the microphone..."}</div>
    <div className="mock-interview-actions"><button type="button" className="btn btn-primary" disabled={busy || transcribing || !canSubmit || micState === "speaking" || micState === "processing"} onClick={() => { void submitAnswer(activeAnswer); }}>{transcribing ? "Processing..." : busy ? "Saving..." : "Submit answer"}</button><button type="button" className="btn btn-outline" disabled={busy || transcribing} onClick={() => { if (window.confirm("Exit this interview? Unanswered questions will not be scored.")) onExit(); }}>Exit interview</button></div>
    {voiceDiagPanel}
  </section>;
}
