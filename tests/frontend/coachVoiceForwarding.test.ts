/**
 * @jest-environment jsdom
 */
jest.mock("../../src/lib/session", () => ({ sessionToken: () => "token" }));
jest.mock("../../src/lib/voiceApiBase", () => ({ VOICE_API_BASE: "http://api.test" }));
jest.mock("../../src/lib/browserSpeech", () => ({ speakBrowserText: jest.fn() }));

import { playCoachSpeech, stopCoachAudio } from "../../src/lib/coachVoice";
import * as voiceEngine from "../../src/lib/voiceEngine";
import { saveVoicePrefs } from "../../src/lib/voicePrefs";

describe("coachVoice and voiceEngine GD voice/rate forwarding", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("playCoachSpeech forwards voiceName, rate, and skipBrowserFallback to speakNatural", async () => {
    const spy = jest.spyOn(voiceEngine, "speakNatural").mockResolvedValue(true);

    await playCoachSpeech("We can discuss AI today.", {
      voiceName: "onyx",
      speakerGender: "male",
      rate: 0.92,
    });

    expect(spy).toHaveBeenCalledWith(
      "We can discuss AI today.",
      expect.objectContaining({
        voice: "onyx",
        speed: 0.92,
        skipBrowserFallback: true,
      }),
    );
  });

  test("voiceEngine forwards voice to /voice/ticket when provided and omits it for non-GD callers", async () => {
    saveVoicePrefs({ enabled: true, mode: "natural", persona: "nila", language: "en", speed: 1.25 });

    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      requests.push({ url, body });
      return new Response(JSON.stringify({ detail: "unavailable" }), { status: 503 });
    }) as unknown as typeof fetch;

    await voiceEngine.speakNatural("Arjun speaks.", { voice: "onyx", speed: 0.92, skipBrowserFallback: true });
    await voiceEngine.speakNatural("Speaking coach speaks.", {});

    expect(requests.length).toBeGreaterThanOrEqual(2);
    expect(requests[0].url).toContain("/voice/ticket");
    expect(requests[0].body.voice).toBe("onyx");

    const nonGdTicket = requests.find((r) => String(r.body.text || "").includes("Speaking coach"));
    expect(nonGdTicket).toBeDefined();
    expect(nonGdTicket?.body.voice).toBeUndefined();
  });

  test("playCoachSpeech does not fire onEnd when speakNatural resolves true until all chunks finish, and fires once", async () => {
    let handlers: voiceEngine.SpeakHandlers = {};
    jest.spyOn(voiceEngine, "speakNatural").mockImplementation(async (_text, h) => {
      handlers = h ?? {};
      handlers.onStart?.();
      return true; // Chunk 0 started, Chunks 1..N still playing
    });

    const onStart = jest.fn();
    const onEnd = jest.fn();
    await playCoachSpeech("Sentence one. Sentence two. Sentence three.", { onStart, onEnd });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();

    // Only after all chunks finish does onEnd fire (exactly once)
    handlers.onEnd?.();
    handlers.onEnd?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  test("playCoachSpeech ignores stale session onEnd after stopCoachAudio and handles speakNatural rejection", async () => {
    let firstHandlers: voiceEngine.SpeakHandlers = {};
    jest.spyOn(voiceEngine, "speakNatural").mockImplementationOnce(async (_text, h) => {
      firstHandlers = h ?? {};
      firstHandlers.onStart?.();
      return true;
    });

    const firstOnEnd = jest.fn();
    await playCoachSpeech("First response.", { onEnd: firstOnEnd });
    stopCoachAudio(); // Intentional interruption / new session
    firstHandlers.onEnd?.();
    expect(firstOnEnd).not.toHaveBeenCalled();

    // Genuine speakNatural failure falls back and notifies onError/onEnd when browser TTS is unavailable
    jest.spyOn(voiceEngine, "speakNatural").mockRejectedValueOnce(new Error("tts down"));
    const origSynth = window.speechSynthesis;
    Object.defineProperty(window, "speechSynthesis", { value: undefined, configurable: true });
    const onError = jest.fn();
    await playCoachSpeech("Fallback test.", { onError });
    expect(onError).toHaveBeenCalledTimes(1);
    Object.defineProperty(window, "speechSynthesis", { value: origSynth, configurable: true });
  });
});
