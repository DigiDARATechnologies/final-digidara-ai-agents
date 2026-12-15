/**
 * @jest-environment jsdom
 */
import { SPEAKING_MICROPHONE_CONSTRAINTS } from '../../src/lib/micWarm';
import { VoiceDetector } from '../../src/lib/voiceActivity';

const mockVadDestroy = jest.fn().mockResolvedValue(undefined);
const mockMicVadNew = jest.fn();
const mockAcquireMicrophone = jest.fn();
const mockWatchForSpeech = jest.fn();

jest.mock('@ricky0123/vad-web', () => ({
  MicVAD: {
    new: (...args: unknown[]) => mockMicVadNew(...args),
  },
}));

jest.mock('../../src/lib/micWarm', () => {
  const actual = jest.requireActual('../../src/lib/micWarm');
  return {
    ...actual,
    acquireMicrophone: (...args: unknown[]) => mockAcquireMicrophone(...args),
  };
});

jest.mock('../../src/lib/voiceActivity', () => {
  const actual = jest.requireActual('../../src/lib/voiceActivity');
  return {
    ...actual,
    watchForSpeech: (...args: unknown[]) => mockWatchForSpeech(...args),
  };
});

import { watchSpeakingBargeIn } from '../../src/lib/speakingBargeIn';

