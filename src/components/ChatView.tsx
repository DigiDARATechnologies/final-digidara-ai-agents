import { releaseWarmMicrophone, SPEAKING_MICROPHONE_CONSTRAINTS, warmMicrophone } from "../lib/micWarm";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Agent, Chat, ChatOption, User } from "../types";
import { DEFAULT_AGENT, findAgent } from "../data/agents";
import ConnectorPill, { type DifficultyPickerProps } from "./ConnectorPill";
import AttachMenu from "./AttachMenu";
import useSpeechRecognition, { type AudioTranscriber } from "../hooks/useSpeechRecognition";
import { unlockSpeechSynthesis } from "../lib/browserSpeech";
import { renderMessageText } from "../lib/messageText";
import { GdLiveRoom } from "./GdLiveRoom";
import type { GdTurnItem } from "../lib/communicationApi";
import { playCoachSpeech, stopCoachAudio } from "../lib/coachVoice";
import { isSpeaking, speakNatural, stopSpeaking } from "../lib/voiceEngine";
import { watchSpeakingBargeIn } from "../lib/speakingBargeIn";
import { recognitionLocale } from "../lib/voicePrefs";
import { parseSpeakingTurn, speakingTurnSpeech } from "../lib/speakingTurn";
import { isHoldRequest, joinAnswer, withoutHoldPhrase } from "../lib/holdPhrase";
import { cancelVoiceConversation, setBossVoiceOpener, takeVoiceConversation, takeVoiceGreeting } from "../lib/voiceReply";
import { ENGLISH_ONLY_MESSAGE, isEnglishText } from "../lib/englishOnly";
import VoiceConversation from "./VoiceConversation";
import AgentIcon from "./AgentIcon";

interface ChatViewProps {
  chat: Chat;
  agent: Agent;
  user: User;
  typing: boolean;
  /** Optional agent-specific progress text in the shared typing indicator. */
  typingLabel?: string;
  /** Locks the normal composer for agent flows that must not accept a second
   * turn while their backend is generating or grading. */
  composerDisabled?: boolean;
  /** A live interview supplies its own voice and typed-answer controls. */
  hideComposer?: boolean;
  onBack: () => void;
  onSend: (text: string, editIndex?: number, internal?: boolean, displayText?: string) => void;
  /** `value` is the internal action; `label` is what the learner sees. */
  onChooseOption: (value: string, label?: string) => void;
  /** Replaces the user message at `index` with `newText` and discards
   * everything after it, resuming the flow from that point ... see
   * App.tsx's sendMessage(text, editIndex) for how the resume actually
   * works. Absent means editing isn't offered (e.g. no host wired it up). */
  onEditMessage?: (index: number, newText: string) => void;
  /** Checked before the editor opens. Returning false refuses the edit; the
   * host tells the user why (e.g. an Aptitude answer already submitted). */
  canEditMessage?: (index: number) => boolean;
  attachEnabled: boolean;
  /** File input `accept` string ... varies per agent (Capstone wants
   * `.docx,.zip`; Resume Builder wants resume documents). */
  attachAccept?: string;
  /** Whether this chat can read an attached photo (see AttachMenu). */
  attachPhotos?: boolean;
  pendingFiles: File[];
  onAttachFiles: (files: FileList) => void;
  onRemovePendingFile?: (index: number) => void;
  onAttachDisabled: () => void;
  onAttachUnsupported?: (message: string) => void;
  /** When set, the composer becomes a multi-line code editor with Run/Submit
   * buttons instead of the normal single-line input + send button. */
  codeMode?: boolean;
  codeSeed?: string;
  codeBusy?: boolean;
  onRunCode?: (code: string) => void;
  onSubmitCode?: (code: string) => void;
  /** When set, the composer becomes a resizable multi-line textarea instead
   * of the normal single-line input ... needed for pasting a full resume or a
   * job description, since a single-line input silently loses newlines. */
  multilineMode?: boolean;
  multilinePlaceholder?: string;
  multilineSubmitLabel?: string;
  multilineClassName?: string;
  multilineWordTarget?: number;
  /** ChatGPT/Claude-style header pill: agent status, its pending task (if
   * any), and ... for agents that have one ... a quick per-agent option
   * (Capstone's project difficulty). Absent for the general chat. */
  connectorStatus?: string;
  connectorPendingTask?: string | null;
  connectorDifficultyPicker?: DifficultyPickerProps;
  connectorQuickActions?: ChatOption[];
  onConnectorQuickAction?: (value: string) => void;
  dailyChallengeStatus?: "pending" | "completed";
  onDailyChallenge?: () => void;
  immersiveSpeaking?: boolean;
  /** Audio-first three-participant Group Discussion live room. */
  gdLive?: {
    active: boolean;
    topic: string;
    round: number;
    totalRounds: number;
    turns: GdTurnItem[];
    newTurns: GdTurnItem[];
  };
  /** Pronunciation uses microphone energy detection to stop after speech. */
  autoStopVoiceOnSilence?: boolean;
  /** For pronunciation: locks typing so the learner must use the microphone. */
  voiceOnly?: boolean;
  /** Text to start the message box with (a paragraph being rewritten). */
  composerSeed?: string;
  /** Server-side transcription for a recorded answer. When given, phones
   * record the answer and send it here instead of using the browser's live
   * speech recognition, which is unreliable on phones. */
  transcribeAudio?: AudioTranscriber;
  /** With transcribeAudio: transcribes the recording so far, so the text
   * appears in the input box while the student is still speaking. */
  previewAudio?: AudioTranscriber;
  /** With transcribeAudio: record and transcribe on the server on every
   * device, not only phones (the general chat's OpenAI voice input). */
  alwaysRecordVoice?: boolean;
  /** Extra panel rendered inside the latest agent message, above its text ...
   * used by the Aptitude Trainer Agent for question controls. */
  /** Modal shown after a certificate exam is generated and before Question 1. */
  certificateExamInstructions?: {
    topic: string;
    totalQuestions: number;
    onStart: () => void;
  };
  /** Prominent, exam-only countdown shown in the chat header. */
  certificateExamTimer?: {
    secondsLeft: number;
    currentQuestion: number;
    totalQuestions: number;
  };
  /** Extra panel rendered above the message list ... used by the Aptitude
   * Trainer Agent to show its practice controls alongside the chat. */
  contextPanel?: ReactNode;
  /** Suppress the text copy when a live panel renders that content itself. */
  hideLatestContextMessage?: boolean;
  /** Boss chat: "open aptitude" said in the voice conversation opens it. */
  onBossNavigate?: (target: string) => void;
}

