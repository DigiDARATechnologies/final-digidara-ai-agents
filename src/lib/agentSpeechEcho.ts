/**
 * Centralized Agent Speech Echo Protection Layer.
 *
 * Tracks the lifecycle of every agent-generated TTS utterance (active playback,
 * progress, completion, cancellation, and recent echo-tail window) and validates
 * incoming SpeechRecognition (interim/final) and MediaRecorder transcripts
 * against active and recently ended agent speech.
 *
 * Browser limitation:
 * The Web Speech API (SpeechRecognition) does not provide speaker diarization
 * or expose whether audio came from the user vs. the device's speakers. When
 * hardware/browser AEC leaves residual speaker bleed, software protection
 * compares incoming transcripts against the tracked agent speech ledger. As a
 * result, if a candidate repeats an agent sentence verbatim word-for-word during
 * the active/tail window, it may be treated as echo unless they include a
 * distinct interruption cue (e.g. "Wait, ...").
 */

const NOISE_FILLER_WORDS = new Set([
  "uh", "um", "ah", "eh", "oh", "hm", "hmm", "mm", "mhm", "mmm", "uhh", "umm", "ahh", "ha", "la", "na", "sh", "ps",
  "applause", "clapping", "cough", "coughing", "sigh", "breathing", "typing", "rustling", "music", "noise",
]);

const INTERRUPTION_CUE_PATTERN = /\b(?:wait|stop|hold\s+on|hang\s+on|one\s+second|one\s+moment|excuse\s+me|sorry|pause|repeat|rephrase|clarify|explain|elaborate|help|tell\s+me|say\s+(?:that|it)\s+again|give\s+(?:me\s+)?an?\s+example|don(?:'?|\s+)t\s+(?:understand|get)|do\s+not\s+understand|didn(?:'?|\s+)t\s+get|can(?:'?|\s+)t\s+understand|not\s+sure|no\s+idea|confused|doubt|have\s+a\s+question|ask\s+(?:a\s+)?(?:quick\s+|small\s+|one\s+)?(?:something|question|doubt)|say\s+something|know\s+the\s+answer|i(?:'?|\s+)m\s+ready|i\s+am\s+ready|continue|resume|go\s+ahead|go\s+on|skip|next\s+question|move\s+on)\b/i;

export const ECHO_TAIL_WINDOW_MS = 12_000;
const MAX_RECENT_UTTERANCES = 6;

export interface AgentSpeechEntry {
  id: number;
  text: string;
  remainingText: string;
  startedAt: number;
  endedAt: number | null;
  cancelled: boolean;
}