function makeFakeStream() {
  const track = { stop: jest.fn(), readyState: 'live' };
  return {
    track,
    stream: {
      getAudioTracks: () => [track],
      getTracks: () => [track],
    } as unknown as MediaStream,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Speaking Practice Silero VAD barge-in', () => {
  const origAudioContext = window.AudioContext;
  const origMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    mockVadDestroy.mockClear();
    mockMicVadNew.mockReset();
    mockAcquireMicrophone.mockReset();
    mockWatchForSpeech.mockReset();
    Object.defineProperty(global.navigator, 'mediaDevices', {
      value: { getUserMedia: jest.fn() },
      configurable: true,
    });
  });

  afterEach(() => {
    window.AudioContext = origAudioContext;
    Object.defineProperty(global.navigator, 'mediaDevices', {
      value: origMediaDevices,
      configurable: true,
    });
  });

  test('configures Silero v5 with Speaking constraints, 100 Hz high-pass filter, and cleans up on real speech', async () => {
    const raw = makeFakeStream();
    const filtered = makeFakeStream();
    const closeCtx = jest.fn().mockResolvedValue(undefined);
    const filterFreq = { value: 0 };
    const filterQ = { value: 0 };
    const sourceConnect = jest.fn();
    const filterConnect = jest.fn();

    mockAcquireMicrophone.mockResolvedValue(raw.stream);
    window.AudioContext = jest.fn().mockImplementation(() => ({
      state: 'running',
      resume: jest.fn().mockResolvedValue(undefined),
      close: closeCtx,
      createMediaStreamSource: () => ({ connect: sourceConnect }),
      createBiquadFilter: () => ({ type: 'lowpass', frequency: filterFreq, Q: filterQ, connect: filterConnect }),
      createMediaStreamDestination: () => ({ stream: filtered.stream }),
    })) as unknown as typeof AudioContext;

    let capturedOptions: Record<string, unknown> = {};
    mockMicVadNew.mockImplementation(async (opts: Record<string, unknown>) => {
      capturedOptions = opts;
      return { errored: null, destroy: mockVadDestroy };
    });

    const onSpeech = jest.fn();
    const stop = watchSpeakingBargeIn(onSpeech);
    await flush();
    await flush();

    expect(mockAcquireMicrophone).toHaveBeenCalledWith(SPEAKING_MICROPHONE_CONSTRAINTS);
    expect(filterFreq.value).toBe(100);
    expect(capturedOptions.model).toBe('v5');
    expect(capturedOptions.baseAssetPath).toBe('/vad/');
    expect(capturedOptions.onnxWASMBasePath).toBe('/vad/');
    expect(await (capturedOptions.getStream as () => Promise<MediaStream>)()).toBe(filtered.stream);

    // Misfire (e.g., short click/clap) must not interrupt
    (capturedOptions.onVADMisfire as (() => void) | undefined)?.();
    expect(onSpeech).not.toHaveBeenCalled();

    // Real sustained human speech interrupts once and cleans up resources
    (capturedOptions.onSpeechRealStart as () => void)();
    expect(onSpeech).toHaveBeenCalledTimes(1);
    expect(mockVadDestroy).toHaveBeenCalledTimes(1);
    expect(raw.track.stop).toHaveBeenCalled();
    expect(filtered.track.stop).toHaveBeenCalled();
    expect(closeCtx).toHaveBeenCalled();

    // Repeated stop is a safe no-op
    stop();
    expect(mockVadDestroy).toHaveBeenCalledTimes(1);
  });

  test('falls back to acoustic watchForSpeech with Speaking constraints when Silero fails', async () => {
    const raw = makeFakeStream();
    mockAcquireMicrophone.mockResolvedValue(raw.stream);
    window.AudioContext = undefined as unknown as typeof AudioContext;
    mockMicVadNew.mockRejectedValue(new Error('WASM blocked'));

    const fallbackStop = jest.fn();
    mockWatchForSpeech.mockReturnValue(fallbackStop);

    const onSpeech = jest.fn();
    const stop = watchSpeakingBargeIn(onSpeech);
    await flush();
    await flush();

    expect(mockWatchForSpeech).toHaveBeenCalledWith(
      onSpeech,
      expect.objectContaining({
        constraints: SPEAKING_MICROPHONE_CONSTRAINTS,
        highpassHz: 100,
        minMs: 300,
      }),
    );

    stop();
    expect(fallbackStop).toHaveBeenCalledTimes(1);
  });

  test('cleans up cleanly if unmounted before MicVAD finishes initializing', async () => {
    const raw = makeFakeStream();
    mockAcquireMicrophone.mockResolvedValue(raw.stream);
    window.AudioContext = undefined as unknown as typeof AudioContext;

    let resolveVad!: (val: unknown) => void;
    mockMicVadNew.mockReturnValue(new Promise((res) => { resolveVad = res; }));

    const onSpeech = jest.fn();
    const stop = watchSpeakingBargeIn(onSpeech);
    await flush(); // Let import + acquireMicrophone resolve so MicVAD.new is in-flight
    stop(); // Unmount while MicVAD.new is pending

    resolveVad({ errored: null, destroy: mockVadDestroy });
    await flush();
    await flush();

    expect(mockVadDestroy).toHaveBeenCalledTimes(1);
    expect(raw.track.stop).toHaveBeenCalled();
    expect(onSpeech).not.toHaveBeenCalled();
    expect(mockWatchForSpeech).not.toHaveBeenCalled();
  });

  test('VoiceDetector maxFlatness rejects broadband noise while keeping low-volume tonal speech', () => {
    const detector = new VoiceDetector({
      minLevel: 0.025,
      aboveNoise: 3.2,
      voiceBand: 0.5,
      holdFrames: 2,
      maxFlatness: 0.6,
    });
    const loudSamples = new Uint8Array(1024);
    for (let i = 0; i < loudSamples.length; i += 1) {
      loudSamples[i] = i % 2 === 0 ? 133 : 123; // ~0.039 RMS
    }

    // Flat broadband spectrum (e.g., key clatter / static hiss across 300-3400 Hz)
    const flatSpectrum = new Uint8Array(512);
    for (let bin = 7; bin <= 72; bin += 1) flatSpectrum[bin] = 100;
    expect(detector.sample(loudSamples, flatSpectrum, 46.875).speaking).toBe(false);
    expect(detector.sample(loudSamples, flatSpectrum, 46.875).speaking).toBe(false);

    // Tonal harmonic spectrum (quiet human vowel formants)
    const tonalSpectrum = new Uint8Array(512);
    tonalSpectrum[12] = 180; // ~562 Hz
    tonalSpectrum[24] = 140; // ~1125 Hz
    expect(detector.sample(loudSamples, tonalSpectrum, 46.875).speaking).toBe(false);
    expect(detector.sample(loudSamples, tonalSpectrum, 46.875).speaking).toBe(true);
  });
});
