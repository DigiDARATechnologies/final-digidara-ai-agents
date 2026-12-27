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

/** Speaking Practice disables browser AGC so quiet room/TV noise is not amplified during silence. */
export const SPEAKING_MICROPHONE_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
};

let held: Promise<MediaStream | null> | null = null;
let heldConstraints: MediaStreamConstraints | null = null;

function openMicrophoneWithFallback(constraints: MediaStreamConstraints): Promise<MediaStream> {
  if (constraints === MICROPHONE_CONSTRAINTS) {
    return navigator.mediaDevices.getUserMedia(constraints);
  }
  return navigator.mediaDevices.getUserMedia(constraints).then(async (stream) => {
    const track = stream.getAudioTracks?.()[0];
    const settings = track?.getSettings?.();
    if (settings && settings.autoGainControl === true && typeof track.applyConstraints === "function") {
      await track.applyConstraints({ autoGainControl: false }).catch(() => undefined);
    }
    return stream;
  }).catch((error) => {
    const name = (error as { name?: string })?.name ?? "";
    if (name === "OverconstrainedError") {
      return navigator.mediaDevices.getUserMedia(MICROPHONE_CONSTRAINTS);
    }
    throw error;
  });
}

/** Starts opening the microphone and keeps it open until releaseWarmMicrophone.
 * Never throws: a refusal is reported again (as usual) when listening starts. */
export function warmMicrophone(constraints: MediaStreamConstraints = MICROPHONE_CONSTRAINTS): void {
  if (held || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
  heldConstraints = constraints;
  held = openMicrophoneWithFallback(constraints).catch(() => null);
}

export interface MediaStreamAudioInspection {
  active: boolean;
  usable: boolean;
  muted: boolean;
  failureReason: "inactive" | "ended" | "disabled" | null;
  tracks: Array<{ readyState: string; enabled: boolean; muted: boolean }>;
}

/** Inspects a MediaStream's audio tracks without mutating them.
 * Minimal test mocks that omit readyState/enabled/muted are treated as usable.
 * A track with muted===true is NOT marked unusable here because Chrome can emit
 * a transient muted state immediately after getUserMedia/clone. */
export function inspectMediaStreamAudio(stream: MediaStream | null | undefined): MediaStreamAudioInspection {
  if (!stream) return { active: false, usable: false, muted: false, failureReason: "inactive", tracks: [] };
  const rawTracks = typeof stream.getAudioTracks === "function"
    ? stream.getAudioTracks()
    : typeof stream.getTracks === "function"
      ? stream.getTracks()
      : [];
  const tracks = rawTracks.map((track) => ({
    readyState: track.readyState ?? "live",
    enabled: track.enabled !== false,
    muted: track.muted === true,
  }));
  const streamActive = (stream as { active?: boolean }).active !== false;
  const hasLiveTrack = tracks.some((t) => t.readyState !== "ended");
  const usable = streamActive && tracks.some((t) => t.readyState !== "ended" && t.enabled);
  const active = streamActive && hasLiveTrack;
  const muted = tracks.length > 0 && tracks.every((t) => t.muted);
  const failureReason: MediaStreamAudioInspection["failureReason"] = !streamActive || tracks.length === 0
    ? "inactive"
    : !hasLiveTrack
      ? "ended"
      : !usable
        ? "disabled"
        : null;
  return { active, usable, muted, failureReason, tracks };
}

/** A stream of the microphone for one recording or listener: a clone of the
 * open one while a conversation holds it, else a fresh one. The caller may
 * stop its tracks. */
export async function acquireMicrophone(constraints: MediaStreamConstraints = MICROPHONE_CONSTRAINTS): Promise<MediaStream> {
  const stream = held && heldConstraints === constraints ? await held : null;
  if (stream && inspectMediaStreamAudio(stream).usable && typeof stream.clone === "function") {
    return stream.clone();
  }
  if (heldConstraints === constraints) {
    held = null;
    heldConstraints = null;
  }
  return openMicrophoneWithFallback(constraints);
}

/** Releases any held warm stream and opens a fresh one (used on explicit Retry). */
export async function reacquireMicrophone(constraints: MediaStreamConstraints = MICROPHONE_CONSTRAINTS): Promise<MediaStream> {
  releaseWarmMicrophone();
  warmMicrophone(constraints);
  return acquireMicrophone(constraints);
}

/** Closes the open microphone (the conversation ended). */
export function releaseWarmMicrophone(): void {
  const pending = held;
  held = null;
  heldConstraints = null;
  void pending?.then((stream) => stream?.getTracks().forEach((track) => track.stop()));
}

/** Diagnostic snapshot of the held warm microphone stream (no side effects). */
export async function getWarmMicrophoneState(): Promise<{
  hasHeldStream: boolean;
  active: boolean;
  usable: boolean;
  trackStates: string[];
  tracks: Array<{ readyState: string; enabled: boolean; muted: boolean }>;
}> {
  if (!held) return { hasHeldStream: false, active: false, usable: false, trackStates: [], tracks: [] };
  const stream = await held.catch(() => null);
  if (!stream) return { hasHeldStream: false, active: false, usable: false, trackStates: [], tracks: [] };
  const inspection = inspectMediaStreamAudio(stream);
  return {
    hasHeldStream: true,
    active: inspection.active,
    usable: inspection.usable,
    trackStates: inspection.tracks.map((t) => t.readyState),
    tracks: inspection.tracks,
  };
}