export function extractEchoWords(value: string): string[] {
  return value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

/**
 * Pure comparison: returns true when `transcript` is an exact, partial-slice,
 * or near-exact ASR-varied echo of `agentText` without distinct candidate
 * interruption words outside `agentText`.
 */
export function isAgentTextEcho(transcript: string, agentText: string): boolean {
  const heard = extractEchoWords(transcript);
  const spoken = extractEchoWords(agentText);
  if (!heard.length || !spoken.length) return false;
  if (heard.join("") === spoken.join("")) return true;

  // 2+ word contiguous slice (e.g. "skip this", "What is the", "thank you",
  // "let's continue") matches the agent's own words directly.
  if (Math.min(heard.length, spoken.length) < 2) return false;

  let longestRun = 0;
  let bestHeardStart = 0;
  for (let heardStart = 0; heardStart < heard.length; heardStart += 1) {
    for (let spokenStart = 0; spokenStart < spoken.length; spokenStart += 1) {
      let run = 0;
      while (
        heardStart + run < heard.length
        && spokenStart + run < spoken.length
        && heard[heardStart + run] === spoken[spokenStart + run]
      ) {
        run += 1;
      }
      if (run > longestRun) {
        longestRun = run;
        bestHeardStart = heardStart;
      }
    }
  }

  if (heard.length < 5) {
    return longestRun === heard.length;
  }

  const spokenSet = new Set(spoken);
  const unmatchedOutsideSpoken = [
    ...heard.slice(0, bestHeardStart),
    ...heard.slice(bestHeardStart + longestRun),
  ].filter((w) => !NOISE_FILLER_WORDS.has(w) && !spokenSet.has(w));
  const sharedWordRatio = heard.filter((w) => spokenSet.has(w)).length / heard.length;

  const nearExactEcho = (
    longestRun >= 4
    && sharedWordRatio >= 0.8
    && unmatchedOutsideSpoken.length <= 1
    && !unmatchedOutsideSpoken.some((w) => INTERRUPTION_CUE_PATTERN.test(w))
  ) || (
    heard.length >= 8
    && longestRun >= 6
    && sharedWordRatio >= 0.8
    && !unmatchedOutsideSpoken.some((w) => INTERRUPTION_CUE_PATTERN.test(w))
  );
  if (nearExactEcho) return true;
  if (longestRun < 5 || longestRun / heard.length < 0.8) return false;

  const unmatchedHeard = [
    ...heard.slice(0, bestHeardStart),
    ...heard.slice(bestHeardStart + longestRun),
  ];
  const meaningfulExtra = unmatchedHeard.filter((w) => !NOISE_FILLER_WORDS.has(w));
  if (meaningfulExtra.length > 0) {
    if (INTERRUPTION_CUE_PATTERN.test(meaningfulExtra.join(" "))) return false;
    if (meaningfulExtra.filter((w) => !spokenSet.has(w)).length >= 2) return false;
  }
  return true;
}

/**
 * Stateful ledger tracking active and recently completed/cancelled agent TTS
 * utterances for a single interview session/component.
 */
export class AgentSpeechTracker {
  private nextId = 1;
  private entries: AgentSpeechEntry[] = [];

  start(text: string, now = Date.now()): number {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    const id = this.nextId++;
    this.entries.push({
      id,
      text: trimmed,
      remainingText: trimmed,
      startedAt: now,
      endedAt: null,
      cancelled: false,
    });
    if (this.entries.length > MAX_RECENT_UTTERANCES) {
      this.entries = this.entries.slice(-MAX_RECENT_UTTERANCES);
    }
    return id;
  }

  updateProgress(id: number, remainingText: string): void {
    const entry = this.entries.find((item) => item.id === id);
    if (entry && entry.endedAt === null) {
      entry.remainingText = remainingText;
    }
  }

  end(id: number, now = Date.now()): void {
    const entry = this.entries.find((item) => item.id === id);
    if (entry && entry.endedAt === null) {
      entry.endedAt = now;
      entry.remainingText = "";
    }
  }

  cancel(id?: number, now = Date.now()): void {
    if (id !== undefined) {
      const entry = this.entries.find((item) => item.id === id);
      if (entry && entry.endedAt === null) {
        entry.endedAt = now;
        entry.cancelled = true;
      }
      return;
    }
    for (const entry of this.entries) {
      if (entry.endedAt === null) {
        entry.endedAt = now;
        entry.cancelled = true;
      }
    }
  }

  clear(): void {
    this.entries = [];
  }

  /**
   * Returns true if `transcript` matches either the currently playing agent TTS
   * or a recently ended/cancelled agent TTS utterance within `ECHO_TAIL_WINDOW_MS`.
   */
  isEcho(
    transcript: string,
    extraReferenceTexts: Array<string | undefined | null> = [],
    now = Date.now(),
  ): boolean {
    const trimmed = transcript.trim();
    if (!trimmed) return false;

    for (const ref of extraReferenceTexts) {
      if (ref && isAgentTextEcho(trimmed, ref)) {
        return true;
      }
    }

    for (let i = this.entries.length - 1; i >= 0; i -= 1) {
      const entry = this.entries[i];
      const withinWindow = entry.endedAt === null || now - entry.endedAt <= ECHO_TAIL_WINDOW_MS;
      if (!withinWindow) continue;
      if (isAgentTextEcho(trimmed, entry.text)) {
        return true;
      }
    }
    return false;
  }
}
