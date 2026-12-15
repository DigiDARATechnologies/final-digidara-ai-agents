/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { act, renderHook } from "@testing-library/react";
import useSpeechRecognition from "../../src/hooks/useSpeechRecognition";
import {
  acquireMicrophone,
  MICROPHONE_CONSTRAINTS,
  releaseWarmMicrophone,
  SPEAKING_MICROPHONE_CONSTRAINTS,
} from "../../src/lib/micWarm";
import { VoiceDetector } from "../../src/lib/voiceActivity";

function makeStream(id = "raw") {
  const track = { readyState: "live", stop: jest.fn(), getSettings: () => ({ autoGainControl: false }), applyConstraints: jest.fn().mockResolvedValue(undefined) };
  return {
    id,
    getAudioTracks: () => [track],
    getTracks: () => [track],
    clone: () => makeStream(`${id}-clone`),
  } as unknown as MediaStream;
}

describe("Speaking Practice noise reduction", () => {
  const origAudioContext = window.AudioContext;
  const origMediaRecorder = window.MediaRecorder;
  const getUserMedia = jest.fn();

  beforeEach(() => {
    releaseWarmMicrophone();
    getUserMedia.mockReset();
    Object.defineProperty(global.navigator, "mediaDevices", {
      value: { getUserMedia },
      configurable: true,
    });
  });

  afterEach(() => {
    window.AudioContext = origAudioContext;
    window.MediaRecorder = origMediaRecorder;
    jest.restoreAllMocks();
  });

  test("Speaking uses autoGainControl false while other modules keep autoGainControl true", async () => {
    const raw = makeStream();
    getUserMedia.mockResolvedValue(raw);

    await acquireMicrophone(SPEAKING_MICROPHONE_CONSTRAINTS);
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });

    await acquireMicrophone();
    expect(getUserMedia).toHaveBeenLastCalledWith(MICROPHONE_CONSTRAINTS);
    expect((MICROPHONE_CONSTRAINTS.audio as MediaTrackConstraints).autoGainControl).toBe(true);
  });

  test("VoiceDetector rejects low room noise and accepts genuine quiet speech", () => {
    const detector = new VoiceDetector({ minLevel: 0.02, aboveNoise: 2.8, voiceBand: 0.48, holdFrames: 4 });
    const quietRoom = new Uint8Array(1024).fill(128);
    // Low-frequency fan hum (< 300 Hz)
    const fanSpectrum = new Uint8Array(512);
    fanSpectrum[2] = 200; // ~93 Hz at 48000/1024
    for (let i = 0; i < 6; i += 1) {
      expect(detector.sample(quietRoom, fanSpectrum, 46.875).speaking).toBe(false);
    }

    // Genuine quiet human speech (~0.025 RMS, energy in 300-3400 Hz)
    const speechSamples = new Uint8Array(1024);
    for (let i = 0; i < speechSamples.length; i += 1) {
      speechSamples[i] = i % 2 === 0 ? 132 : 124; // ~0.031 RMS
    }
    const speechSpectrum = new Uint8Array(512);
    speechSpectrum[15] = 180; // ~703 Hz
    let speaking = false;
    for (let i = 0; i < 4; i += 1) {
      speaking = detector.sample(speechSamples, speechSpectrum, 46.875).speaking;
    }
    expect(speaking).toBe(true);
  });

  test("routes processed high-pass + GainNode stream into MediaRecorder when noiseGate is enabled and discards noise-only recordings", async () => {
    const rawStream = makeStream("raw");
    const processedStream = makeStream("processed");
    getUserMedia.mockResolvedValue(rawStream);

    const recorderStreams: MediaStream[] = [];
    const createdRecorders: Array<{ state: string; stop: () => void; start: () => void; ondataavailable: ((e: { data: Blob }) => void) | null }> = [];
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      private listeners: Record<string, Array<() => void>> = {};
      constructor(stream: MediaStream) {
        recorderStreams.push(stream);
        createdRecorders.push(this);
      }
      addEventListener(name: string, fn: () => void) {
        (this.listeners[name] ||= []).push(fn);
      }
      start() {
        this.state = "recording";
        this.ondataavailable?.({ data: new Blob(["noise-bytes"], { type: "audio/webm" }) });
      }
      stop() {
        this.state = "inactive";
        (this.listeners.stop || []).forEach((fn) => fn());
      }
    }
    window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;

    const connect = jest.fn();
    window.AudioContext = jest.fn(() => ({
      state: "running",
      sampleRate: 48000,
      currentTime: 0,
      resume: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      createMediaStreamSource: () => ({ connect }),
      createBiquadFilter: () => ({ type: "", frequency: { value: 0 }, Q: { value: 0 }, connect }),
      createAnalyser: () => ({
        fftSize: 1024,
        frequencyBinCount: 512,
        connect,
        getByteTimeDomainData: (arr: Uint8Array) => arr.fill(128),
        getByteFrequencyData: (arr: Uint8Array) => arr.fill(0),
      }),
      createGain: () => ({ gain: { value: 1, setTargetAtTime: jest.fn() }, connect }),
      createMediaStreamDestination: () => ({ stream: processedStream }),
    })) as unknown as typeof AudioContext;

    const transcribe = jest.fn().mockResolvedValue("should not be called");
    const onResult = jest.fn();
    const { result } = renderHook(() => useSpeechRecognition("en-IN", transcribe, undefined, true));

    act(() => {
      result.current.start(onResult, {
        noiseGate: true,
        requireSpeech: true,
        microphoneConstraints: SPEAKING_MICROPHONE_CONSTRAINTS,
      });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Processed stream (not rawStream) was passed to MediaRecorder
    expect(recorderStreams[0]).toBe(processedStream);

    await act(async () => {
      result.current.stop();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Noise-only recording was discarded and never sent to STT
    expect(transcribe).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith("", true);
    expect(result.current.error).toMatch(/couldn't hear you/i);
  });

  test("falls back to raw stream when AudioContext is unavailable or stays suspended", async () => {
    const rawStream = makeStream("raw-fallback");
    getUserMedia.mockResolvedValue(rawStream);

    const recorderStreams: MediaStream[] = [];
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      private listeners: Record<string, Array<() => void>> = {};
      constructor(stream: MediaStream) {
        recorderStreams.push(stream);
      }
      addEventListener(name: string, fn: () => void) {
        (this.listeners[name] ||= []).push(fn);
      }
      start() {
        this.state = "recording";
        this.ondataavailable?.({ data: new Blob(["speech"], { type: "audio/webm" }) });
      }
      stop() {
        this.state = "inactive";
        (this.listeners.stop || []).forEach((fn) => fn());
      }
    }
    window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;

    // Case 1: AudioContext unavailable
    (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext = undefined;
    const transcribe = jest.fn().mockResolvedValue("Hello coach");
    const { result } = renderHook(() => useSpeechRecognition("en-IN", transcribe, undefined, true));

    act(() => {
      result.current.start(jest.fn(), { noiseGate: true, requireSpeech: true });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(recorderStreams[0]).toBe(rawStream);

    // Case 2: AudioContext stays suspended
    window.AudioContext = jest.fn(() => ({
      state: "suspended",
      sampleRate: 48000,
      resume: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      createMediaStreamSource: () => ({ connect: jest.fn() }),
      createAnalyser: () => ({ fftSize: 1024, frequencyBinCount: 512, connect: jest.fn(), getByteTimeDomainData: jest.fn(), getByteFrequencyData: jest.fn() }),
      createBiquadFilter: jest.fn(),
      createGain: jest.fn(),
      createMediaStreamDestination: jest.fn(),
    })) as unknown as typeof AudioContext;

    act(() => {
      result.current.start(jest.fn(), { noiseGate: true, requireSpeech: true });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(recorderStreams[1]).toBe(rawStream);
  });

  test("opens GainNode to 1.0 when AudioContext transitions to suspended during measure()", async () => {
    const rawStream = makeStream("raw");
    const processedStream = makeStream("processed");
    getUserMedia.mockResolvedValue(rawStream);

    const recorderStreams: MediaStream[] = [];
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      constructor(stream: MediaStream) { recorderStreams.push(stream); }
      addEventListener() {}
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; }
    }
    window.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder;

    const gateGain = { value: 0.08, setTargetAtTime: jest.fn((v: number) => { gateGain.value = v; }) };
    const ctxObj = {
      state: "running",
      currentTime: 0,
      resume: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      createMediaStreamSource: () => ({ connect: jest.fn() }),
      createBiquadFilter: () => ({ type: "lowpass", frequency: { value: 0 }, Q: { value: 0 }, connect: jest.fn() }),
      createGain: () => ({ gain: gateGain, connect: jest.fn() }),
      createMediaStreamDestination: () => ({ stream: processedStream }),
      createAnalyser: () => ({
        fftSize: 1024,
        frequencyBinCount: 512,
        context: { sampleRate: 48000 },
        connect: jest.fn(),
        getByteTimeDomainData: (arr: Uint8Array) => arr.fill(128),
        getByteFrequencyData: (arr: Uint8Array) => arr.fill(0),
      }),
    };
    window.AudioContext = jest.fn().mockImplementation(() => ctxObj) as unknown as typeof AudioContext;

    const rafCallbacks: FrameRequestCallback[] = [];
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    const { result } = renderHook(() => useSpeechRecognition("en-US", jest.fn().mockResolvedValue("hello"), undefined, true));
    await act(async () => {
      result.current.start(jest.fn(), { noiseGate: true, requireSpeech: true });
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(recorderStreams[0]).toBe(processedStream);
    ctxObj.state = "suspended";
    act(() => { rafCallbacks[rafCallbacks.length - 1]?.(16); });
    expect(gateGain.setTargetAtTime).toHaveBeenCalledWith(1, 0, expect.any(Number));
    expect(gateGain.value).toBe(1);
  });
});
