/** Browser SpeechSynthesis helpers used by the voice interview flow. */
import { pickIndianVoice } from "./indianVoice";

let speechUnlocked = false;
// Keep a module-level reference so Chrome does not garbage-collect the active
// SpeechSynthesisUtterance before onstart/onend fires.
let activeUtterance: SpeechSynthesisUtterance | null = null;

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return window.speechSynthesis;
}

/**
 * Prime the browser speech engine from a real user gesture. Chrome and Edge
 * can otherwise reject speech started later from an async React effect.
 */
export function unlockSpeechSynthesis(): boolean {
  const synthesis = getSpeechSynthesis();
  if (!synthesis) return false;

  try {
    synthesis.resume();
    // A silent utterance establishes an allowed speech session without
    // producing an audible prompt before the interview question is ready.
    const unlockUtterance = new SpeechSynthesisUtterance("");
    unlockUtterance.volume = 0;
    synthesis.speak(unlockUtterance);
    speechUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

export function isSpeechSynthesisUnlocked(): boolean {
  return speechUnlocked;
}

/** Wait briefly for Chrome/Safari to publish voices after a fresh page load. */
export function waitForSpeechVoices(timeoutMs = 1200): Promise<void> {
  const synthesis = getSpeechSynthesis();
  if (!synthesis || synthesis.getVoices().length > 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synthesis.removeEventListener("voiceschanged", finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    synthesis.addEventListener("voiceschanged", finish, { once: true });
  });
}

export async function speakBrowserText(
  text: string,
  handlers: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (event: SpeechSynthesisErrorEvent) => void;
  } = {},
): Promise<boolean> {
  const synthesis = getSpeechSynthesis();
  if (!synthesis || typeof SpeechSynthesisUtterance === "undefined") return false;

  await waitForSpeechVoices();
  synthesis.resume();
  const utterance = new SpeechSynthesisUtterance(text);
  activeUtterance = utterance;
  const voice = pickIndianVoice("en");
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang || "en-IN";
  utterance.rate = 0.9;
  utterance.onstart = handlers.onStart ?? null;
  utterance.onend = () => {
    if (activeUtterance === utterance) activeUtterance = null;
    handlers.onEnd?.();
  };
  utterance.onerror = (event) => {
    if (activeUtterance === utterance) activeUtterance = null;
    handlers.onError?.(event);
    handlers.onEnd?.();
  };
  if (synthesis.speaking || synthesis.pending) {
    synthesis.cancel();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
  }
  try {
    synthesis.speak(utterance);
    synthesis.resume();
    return true;
  } catch (error) {
    if (activeUtterance === utterance) activeUtterance = null;
    handlers.onError?.(error as SpeechSynthesisErrorEvent);
    handlers.onEnd?.();
    return false;
  }
}
