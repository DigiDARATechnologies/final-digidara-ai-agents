import { VoiceDetector, watchForSpeech } from '../../src/lib/voiceActivity';

const BIN_HZ = 48000 / 1024; // about 47 Hz per bin
const BINS = 512;

/** A frame of a given loudness (0-1). */
function wave(level: number): Uint8Array {
  return Uint8Array.from({ length: 1024 }, (_, i) => Math.round(128 + 127 * level * Math.SQRT2 * Math.sin(i / 3)));
}

/** A spectrum with its energy between two frequencies. */
function spectrum(lowHz: number, highHz: number): Uint8Array {
  return Uint8Array.from({ length: BINS }, (_, bin) => (bin * BIN_HZ >= lowHz && bin * BIN_HZ <= highHz ? 200 : 5));
}

const FAN = spectrum(80, 280);        // a fan or AC hum: low frequencies only
const VOICE = spectrum(300, 3400);    // speech: the voice band

test('a steady fan is never taken for speech, however long it runs', () => {
  const detector = new VoiceDetector();
  const heard = Array.from({ length: 600 }, () => detector.sample(wave(0.08), FAN, BIN_HZ).speaking);
  expect(heard.some(Boolean)).toBe(false);
});

test('a voice over the fan is speech', () => {
  const detector = new VoiceDetector();
  for (let i = 0; i < 300; i += 1) detector.sample(wave(0.03), FAN, BIN_HZ);
  const heard = Array.from({ length: 5 }, () => detector.sample(wave(0.2), VOICE, BIN_HZ).speaking);
  expect(heard.at(-1)).toBe(true);
});

test('a single loud click is not speech; a few frames of voice are', () => {
  const detector = new VoiceDetector();
  for (let i = 0; i < 50; i += 1) detector.sample(wave(0.005), FAN, BIN_HZ);
  expect(detector.sample(wave(0.3), VOICE, BIN_HZ).speaking).toBe(false);
  expect(detector.sample(wave(0.005), FAN, BIN_HZ).speaking).toBe(false);
  detector.sample(wave(0.2), VOICE, BIN_HZ);
  detector.sample(wave(0.2), VOICE, BIN_HZ);
  expect(detector.sample(wave(0.2), VOICE, BIN_HZ).speaking).toBe(true);
});

test('a noisy room raises the bar: talking quietly at the noise level is not enough', () => {
  const detector = new VoiceDetector();
  // Steady broadband noise (traffic) with voice-band content too.
  for (let i = 0; i < 600; i += 1) detector.sample(wave(0.05), spectrum(80, 8000), BIN_HZ);
  expect(detector.noiseFloor).toBeGreaterThan(0.03);
  const quiet = Array.from({ length: 5 }, () => detector.sample(wave(0.06), VOICE, BIN_HZ).speaking);
  expect(quiet.some(Boolean)).toBe(false);
  const clear = Array.from({ length: 5 }, () => detector.sample(wave(0.25), VOICE, BIN_HZ).speaking);
  expect(clear.at(-1)).toBe(true);
});

test('watchForSpeech tolerates brief natural syllable gaps while ignoring steady fan noise', async () => {
  jest.useFakeTimers();
  const perfSpy = jest.spyOn(performance, 'now').mockImplementation(() => Date.now());
  const previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');
  const previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

  let frameIndex = 0;
  // Pattern: 5 voiced frames (100ms), 1 silent syllable gap (20ms), 8 voiced frames (160ms) -> total >240ms
  const voicedPattern = [true, true, true, true, true, false, true, true, true, true, true, true, true, true, true];
  let mode: 'fan' | 'speech_with_gap' = 'fan';

  class FakeAudioContext {
    state = 'running';
    sampleRate = 48000;
    resume = jest.fn().mockResolvedValue(undefined);
    close = jest.fn().mockResolvedValue(undefined);
    createMediaStreamSource = jest.fn(() => ({ connect: jest.fn() }));
    createAnalyser = jest.fn(() => ({
      fftSize: 1024,
      frequencyBinCount: 512,
      context: { sampleRate: 48000 },
      getByteTimeDomainData: (arr: Uint8Array) => {
        const idx = frameIndex++;
        const isSpeech = mode === 'speech_with_gap' && voicedPattern[Math.min(idx, voicedPattern.length - 1)];
        const level = mode === 'fan' ? 0.08 : isSpeech ? 0.25 : 0.002;
        arr.set(wave(level));
      },
      getByteFrequencyData: (arr: Uint8Array) => {
        arr.set(mode === 'fan' ? FAN : VOICE);
      },
    }));
  }

  Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn() }] }) },
  });

  const onSpeech = jest.fn();
  const stopFan = watchForSpeech(onSpeech, 240, { minLevel: 0.032, aboveNoise: 2.8, voiceBand: 0.45, holdFrames: 2, graceMs: 0, gapGraceMs: 80 });
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  jest.advanceTimersByTime(600);
  expect(onSpeech).not.toHaveBeenCalled();
  stopFan();

  mode = 'speech_with_gap';
  frameIndex = 0;
  const stopSpeech = watchForSpeech(onSpeech, 240, { minLevel: 0.032, aboveNoise: 2.8, voiceBand: 0.45, holdFrames: 2, graceMs: 0, gapGraceMs: 80 });
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  jest.advanceTimersByTime(400);
  expect(onSpeech).toHaveBeenCalledTimes(1);
  stopSpeech();

  perfSpy.mockRestore();
  jest.useRealTimers();
  if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext);
  else delete (window as unknown as { AudioContext?: unknown }).AudioContext;
  if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices);
  else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
});
