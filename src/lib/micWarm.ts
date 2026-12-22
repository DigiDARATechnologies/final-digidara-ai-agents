/**
 * The microphone, opened once for a whole voice conversation. It is opened
 * while Boss is still greeting (the permission prompt and the device start-up
 * are then done), and kept open: every recording, and the listener that waits
 * for the learner to talk over Boss, gets its own clone of this stream. A
 * clone can be stopped without closing the microphone, so interrupting Boss
 * does not wait for the device to open again and the first words are not lost.
 */
export const MICROPHONE_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};

let held: Promise<MediaStream | null> | null = null;

/** Starts opening the microphone and keeps it open until releaseWarmMicrophone.
 * Never throws: a refusal is reported again (as usual) when listening starts. */
export function warmMicrophone(): void {
  if (held || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
  held = navigator.mediaDevices.getUserMedia(MICROPHONE_CONSTRAINTS).catch(() => null);
}

/** A stream of the microphone for one recording or listener: a clone of the
 * open one while a conversation holds it, else a fresh one. The caller may
 * stop its tracks. */
export async function acquireMicrophone(): Promise<MediaStream> {
  const stream = held ? await held : null;
  const tracks = typeof stream?.getAudioTracks === "function"
    ? stream.getAudioTracks()
    : typeof stream?.getTracks === "function"
      ? stream.getTracks()
      : [];
  if (stream && tracks.some((track) => track.readyState === "live") && typeof stream.clone === "function") {
    return stream.clone();
  }
  held = null;
  return navigator.mediaDevices.getUserMedia(MICROPHONE_CONSTRAINTS);
}

/** Closes the open microphone (the conversation ended). */
export function releaseWarmMicrophone(): void {
  const pending = held;
  held = null;
  void pending?.then((stream) => stream?.getTracks().forEach((track) => track.stop()));
}

/** Diagnostic snapshot of the held warm microphone stream (no side effects). */
export async function getWarmMicrophoneState(): Promise<{ hasHeldStream: boolean; active: boolean; trackStates: string[] }> {
  if (!held) return { hasHeldStream: false, active: false, trackStates: [] };
  const stream = await held.catch(() => null);
  if (!stream) return { hasHeldStream: false, active: false, trackStates: [] };
  const tracks = typeof stream.getAudioTracks === "function"
    ? stream.getAudioTracks()
    : typeof stream.getTracks === "function"
      ? stream.getTracks()
      : [];
  return {
    hasHeldStream: true,
    active: Boolean((stream as { active?: boolean }).active) || tracks.some((t) => t.readyState === "live"),
    trackStates: tracks.map((t) => t.readyState),
  };
}
