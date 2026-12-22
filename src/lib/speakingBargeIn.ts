import { acquireMicrophone, SPEAKING_MICROPHONE_CONSTRAINTS } from "./micWarm";
import { watchForSpeech } from "./voiceActivity";

declare const __APP_BASE_URL__: string | undefined;

const BARGE_IN_HIGHPASS_HZ = 100;
const SILERO_POSITIVE_THRESHOLD = 0.6;
const SILERO_NEGATIVE_THRESHOLD = 0.45;
const SILERO_MIN_SPEECH_MS = 250;
const SILERO_REDEMPTION_MS = 180;

export function resolveVadAssetBasePath(): string {
  const base =
    typeof __APP_BASE_URL__ === "string" && __APP_BASE_URL__.trim()
      ? __APP_BASE_URL__.trim()
      : "/";
  const normalized = base.endsWith("/") ? base : `${base}/`;
  return `${normalized}vad/`;
}

function classifyVadFailure(error: unknown): string {
  const message = String(error instanceof Error ? error.message : error || "").toLowerCase();
  if (message.includes("worklet") || message.includes("audioworklet")) {
    return "audioworklet_load_failed";
  }
  if (message.includes("silero") || message.includes(".onnx") || message.includes("model")) {
    return "model_load_failed";
  }
  if (
    message.includes("wasm") ||
    message.includes("webassembly") ||
    message.includes("compileerror") ||
    message.includes("ort")
  ) {
    return "wasm_load_or_compile_failed";
  }
  return "vad_init_failed";
}

async function buildFilteredSpeakingStream(): Promise<{
  stream: MediaStream;
  cleanup: () => void;
}> {
  const rawStream = await acquireMicrophone(SPEAKING_MICROPHONE_CONSTRAINTS);
  const AudioContextCtor =
    typeof window !== "undefined"
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (!AudioContextCtor) {
    return {
      stream: rawStream,
      cleanup: () => rawStream.getTracks().forEach((track) => track.stop()),
    };
  }

  let context: AudioContext | null = null;
  let processedStream: MediaStream | null = null;
  try {
    context = new AudioContextCtor();
    if (context.state !== "running") {
      await Promise.race([
        context.resume?.().catch(() => undefined) ?? Promise.resolve(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 150)),
      ]);
    }
    if (
      context.state === "running" &&
      typeof context.createBiquadFilter === "function" &&
      typeof context.createMediaStreamDestination === "function"
    ) {
      const source = context.createMediaStreamSource(rawStream);
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = BARGE_IN_HIGHPASS_HZ;
      highpass.Q.value = 0.707;
      const destination = context.createMediaStreamDestination();
      source.connect(highpass);
      highpass.connect(destination);
      if (destination.stream?.getAudioTracks?.().length) {
        processedStream = destination.stream;
      }
    }
  } catch {
    processedStream = null;
  }

  const activeStream = processedStream ?? rawStream;
  return {
    stream: activeStream,
    cleanup: () => {
      if (processedStream && processedStream !== rawStream) {
        processedStream.getTracks().forEach((track) => track.stop());
      }
      rawStream.getTracks().forEach((track) => track.stop());
      if (context && context.state !== "closed") {
        void context.close().catch(() => undefined);
      }
    },
  };
}

/**
 * Human-speech-only barge-in detector for Speaking Practice.
 *
 * Uses Silero VAD v5 (@ricky0123/vad-web + onnxruntime-web) over a
 * Speaking-scoped stream (autoGainControl: false + 100 Hz high-pass filter),
 * falling back cleanly to the zero-dependency acoustic speech detector if
 * WASM, AudioWorklet, or model loading fails.
 */
export function watchSpeakingBargeIn(onSpeech: () => void): () => void {
  let stopped = false;
  let cleanupActive: () => void = () => {};

  const stop = () => {
    if (stopped) return;
    stopped = true;
    const runCleanup = cleanupActive;
    cleanupActive = () => {};
    runCleanup();
  };

  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return stop;
  }

  const startAcousticFallback = (reason: string, detail?: unknown) => {
    if (stopped) return;
    console.warn("[SpeakingBargeIn] Falling back to acoustic speech detector", {
      reason,
      detail: detail instanceof Error ? detail.message : detail ? String(detail) : undefined,
    });
    cleanupActive = watchForSpeech(onSpeech, {
      constraints: SPEAKING_MICROPHONE_CONSTRAINTS,
      highpassHz: BARGE_IN_HIGHPASS_HZ,
      minMs: 300,
      detectorOptions: {
        minLevel: 0.025,
        aboveNoise: 3.2,
        voiceBand: 0.5,
        holdFrames: 2,
        maxFlatness: 0.6,
      },
    });
  };

  void (async () => {
    let streamCleanup: (() => void) | null = null;
    try {
      const assetBasePath = resolveVadAssetBasePath();
      const [{ MicVAD }, streamHandle] = await Promise.all([
        import("@ricky0123/vad-web"),
        buildFilteredSpeakingStream(),
      ]);
      streamCleanup = streamHandle.cleanup;

      if (stopped) {
        streamCleanup();
        return;
      }

      const vad = await MicVAD.new({
        model: "v5",
        baseAssetPath: assetBasePath,
        onnxWASMBasePath: assetBasePath,
        ortConfig: (ort) => {
          ort.env.wasm.numThreads = 1;
        },
        getStream: async () => streamHandle.stream,
        pauseStream: async () => undefined,
        resumeStream: async () => streamHandle.stream,
        positiveSpeechThreshold: SILERO_POSITIVE_THRESHOLD,
        negativeSpeechThreshold: SILERO_NEGATIVE_THRESHOLD,
        minSpeechMs: SILERO_MIN_SPEECH_MS,
        redemptionMs: SILERO_REDEMPTION_MS,
        startOnLoad: true,
        onSpeechRealStart: () => {
          if (stopped) return;
          stop();
          onSpeech();
        },
      });

      if (stopped) {
        void vad.destroy().catch(() => undefined);
        streamCleanup();
        return;
      }

      if (vad.errored) {
        const vadError = vad.errored;
        void vad.destroy().catch(() => undefined);
        streamCleanup();
        startAcousticFallback(classifyVadFailure(vadError), vadError);
        return;
      }

      console.info("[SpeakingBargeIn] Silero VAD v5 initialized", {
        assetBasePath,
        highpassHz: BARGE_IN_HIGHPASS_HZ,
      });

      cleanupActive = () => {
        void vad.destroy().catch(() => undefined);
        streamCleanup?.();
      };
    } catch (error) {
      streamCleanup?.();
      startAcousticFallback(classifyVadFailure(error), error);
    }
  })();

  return stop;
}
