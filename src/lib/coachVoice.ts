import { pickIndianVoice } from "./indianVoice";
import { speakNatural, stopSpeaking } from "./voiceEngine";
import { loadVoicePrefs } from "./voicePrefs";

/**
 * Hybrid Voice Engine: natural voice (lib/voiceEngine.ts) with browser fallback.
 *
 * Architecture:
 * playCoachSpeech goes through the orchestrator's /voice/speak (see voiceEngine.ts);
 * the browser-voice helpers below remain for callers that build utterances.
 */

let activeAudioElement: HTMLAudioElement | null = null;
let coachSpeechSession = 0;

/** The device's Indian voice, used only when the platform voice is unreachable. */
export function selectBestCoachVoice(): SpeechSynthesisVoice | null {
  return pickIndianVoice("en");
}

export function formatCoachSpeechText(rawText: string): string {
  if (!rawText) return "";
  let text = rawText.trim();

  // Natural comma micro-pause after greeting
  text = text.replace(
    /^(Good\s+(?:morning|afternoon|evening)|Hello|Hi|Hey)\s+([A-Z][a-zA-Z]+)(?=[,\s.!?]|$)/i,
    "$1, $2."
  );

  text = text.replace(/([.!?])\s*([A-Z])/g, "$1 $2");

  if (/^(what|how|why|when|where|who|which|can|could|would|are|is|do|did|have|has)\b/i.test(text) && !/[.!?]$/.test(text)) {
    text = `${text}?`;
  } else if (!/[.!?]$/.test(text)) {
    text = `${text}.`;
  }

  text = text.replace(/\.{2,}/g, ", ");
  text = text.replace(/[—–]/g, ", ");
  return text;
}

export interface CoachSpeechOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  voiceName?: "nova" | "shimmer" | "alloy" | "onyx" | "echo" | "fable";
  speakerGender?: "male" | "female";
  authToken?: string;
  preferNeural?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

/** Stop any currently playing coach audio (both neural HTML5 audio and browser speech). */
export function stopCoachAudio(): void {
  coachSpeechSession += 1;
  stopSpeaking();
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {}
    activeAudioElement = null;
  }
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

function pickGenderedVoice(gender?: "male" | "female"): SpeechSynthesisVoice | null {
  if (!gender || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return selectBestCoachVoice();
  }
  const voices = window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  if (!voices.length) return selectBestCoachVoice();
  const maleHints = /\b(male|man|ravi|prabhat|hemant|daniel|alex|david|mark|george|oliver|ryan|guy|aaron)\b/i;
  const femaleHints = /\b(female|woman|heera|neerja|priya|veena|samantha|victoria|karen|zira|hazel|susan|aria|jenny|ava|alice)\b/i;
  const hint = gender === "male" ? maleHints : femaleHints;
  return (
    voices.find((v) => /in/i.test(v.lang) && hint.test(v.name)) ||
    voices.find((v) => hint.test(v.name)) ||
    selectBestCoachVoice()
  );
}

/** Fallback: Play through calibrated Phase 1 browser voice. */
export function playBrowserCoachSpeech(text: string, options: CoachSpeechOptions = {}): boolean {
  if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") {
    (options.onError ?? options.onEnd)?.();
    return false;
  }

  const processedText = formatCoachSpeechText(text);
  const utterance = new SpeechSynthesisUtterance(processedText);
  utterance.rate = options.rate ?? 0.90;
  utterance.pitch = options.pitch ?? (options.speakerGender === "male" ? 0.86 : options.speakerGender === "female" ? 1.12 : 1.02);
  utterance.volume = options.volume ?? 1.0;
  utterance.lang = "en-IN";

  const voice = pickGenderedVoice(options.speakerGender);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || "en-IN";
  }

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => (options.onError ?? options.onEnd)?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

/**
 * Speak as the coach through the natural voice engine, falling back to the
 * browser's SpeechSynthesis voice when the platform voice is unavailable
 * (e.g. local dev without an orchestrator OpenAI API key).
 * Only onStart and onEnd fire once so callers that resume listening never
 * resume twice.
 */
export async function playCoachSpeech(text: string, options: CoachSpeechOptions = {}): Promise<void> {
  stopCoachAudio();
  const mySession = coachSpeechSession;
  const formatted = formatCoachSpeechText(text);
  const onEnd = options.onEnd ?? options.onError;

  if (!formatted || !loadVoicePrefs().enabled) {
    onEnd?.();
    return;
  }

  let naturalStarted = false;
  let naturalEnded = false;
  let ended = false;
  const fireEndOnce = () => {
    if (ended || mySession !== coachSpeechSession) return;
    ended = true;
    onEnd?.();
  };

  let spoken = false;
  try {
    spoken = await speakNatural(formatted, {
      voice: options.voiceName,
      speed: options.rate,
      skipBrowserFallback: Boolean(options.speakerGender),
      onStart: () => {
        if (mySession !== coachSpeechSession) return;
        naturalStarted = true;
        options.onStart?.();
      },
      onEnd: () => {
        naturalEnded = true;
        if (naturalStarted) fireEndOnce();
      },
    });
  } catch {
    spoken = false;
  }

  if (mySession !== coachSpeechSession) return;
  if (spoken) {
    // speakNatural() resolves true when the first chunk starts playing;
    // do not fire onEnd here unless playback somehow already ended without onStart.
    if (naturalEnded && !naturalStarted) fireEndOnce();
    return;
  }

  playBrowserCoachSpeech(text, {
    ...options,
    onStart: () => {
      if (mySession === coachSpeechSession) options.onStart?.();
    },
    onEnd: fireEndOnce,
    onError: () => {
      if (ended || mySession !== coachSpeechSession) return;
      ended = true;
      (options.onError ?? options.onEnd)?.();
    },
  });
}

/** Compatibility helper for existing SpeechSynthesisUtterance references. */
export function createCoachUtterance(text: string, options: CoachSpeechOptions = {}): SpeechSynthesisUtterance {
  const processedText = formatCoachSpeechText(text);
  const utterance = new SpeechSynthesisUtterance(processedText);
  utterance.rate = options.rate ?? 0.90;
  utterance.pitch = options.pitch ?? 1.02;
  utterance.volume = options.volume ?? 1.0;
  utterance.lang = "en-IN";

  const voice = selectBestCoachVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || "en-IN";
  }

  if (options.onStart) utterance.onstart = options.onStart;
  if (options.onEnd) utterance.onend = options.onEnd;
  if (options.onError) utterance.onerror = options.onError;

  return utterance;
}