/** Phone recording (Communication Coach): a pause this long after speaking
 * sends the answer by itself. */
const PHONE_AUTO_SEND_SILENCE_MS = 7_000;
/** Word pronunciation practice: stop quickly after the word is spoken (1.5s). */
// Long enough to take a breath in a sentence without the recording ending there.
const PRONUNCIATION_SILENCE_MS = 2_500;
/** A second tap this soon is a double tap, not "stop recording". */
const MIC_DOUBLE_TAP_MS = 500;
/** Speaking Practice: a pause this long after speaking sends the answer
 * (unless the learner asked for more time: "just a minute"). */
const SPEAKING_AUTO_SEND_MS = 3_000;

export default function ChatView({
  chat,
  agent,
  user,
  typing,
  typingLabel,
  onBossNavigate,
  composerDisabled = false,
  hideComposer = false,
  onBack,
  onSend,
  onChooseOption,
  onEditMessage,
  canEditMessage,
  attachEnabled,
  attachAccept = ".docx,.zip",
  attachPhotos = true,
  pendingFiles,
  onAttachFiles,
  onRemovePendingFile,
  onAttachDisabled,
  onAttachUnsupported,
  codeMode = false,
  codeSeed = "",
  codeBusy = false,
  onRunCode,
  onSubmitCode,
  multilineMode = false,
  multilinePlaceholder = "Paste text here...",
  multilineSubmitLabel = "Send",
  multilineClassName = "",
  multilineWordTarget,
  connectorStatus,
  connectorPendingTask,
  connectorDifficultyPicker,
  connectorQuickActions,
  onConnectorQuickAction,
  dailyChallengeStatus,
  onDailyChallenge,
  immersiveSpeaking,
  gdLive,
  autoStopVoiceOnSilence = false,
  voiceOnly = false,
  composerSeed,
  transcribeAudio,
  previewAudio,
  alwaysRecordVoice = false,
  certificateExamInstructions,
  certificateExamTimer,
  contextPanel,
  hideLatestContextMessage = false,
}: ChatViewProps) {
  const [input, setInput] = useState("");
  const [code, setCode] = useState(codeSeed);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [inputError, setInputError] = useState("");
  const copiedTimerRef = useRef<number | undefined>(undefined);
  const messagesRef = useRef<HTMLDivElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const inputFromVoiceRef = useRef(false);
  useEffect(() => {
    inputFromVoiceRef.current = false;
  }, [chat.id, voiceOnly]);
  // Every agent listens in English only (Indian English; the Communication
  // Coach in US English for its pronunciation practice).
  const speech = useSpeechRecognition(recognitionLocale(), transcribeAudio, previewAudio, alwaysRecordVoice);
  // Recording mode (phones): tapping the mic to stop sends the answer once
  // the server has transcribed it -- the text does not exist yet at the tap.
  const sendOnFinalRef = useRef(false);
  // Seconds before a pause sends the answer (phone recording), for the hint.
  const [autoSendIn, setAutoSendIn] = useState<number | null>(null);
  const lastMicTapRef = useRef(0);
  // Speaking Practice: the learner said "just a minute"; still listening.
  const [holding, setHolding] = useState(false);
  // Recognition is `continuous: true`, so it keeps listening in the
  // background after Send unless explicitly stopped ... and a result that was
  // already in flight can still land *after* stop() and repopulate the box
  // right after it was cleared. Bumping this on every stop/submit lets the
  // result callback recognize and drop those now-stale updates.
  const voiceSessionRef = useRef(0);
  const immersiveInterruptRef = useRef<(() => void) | null>(null);
  const immersiveRetryRef = useRef<(() => void) | null>(null);
  const silenceTimerRef = useRef<number | undefined>(undefined);

  const orbRef = useRef<HTMLButtonElement | null>(null);

  const isGeneralChat = agent.id === DEFAULT_AGENT.id;
  // The reply being read aloud (Listen button, or a voice question's answer).
  const [listeningIndex, setListeningIndex] = useState<number | null>(null);

  // The SkillDARA Assistant's microphone opens a spoken conversation; one
  // started on the new-chat screen carries on here, waiting for its reply.
  const [voiceConversation, setVoiceConversation] = useState<"off" | "listen" | "await">(
    () => (!isGeneralChat ? "off" : takeVoiceConversation() ? "await" : takeVoiceGreeting() ? "listen" : "off"));
  // "Hey Boss" in the Boss chat opens this conversation (with what was said
  // after the wake words as its first question), not the small Boss panel.
  const [voiceFirstQuestion, setVoiceFirstQuestion] = useState("");
  useEffect(() => {
    if (!isGeneralChat) return;
    return setBossVoiceOpener((question) => {
      stopSpeaking();
      setVoiceFirstQuestion(question);
      setVoiceConversation((current) => (current === "off" ? "listen" : current));
    });
  }, [isGeneralChat]);

  useEffect(() => { if (composerSeed) setInput(composerSeed); }, [composerSeed]);

  // Ctrl+V of a screenshot or a copied file does what the paperclip does, wherever
  // the cursor is. Text is left to paste as usual.
  const attachRef = useRef({ attachEnabled, onAttachFiles, onAttachDisabled, hideComposer });
  attachRef.current = { attachEnabled, onAttachFiles, onAttachDisabled, hideComposer };
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = event.clipboardData?.files;
      const { attachEnabled: enabled, onAttachFiles: attach, onAttachDisabled: refuse, hideComposer: hidden } = attachRef.current;
      if (!files?.length || hidden) return;
      event.preventDefault();
      if (enabled) attach(files);
      else refuse();
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  // Word practice is one short word at a time. Opening the microphone for each
  // attempt lost the word's beginning while the device started up, so it was
  // heard wrongly until the learner repeated it: it stays open during the practice.
  useEffect(() => {
    if (!voiceOnly) return;
    warmMicrophone();
    return releaseWarmMicrophone;
  }, [voiceOnly]);

  function handleMicClick() {
    const now = Date.now();
    if (voiceOnly && now - lastMicTapRef.current < MIC_DOUBLE_TAP_MS) return;
    lastMicTapRef.current = now;
    if (immersiveSpeaking && agentSpeaking && immersiveInterruptRef.current) {
      immersiveInterruptRef.current();
      return;
    }
    if (immersiveSpeaking && !speech.listening && !speech.transcribing && immersiveRetryRef.current) {
      immersiveRetryRef.current();
      return;
    }
    stopCoachAudio();
    setAgentSpeaking(false);
    if (speech.transcribing) return;
    if (speech.listening) {
      // Pronunciation practice: tapping the mic only stops recording. The
      // learner checks the captured text and presses Send themselves.
      if (voiceOnly) {
        sendOnFinalRef.current = false;
        speech.stop();
        if (orbRef.current) orbRef.current.style.setProperty("--voice-level", "0");
        return;
      }
      if (speech.recordingMode) {
        sendOnFinalRef.current = true;
        speech.stop();
        if (orbRef.current) orbRef.current.style.setProperty("--voice-level", "0");
        return;
      }
      voiceSessionRef.current += 1;
      speech.stop();
      if (orbRef.current) orbRef.current.style.setProperty("--voice-level", "0");
      if (input.trim()) {
        inputFromVoiceRef.current = false;
        onSend(input.trim());
        setInput("");
      }
      return;
    }
    setInput("");
    inputFromVoiceRef.current = false;
    if (inputError) setInputError("");
    // On a phone the answer is sent by itself once the student stops talking
    // (or taps the mic again) -- no Send tap needed. Not in pronunciation
    // practice, which asks the learner to check the text and press Send.
    sendOnFinalRef.current = speech.recordingMode && !voiceOnly;
    setAutoSendIn(null);
    const session = ++voiceSessionRef.current;
    const effectiveSilenceMs = voiceOnly ? PRONUNCIATION_SILENCE_MS : (speech.recordingMode ? PHONE_AUTO_SEND_SILENCE_MS : undefined);
    speech.start((text, final) => {
      if (voiceSessionRef.current !== session) return;
      if (text.trim()) {
        inputFromVoiceRef.current = true;
      }
      setInput(text);
      if (final && sendOnFinalRef.current) {
        sendOnFinalRef.current = false;
        if (text.trim()) {
          voiceSessionRef.current += 1;
          inputFromVoiceRef.current = false;
          onSend(text.trim());
          setInput("");
        }
      }
    }, {
      autoStopOnSilence: autoStopVoiceOnSilence || speech.recordingMode,
      silenceMs: effectiveSilenceMs,
      // A short word needs the whole recording, not the latest live preview.
      finalFromPreview: !voiceOnly,
      requireSpeech: voiceOnly,
      onSilenceCountdown: setAutoSendIn,
      onAudioLevel: (lvl) => {
        if (orbRef.current) orbRef.current.style.setProperty("--voice-level", lvl.toFixed(2));
      },
    });
  }

  useEffect(() => {
    const box = messagesRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [chat.messages.length, typing]);

  useEffect(() => {
    setCode(codeSeed);
  }, [codeSeed]);

  useEffect(() => () => window.clearTimeout(copiedTimerRef.current), []);

  // Read one reply aloud in the learner's chosen voice; tap again to stop.
  function handleListen(index: number, text: string) {
    if (listeningIndex === index) {
      stopSpeaking();
      setListeningIndex(null);
      return;
    }
    setListeningIndex(index);
    void speakNatural(text, { onEnd: () => setListeningIndex((current) => (current === index ? null : current)) }, true);
  }

  async function handleCopy(index: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return; // Clipboard access denied/unavailable ... silently skip rather than show a false "Copied".
    }
    setCopiedIndex(index);
    window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopiedIndex(null), 1500);
  }

  function startEdit(index: number, text: string) {
    if (canEditMessage && !canEditMessage(index)) return;
    setEditingIndex(index);
    setEditDraft(text);
  }

  function cancelEdit() {
    setEditingIndex(null);
    setEditDraft("");
  }

  function saveEdit(index: number) {
    const text = editDraft.trim();
    setEditingIndex(null);
    setEditDraft("");
    if (!text || !onEditMessage) return;
    onEditMessage(index, text);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (voiceOnly && !inputFromVoiceRef.current) {
      setInputError("Please click the microphone to speak your answer. Typing is disabled for pronunciation practice. 🎙️");
      return;
    }
    if (!text && pendingFiles.length === 0) {
      setInputError(multilineMode ? "Please write your paragraph before submitting. ✍️" : "Please enter a message before sending.");
      return;
    }
    if (!isEnglishText(text)) {
      setInputError(ENGLISH_ONLY_MESSAGE);
      return;
    }
    setInputError("");
    inputFromVoiceRef.current = false;
    voiceSessionRef.current += 1;
    if (speech.listening) speech.stop();
    cancelVoiceConversation();
    onSend(input);
    setInput("");
  }

  // The default composer is a <textarea rows={1}> that grows with content
  // (up to a CSS-capped max-height, then scrolls) instead of a single-line
  // <input> ... a plain <input> can never hold a real newline at all, which is
  // why Shift+Enter had nothing to do and pasted multi-line text silently
  // lost its line breaks. Re-measured on every keystroke/paste/Send.
  useEffect(() => {
    const el = composerTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  const activeSpeakingPrompt = [...chat.messages].reverse().find((message) => message.role === "agent")?.text || "Speak when you are ready.";
  // A coach turn in parts (what you said, a better way, the next question).
  const speakingTurn = parseSpeakingTurn(activeSpeakingPrompt);
  const spokenPrompt = speakingTurn ? speakingTurnSpeech(speakingTurn) : activeSpeakingPrompt;
  const learnerFirstName = user?.name ? user.name.trim().split(/\s+/)[0] : "";

  useEffect(() => {
    window.clearTimeout(silenceTimerRef.current);
    window.speechSynthesis?.cancel();
    setAgentSpeaking(false);
    if (!immersiveSpeaking || typing || !speech.supported) {
      if (speech.listening) speech.stop();
      return;
    }

    let latestTranscript = "";
    // Said before "just a minute": kept, and the rest of the answer joins it.
    let heldAnswer = "";
    let observedTranscript = "";
    let lastSpeechAt = 0;
    let submitted = false;
    let promptFinishedAt = 0;
    let silenceNudgeCount = 0;
    let isNudging = false;
    let coachAudioActive = false;
    // Phone recording: the level meter heard the student. Their words only
    // reach the box as a preview a few seconds later, so "have they spoken
    // yet?" must not wait for text.
    let heardVoice = false;
    let silenceCheck: number | undefined;
    const session = ++voiceSessionRef.current;

    const submitSpokenTurn = () => {
      if (submitted || voiceSessionRef.current !== session || !latestTranscript) return;
      submitted = true;
      voiceSessionRef.current += 1;
      window.clearInterval(silenceCheck);
      setHolding(false);
      speech.stop();
      onSend(latestTranscript);
      setInput("");
    };

    const startListening = () => {
      if (submitted || voiceSessionRef.current !== session) return;
      setAgentSpeaking(false);
      setInput(heldAnswer);
      heardVoice = Boolean(heldAnswer);
      speech.start(
        (text, final) => {
          if (voiceSessionRef.current !== session || submitted) return;
          if (isSpeaking() || (typeof window !== "undefined" && window.speechSynthesis?.speaking)) {
            stopCoachAudio();
            setAgentSpeaking(false);
          }
          const next = text.trim();
          if (final && next && speech.recordingMode && isHoldRequest(next)) {
            // "Just a minute": not an answer yet. Keep what came before it and
            // carry on listening; the next pause sends the whole answer.
            heldAnswer = joinAnswer(heldAnswer, withoutHoldPhrase(next));
            latestTranscript = "";
            setInput(heldAnswer);
            setHolding(true);
            promptFinishedAt = Date.now();
            heardVoice = true;
            window.setTimeout(startListening, 150);
            return;
          }
          latestTranscript = joinAnswer(heldAnswer, next);
          setInput(joinAnswer(heldAnswer, text));
          if (next && next !== observedTranscript) {
            observedTranscript = next;
            lastSpeechAt = Date.now();
            setHolding(false);
          }
          // Recording mode delivers the whole answer once, after the pause that
          // ended the recording: send it straight away. If it came back empty,
          // rebase the silence timer so "Are you here?" does not fire immediately.
          if (final && speech.recordingMode) {
            if (next) {
              submitSpokenTurn();
            } else {
              promptFinishedAt = Date.now();
            }
          }
        },
        {
          autoStopOnSilence: true,
          silenceMs: SPEAKING_AUTO_SEND_MS,
          requireSpeech: true,
          noiseGate: true,
          microphoneConstraints: SPEAKING_MICROPHONE_CONSTRAINTS,
          vadOptions: { minLevel: 0.02, aboveNoise: 2.8, voiceBand: 0.48, holdFrames: 4 },
          // The live transcript taken as they went quiet is the answer: no wait.
          finalFromPreview: true,
          onSilenceCountdown: setAutoSendIn,
          onVoiceDetected: () => { heardVoice = true; },
          onAudioLevel: (lvl) => {
            if (orbRef.current) orbRef.current.style.setProperty("--voice-level", lvl.toFixed(2));
          },
        },
      );
    };

    const beginListening = () => {
      if (submitted || voiceSessionRef.current !== session) return;
      promptFinishedAt = Date.now();
      silenceNudgeCount = 0;
      isNudging = false;
      startListening();

      silenceCheck = window.setInterval(() => {
        if (submitted || voiceSessionRef.current !== session || isNudging) return;

        // 1. Spoken answer detected: auto-submit after a 3s pause (desktop / live Web Speech)
        if (!speech.recordingMode && latestTranscript && lastSpeechAt && Date.now() - lastSpeechAt >= SPEAKING_AUTO_SEND_MS) {
          if (isHoldRequest(latestTranscript)) {
            heldAnswer = withoutHoldPhrase(latestTranscript);
            latestTranscript = "";
            lastSpeechAt = 0;
            setHolding(true);
            return;
          }
          submitSpokenTurn();
          return;
        }

        // 2. Silence watchdog: user has not spoken yet
        if (!latestTranscript && !heardVoice && promptFinishedAt > 0) {
          const silenceElapsed = Date.now() - promptFinishedAt;

          // First silence nudge (after 9 seconds of complete silence)
          if (silenceNudgeCount === 0 && silenceElapsed >= 9000) {
            silenceNudgeCount = 1;
            isNudging = true;
            // A phone's recording of the silence is thrown away, not sent to
            // be transcribed (it would only come back empty, as an error).
            if (speech.recordingMode) speech.cancel(); else speech.stop();
            const nudge = learnerFirstName
              ? `${learnerFirstName}, are you here? Take your time, whenever you are ready.`
              : "Are you here? Take your time, whenever you are ready.";
            coachAudioActive = true;
            playCoachSpeech(nudge, {
              rate: 0.95,
              voiceName: "nova",
              onStart: () => {
                if (!submitted && coachAudioActive && voiceSessionRef.current === session) setAgentSpeaking(true);
              },
              onEnd: () => {
                if (!coachAudioActive || submitted || voiceSessionRef.current !== session) return;
                coachAudioActive = false;
                isNudging = false;
                promptFinishedAt = Date.now();
                window.setTimeout(startListening, 300);
              },
              onError: () => {
                if (!coachAudioActive || submitted || voiceSessionRef.current !== session) return;
                coachAudioActive = false;
                isNudging = false;
                promptFinishedAt = Date.now();
                window.setTimeout(startListening, 300);
              },
            });
            return;
          }

          // Second silence nudge (after another 11 seconds of silence)
          if (silenceNudgeCount === 1 && silenceElapsed >= 11000) {
            silenceNudgeCount = 2;
            isNudging = true;
            // A phone's recording of the silence is thrown away, not sent to
            // be transcribed (it would only come back empty, as an error).
            if (speech.recordingMode) speech.cancel(); else speech.stop();
            const nudge = learnerFirstName
              ? `${learnerFirstName}, would you like me to repeat the question or simplify it for you?`
              : "Would you like me to repeat the question or simplify it for you?";
            coachAudioActive = true;
            playCoachSpeech(nudge, {
              rate: 0.95,
              voiceName: "nova",
              onStart: () => {
                if (!submitted && coachAudioActive && voiceSessionRef.current === session) setAgentSpeaking(true);
              },
              onEnd: () => {
                if (!coachAudioActive || submitted || voiceSessionRef.current !== session) return;
                coachAudioActive = false;
                isNudging = false;
                promptFinishedAt = Date.now();
                window.setTimeout(startListening, 300);
              },
              onError: () => {
                if (!coachAudioActive || submitted || voiceSessionRef.current !== session) return;
                coachAudioActive = false;
                isNudging = false;
                promptFinishedAt = Date.now();
                window.setTimeout(startListening, 300);
              },
            });
            return;
          }
        }
      }, 250);
    };

    immersiveRetryRef.current = () => {
      if (submitted || voiceSessionRef.current !== session) return;
      promptFinishedAt = Date.now();
      startListening();
    };

    immersiveInterruptRef.current = () => {
      if (submitted || voiceSessionRef.current !== session || !coachAudioActive) return;
      coachAudioActive = false;
      const wasNudging = isNudging;
      isNudging = false;
      stopCoachAudio();
      setAgentSpeaking(false);
      if (wasNudging) {
        promptFinishedAt = Date.now();
        startListening();
      } else {
        beginListening();
      }
    };

    const handleCoachDone = () => {
      if (!coachAudioActive || submitted || voiceSessionRef.current !== session) return;
      coachAudioActive = false;
      beginListening();
    };

    coachAudioActive = true;
    playCoachSpeech(spokenPrompt, {
      rate: 0.92,
      voiceName: "nova",
      onStart: () => {
        if (!submitted && coachAudioActive && voiceSessionRef.current === session) setAgentSpeaking(true);
      },
      onEnd: handleCoachDone,
      onError: handleCoachDone,
    });

    return () => {
      submitted = true;
      coachAudioActive = false;
      if (immersiveInterruptRef.current) immersiveInterruptRef.current = null;
      if (immersiveRetryRef.current) immersiveRetryRef.current = null;
      window.clearInterval(silenceCheck);
      stopCoachAudio();
      setAgentSpeaking(false);
      if (voiceSessionRef.current === session) voiceSessionRef.current += 1;
      speech.stop();
    };
    // A new coach prompt is spoken, then hands control back to recognition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [immersiveSpeaking, typing, activeSpeakingPrompt, learnerFirstName]);

  // Voice barge-in during immersive Speaking Practice: when the learner starts
  // speaking while the coach is talking, stop playback and listen at once.
  useEffect(() => {
    if (!immersiveSpeaking || !agentSpeaking || typing || !speech.supported) return;
    return watchSpeakingBargeIn(() => {
      immersiveInterruptRef.current?.();
    });
  }, [immersiveSpeaking, agentSpeaking, typing, speech.supported]);

  return (
    <section className={`view view-chat active${immersiveSpeaking ? " immersive-speaking" : ""}`} id="view-chat">
      <div className="chat-header">
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span className="avatar chat-agent-avatar" style={{ background: agent.color || "var(--accent-grad)" }}>
          <AgentIcon name={agent.icon} />
        </span>
        <div className="chat-agent-meta">
          <div className="chat-agent-name">{agent.name}</div>
          <div className="chat-agent-status">
            <span className="status-dot small" />
            Online
          </div>
        </div>
        {connectorStatus && (
          <ConnectorPill
            agentIcon={agent.icon}
            agentColor={agent.color}
            agentName={agent.name}
            status={connectorStatus}
            pendingTask={connectorPendingTask}
            difficultyPicker={connectorDifficultyPicker}
            quickActions={connectorQuickActions}
            onQuickAction={onConnectorQuickAction}
          />
        )}
        {dailyChallengeStatus && (
          <button type="button" className={`daily-challenge-pill ${dailyChallengeStatus}`} onClick={onDailyChallenge}>
            <span>📅</span><span>Daily Challenge</span>
            <i>{dailyChallengeStatus === "completed" ? "Completed" : "Pending"}</i>
          </button>
        )}
        {certificateExamTimer && (
          <div className="certificate-timer" aria-label="Exam timing">
            <span>Time Remaining</span>
            <strong>{String(Math.floor(certificateExamTimer.secondsLeft / 60)).padStart(2, "0")}:{String(certificateExamTimer.secondsLeft % 60).padStart(2, "0")}</strong>
            <small>Question {certificateExamTimer.currentQuestion} of {certificateExamTimer.totalQuestions}</small>
          </div>
        )}
      </div>

      <div className="chat-messages" ref={messagesRef}>
        {immersiveSpeaking && <div className="speaking-stage"><div className="speaking-stage-copy"><span>Speaking Practice</span>{speakingTurn ? <div className="speaking-turn">
          {speakingTurn.said && <div className="speaking-turn-card said"><b>You said</b><p>{speakingTurn.said}</p></div>}
          {speakingTurn.better && <div className="speaking-turn-card better"><b>Better way to say it</b><p>{speakingTurn.better}</p></div>}
          {speakingTurn.corrected && <div className="speaking-turn-card corrected"><p>{speakingTurn.corrected}</p></div>}
          {speakingTurn.comment && <p className="speaking-turn-comment">{speakingTurn.comment}</p>}
          {speakingTurn.next && <div className="speaking-turn-card next"><b>Next question</b><h2>{speakingTurn.next}</h2></div>}
        </div> : <h2>{activeSpeakingPrompt}</h2>}<p>{typing ? "Coach is preparing the next question..." : agentSpeaking ? "Coach is speaking..." : speech.transcribing ? "Turning your answer into text..." : holding ? "Take your time - I'm still listening. Carry on when you're ready." : speech.listening && autoSendIn !== null ? `Sending your answer in ${autoSendIn}s - keep talking to continue.` : speech.listening ? "Listening... stop talking for 3 seconds, or tap the orb, to send. Say 'just a minute' if you need more time." : speech.error ? speech.error : speech.recordingMode ? "Tap the orb and speak your answer." : "Starting conversation..."}</p></div><button ref={orbRef} type="button" aria-label={speech.listening ? "Tap to send answer" : agentSpeaking ? "Interrupt coach" : "Start speaking"} title={speech.listening ? "Tap to send answer immediately" : agentSpeaking ? "Tap to interrupt coach" : "Tap to speak"} className={`speaking-orb${speech.listening ? " listening" : ""}`} onClick={handleMicClick} /><button type="button" className="speaking-end" onClick={() => onChooseOption("end_session")}>End Session</button></div>}
        {gdLive?.active && (
          <GdLiveRoom
            topic={gdLive.topic}
            round={gdLive.round}
            totalRounds={gdLive.totalRounds}
            turns={gdLive.turns}
            newTurns={gdLive.newTurns}
            userName={user.name}
            typing={typing}
            listening={speech.listening}
            transcribing={speech.transcribing}
            micError={speech.error}
            liveTranscript={input}
            onToggleMic={handleMicClick}
            onEndSession={() => onChooseOption("end_session")}
          />
        )}
        {!immersiveSpeaking && !gdLive?.active && chat.messages.map((m, i) => {
          const msgAgent = findAgent(chat.agentId) || DEFAULT_AGENT;
          const rawOptions = agent.kind === "communication"
            ? m.options?.filter((option) => !["daily_challenge", "dashboard", "history"].includes(option.value))
            : m.options;
          const visibleOptions = rawOptions?.filter(
            (opt) => opt && typeof opt.label === "string" && opt.label.trim().length > 0 && opt.label.trim() !== "."
          );
          const optionsActive = m.role === "agent" && !!visibleOptions?.length && i === chat.messages.length - 1 && !typing;
          const isEditing = editingIndex === i;
          const hasContextPanel = m.role === "agent" && i === chat.messages.length - 1 && !!contextPanel;
          const hideContextMessage = hideLatestContextMessage && hasContextPanel;
          return (
            <div className={`msg ${m.role === "user" ? "user" : "agent"}${agent.kind === "mock-interview" ? " mock-interview-msg" : ""}`} key={i}>
              <span
                className="avatar"
                style={{ background: m.role === "user" ? "var(--accent-grad)" : msgAgent.color || "var(--accent-grad)" }}
              >
                {m.role === "user" ? user.initial : <AgentIcon name={msgAgent.icon} />}
              </span>
              <div className={`msg-content${hasContextPanel ? agent.kind === "mock-interview" ? " mock-interview-question-section" : " aptitude-question-section" : ""}`}>
                {isEditing ? (
                  <div className="bubble-edit">
                    <textarea
                      className="bubble-edit-textarea"
                      value={editDraft}
                      autoFocus
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          saveEdit(i);
                        } else if (e.key === "Escape") {
                          cancelEdit();
                        }
                      }}
                    />
                    <div className="bubble-edit-actions">
                      <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>
                      <button type="button" className="btn btn-primary" disabled={!editDraft.trim()} onClick={() => saveEdit(i)}>
                        Save &amp; submit
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {hasContextPanel && contextPanel}
                    {!hideContextMessage && <div className="bubble">{renderMessageText(m.text)}</div>}
                    {/* When the rich context panel (e.g. Aptitude's mode/category/
                        level/language picker) is already showing this message's
                        choices as its own buttons, skip the plain chat-options
                        row too -- otherwise the same choice is offered twice. */}
                    {!hasContextPanel && !!visibleOptions?.length && (
                      <div className="chat-options">
                        {visibleOptions.map((option) => option.href ? (
                          <a key={`${option.value}:${option.label}`} className="chat-option-link" href={option.href} download={option.download ?? ""}>
                            <strong>{option.label}</strong>
                            {option.description && <span>{option.description}</span>}
                          </a>
                        ) : (
                          <button key={`${option.value}:${option.label}`} type="button" className={option.tone === "danger" ? "chat-option-danger" : undefined} disabled={!optionsActive} onClick={() => { if (agent.kind === "mock-interview") unlockSpeechSynthesis(); onChooseOption(option.value, option.label); }}>
                            <strong>{option.suggested && <span className="chat-option-star" aria-label="Suggested">★ </span>}{option.label}</strong>
                            {option.description && <span>{option.description}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {!hideContextMessage && <div className="msg-footer">
                      <div className="msg-time">{m.time}</div>
                      <div className="msg-actions">
                        <button type="button" className="msg-action-btn" title="Copy" onClick={() => handleCopy(i, m.text)}>
                          {copiedIndex === i ? "Copied" : "Copy"}
                        </button>
                        {m.role !== "user" && m.text.trim() && (
                          <button type="button" className="msg-action-btn" title={listeningIndex === i ? "Stop" : "Listen"}
                            aria-pressed={listeningIndex === i} onClick={() => handleListen(i, m.text)}>
                            {listeningIndex === i ? "Stop" : "Listen"}
                          </button>
                        )}
                        {m.role === "user" && onEditMessage && (
                          <button type="button" className="msg-action-btn" title="Edit" disabled={typing} onClick={() => startEdit(i, m.text)}>
                            Edit
                          </button>
                        )}
                      </div>
                    </div>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="chat-typing" hidden={!typing}>
        <span className="avatar chat-agent-avatar small" style={{ background: agent.color || "var(--accent-grad)" }}>
          <AgentIcon name={agent.icon} />
        </span>
        <div className="typing-bubble">
          <span />
          <span />
          <span />
        </div>
        {typingLabel && <span className="typing-label">{typingLabel}</span>}
      </div>

      {certificateExamInstructions && (
        <div className="certificate-instructions-backdrop" role="dialog" aria-modal="true" aria-labelledby="certificate-instructions-title">
          <section className="certificate-instructions-modal">
            <div className="certificate-instructions-icon">...</div>
            <p className="certificate-instructions-eyebrow">Certification exam ready</p>
            <h2 id="certificate-instructions-title">{certificateExamInstructions.topic} Certification</h2>
            <p className="certificate-instructions-lead">Read these instructions before beginning your {certificateExamInstructions.totalQuestions}-question exam.</p>
            <ul>
              <li><strong>3 minutes per question.</strong> When time ends, the question is marked incorrect and the exam continues.</li>
              <li><strong>Stay on this tab.</strong> You receive warnings; a third tab switch closes the exam as failed.</li>
              <li><strong>Answer every question.</strong> You need a score of 70% or more to pass.</li>
              <li><strong>Certificate on passing.</strong> Your official PDF certificate is issued automatically after a passing result.</li>
            </ul>
            <button type="button" className="certificate-start-button" onClick={certificateExamInstructions.onStart}>
              Start Exam
            </button>
          </section>
        </div>
      )}

      {pendingFiles.length > 0 && (
        <div className="attach-chips">
          {pendingFiles.map((f, i) => (
            <span className="attach-chip" key={`${f.name}-${i}`}>
              📎 {f.name}
              {onRemovePendingFile && (
                <button
                  type="button"
                  className="attach-chip-remove"
                  onClick={() => onRemovePendingFile(i)}
                  title="Remove attachment"
                  aria-label={`Remove ${f.name}`}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {hideComposer ? null : codeMode ? (
        <div className="code-composer">
          <textarea
            className="code-editor"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Write your solution here..."
          />
          <div className="code-composer-actions">
            <button type="button" className="btn btn-outline" disabled={codeBusy} onClick={() => onRunCode?.(code)}>
              {codeBusy ? "Running..." : "... Run public tests"}
            </button>
            <button type="button" className="btn btn-primary" disabled={codeBusy} onClick={() => onSubmitCode?.(code)}>
              {codeBusy ? "Submitting..." : "... Submit solution"}
            </button>
          </div>
        </div>
      ) : multilineMode ? (
        <form className={`paste-composer ${multilineClassName}`.trim()} onSubmit={handleSubmit}>
          <textarea
            className="paste-textarea"
            placeholder={multilinePlaceholder}
            value={input}
            disabled={composerDisabled}
            onChange={(e) => { setInput(e.target.value); if (inputError) setInputError(""); }}
            onKeyDown={(e) => {
              // Enter sends, matching every other composer in this app;
              // Shift+Enter is left alone so the textarea's own default
              // behavior inserts a real newline instead.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!composerDisabled) e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {multilineWordTarget && (
            <div className="writing-word-count">Words: {input.trim() ? input.trim().split(/\s+/).length : 0} / {multilineWordTarget}</div>
          )}
          {inputError && <p className="composer-input-error" role="alert">{inputError}</p>}
          <div className="paste-composer-actions">
            {attachEnabled && (
              <AttachMenu
                enabled={attachEnabled}
                documentAccept={attachAccept}
                photoAllowed={attachPhotos}
                onFiles={onAttachFiles}
                onDisabled={onAttachDisabled}
                onUnsupported={onAttachUnsupported}
                variant="text"
              />
            )}
            <button type="submit" className="btn btn-primary" disabled={composerDisabled || (!input.trim() && pendingFiles.length === 0)}>{multilineSubmitLabel}</button>
          </div>
        </form>
      ) : (
        <form className="composer" onSubmit={handleSubmit}>
          <AttachMenu
            enabled={attachEnabled}
            documentAccept={attachAccept}
            photoAllowed={attachPhotos}
            onFiles={onAttachFiles}
            onDisabled={onAttachDisabled}
            onUnsupported={onAttachUnsupported}
            multiple
          />
          <textarea
            ref={composerTextareaRef}
            rows={1}
            placeholder={
              voiceOnly
                ? (speech.listening
                    ? "Listening... speak clearly"
                    : speech.transcribing
                    ? "Turning your speech into text..."
                    : "🎙️ Click microphone to speak (typing disabled)")
                : "Message SkillDARA..."
            }
            value={input}
            readOnly={voiceOnly}
            disabled={composerDisabled}
            className={voiceOnly ? "composer-textarea-voice-only" : undefined}
            onClick={() => {
              if (voiceOnly && !input.trim()) {
                setInputError("Please click the microphone button below to speak. Typing is disabled for pronunciation.");
              }
            }}
            onChange={(e) => {
              if (voiceOnly) return;
              setInput(e.target.value);
              if (inputError) setInputError("");
            }}
            onKeyDown={(e) => {
              if (voiceOnly) {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (!composerDisabled && inputFromVoiceRef.current && input.trim()) {
                    e.currentTarget.form?.requestSubmit();
                  } else {
                    setInputError("Please click the microphone button below to speak. Typing is disabled for pronunciation.");
                  }
                } else if (e.key !== "Tab" && e.key !== "Escape") {
                  setInputError("Please click the microphone button below to speak. Typing is disabled for pronunciation.");
                }
                return;
              }
              // Enter sends; Shift+Enter is left alone so the textarea's own
              // default behavior inserts a real newline instead.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!composerDisabled) e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {speech.supported && (
            <button
              type="button"
              className={`icon-btn${speech.listening ? " mic-recording" : voiceOnly ? " mic-required" : ""}`}
              title={
                isGeneralChat
                  ? "Talk with Boss"
                  : speech.transcribing
                  ? "Turning your recording into text..."
                  : speech.listening
                  ? "Stop recording"
                  : voiceOnly
                  ? "Click to speak your pronunciation"
                  : "Voice input"
              }
              disabled={speech.transcribing}
              onClick={isGeneralChat ? () => { stopSpeaking(); setVoiceConversation("listen"); } : handleMicClick}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3z" stroke="currentColor" strokeWidth="1.8" />
                <path d="M19 11a7 7 0 01-14 0M12 18v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <button
            type="submit"
            disabled={composerDisabled || (!input.trim() && pendingFiles.length === 0) || (voiceOnly && !inputFromVoiceRef.current)}
            className="icon-btn send-btn"
            aria-label="Send"
            title={voiceOnly && !inputFromVoiceRef.current ? "Speak using the microphone first" : "Send"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </form>
      )}
      {!codeMode && !multilineMode && inputError && (
        <div className="mic-error" role="alert">{inputError}</div>
      )}
      {!codeMode && !multilineMode && autoStopVoiceOnSilence && !speech.recordingMode && speech.listening && (
        <div className="voice-capture-status" role="status">Listening… I’ll stop automatically after you finish speaking.</div>
      )}
      {!codeMode && !multilineMode && speech.recordingMode && speech.listening && (
        <div className="voice-capture-status" role="status">{autoSendIn !== null
          ? voiceOnly ? `Stopping the recording in ${autoSendIn}s – keep talking to continue.` : `Sending your answer in ${autoSendIn}s – keep talking to continue.`
          : (voiceOnly ? "Listening… say the word and it will capture automatically." : "Recording… stop talking for 7 seconds (or tap the microphone) and your answer is sent.")}</div>
      )}
      {!codeMode && !multilineMode && speech.transcribing && (
        <div className="voice-capture-status" role="status">Turning your recording into text…</div>
      )}
      {!codeMode && !multilineMode && speech.error && <div className="mic-error">{speech.error}</div>}
      {isGeneralChat && voiceConversation !== "off" && (
        <VoiceConversation messages={chat.messages} typing={typing} awaitingReply={voiceConversation === "await"} learnerName={user.name}
          firstQuestion={voiceFirstQuestion} onSend={(text) => onSend(text)}
          onNavigate={onBossNavigate && ((target) => { setVoiceConversation("off"); setVoiceFirstQuestion(""); onBossNavigate(target); })}
          onClose={() => { setVoiceConversation("off"); setVoiceFirstQuestion(""); }} />
      )}
    </section>
  );
}


