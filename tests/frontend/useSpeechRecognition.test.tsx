import { act, renderHook, waitFor } from '@testing-library/react';
import useSpeechRecognition from '../../src/hooks/useSpeechRecognition';

type ResultCallback = ((event: {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }>;
}) => void) | null;

class FakeSpeechRecognition {
  static latest: FakeSpeechRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  onresult: ResultCallback = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  startCount = 0;

  constructor() {
    FakeSpeechRecognition.latest = this;
  }

  start() {
    this.startCount += 1;
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }

  abort() {
    this.onend?.();
  }

  result(text: string) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: text, confidence: 1 } }],
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  FakeSpeechRecognition.latest = null;
  Object.defineProperty(window, 'webkitSpeechRecognition', {
    configurable: true,
    value: FakeSpeechRecognition,
  });
});

afterEach(() => {
  jest.useRealTimers();
  delete window.webkitSpeechRecognition;
});

test('restarts after a browser-ended session and keeps the complete answer until explicitly stopped', () => {
  const onResult = jest.fn();
  const { result } = renderHook(() => useSpeechRecognition());

  act(() => {
    expect(result.current.start(onResult)).toBe(true);
  });
  const recognition = FakeSpeechRecognition.latest!;
  expect(result.current.listening).toBe(true);

  act(() => {
    recognition.result('Application Programming Interface');
    recognition.onend?.();
    jest.advanceTimersByTime(150);
  });
  expect(recognition.startCount).toBe(2);
  expect(result.current.listening).toBe(true);

  act(() => {
    recognition.result('connects software systems');
    result.current.stop();
  });

  expect(onResult).toHaveBeenLastCalledWith(
    'Application Programming Interface connects software systems',
    true,
  );
  expect(result.current.listening).toBe(false);
});

test('multilingual speech is preserved only when the caller opts in', () => {
  const onResult = jest.fn();
  const { result } = renderHook(() => useSpeechRecognition('ta-IN'));

  act(() => {
    expect(result.current.start(onResult, { allowNonEnglish: true })).toBe(true);
  });
  const recognition = FakeSpeechRecognition.latest!;
  expect(recognition.lang).toBe('ta-IN');
  act(() => {
    recognition.result('என் பெயர் கிருத்திகா. I studied Computer Science.');
    result.current.stop();
  });

  expect(onResult).toHaveBeenLastCalledWith('என் பெயர் கிருத்திகா. I studied Computer Science.', true);
});

test('other sections still reject non-English browser recognition by default', () => {
  const onResult = jest.fn();
  const { result } = renderHook(() => useSpeechRecognition('en-US'));

  act(() => { result.current.start(onResult); });
  const recognition = FakeSpeechRecognition.latest!;
  act(() => {
    recognition.result('என் பெயர் கிருத்திகா.');
    result.current.stop();
  });

  expect(onResult).toHaveBeenLastCalledWith('', true);
});

test('browser microphone permission and recognition errors remain visible', () => {
  const { result } = renderHook(() => useSpeechRecognition('en-US'));
  act(() => { result.current.start(jest.fn()); });
  act(() => { FakeSpeechRecognition.latest!.onerror?.({ error: 'not-allowed' }); });
  expect(result.current.error).toBe('Microphone permission was denied.');
});

test('recording-mode permission denial leaves the typed-response fallback available', async () => {
  const previousMediaRecorder = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
  const previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: class {} });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: jest.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) },
  });
  const { result } = renderHook(() => useSpeechRecognition('ta-IN', jest.fn(), jest.fn(), true));

  act(() => { expect(result.current.start(jest.fn(), { allowNonEnglish: true })).toBe(true); });
  await waitFor(() => expect(result.current.error).toContain('Microphone permission was denied'));

  if (previousMediaRecorder) Object.defineProperty(window, 'MediaRecorder', previousMediaRecorder);
  else delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices);
  else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
});

test('finalFromPreview keeps listening during active speech past 2.5s after preview arrival and submits only after actual silence', async () => {
  jest.useFakeTimers();
  const previousMediaRecorder = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
  const previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');
  const previousRaf = window.requestAnimationFrame;
  const previousCancelRaf = window.cancelAnimationFrame;

  let speakingNow = true;
  let nowMs = 0;
  const perfSpy = jest.spyOn(performance, 'now').mockImplementation(() => nowMs);

  class FakeMediaRecorder {
    state: 'inactive' | 'recording' = 'inactive';
    mimeType = 'audio/webm';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    private listeners = new Map<string, Array<() => void>>();
    addEventListener(type: string, cb: () => void) {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
    }
    start() {
      this.state = 'recording';
      this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
    }
    stop() {
      this.state = 'inactive';
      (this.listeners.get('stop') ?? []).forEach((cb) => cb());
    }
  }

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
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = speakingNow ? Math.round(128 + 40 * Math.sin(i / 3)) : 128;
        }
      },
      getByteFrequencyData: (arr: Uint8Array) => {
        const binHz = 48000 / 1024;
        for (let i = 0; i < arr.length; i += 1) {
          const hz = i * binHz;
          arr[i] = speakingNow && hz >= 300 && hz <= 3400 ? 200 : 0;
        }
      },
    }));
  }

  let rafQueue: FrameRequestCallback[] = [];
  window.requestAnimationFrame = (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  };
  window.cancelAnimationFrame = () => { rafQueue = []; };

  Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
  Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: jest.fn().mockResolvedValue({
        getTracks: () => [{ stop: jest.fn() }],
      }),
    },
  });

  const onResult = jest.fn();
  const preview = jest.fn().mockResolvedValue('So yes I have a question');
  const transcribe = jest.fn().mockResolvedValue('So yes I have a question about Python features');
  const { result } = renderHook(() => useSpeechRecognition('en-US', transcribe, preview, true));

  await act(async () => {
    result.current.start(onResult, { autoStopOnSilence: true, silenceMs: 5_000, requireSpeech: true, finalFromPreview: true });
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });

  const tickMeasure = (msDelta: number) => {
    nowMs += msDelta;
    const pending = [...rafQueue];
    rafQueue = [];
    pending.forEach((cb) => cb(nowMs));
  };

  // Speak for 3.5s so preview fires and returns while candidate is still speaking
  for (let t = 0; t < 14; t += 1) {
    act(() => { tickMeasure(250); });
    if (t === 12) {
      await act(async () => {
        jest.advanceTimersByTime(3_000);
        await Promise.resolve();
      });
    }
  }
  // Continue speaking for another 3s (>2.5s) after preview arrival: must NOT finalize
  for (let t = 0; t < 12; t += 1) {
    act(() => { tickMeasure(250); });
  }
  expect(onResult.mock.calls.filter(([, final]) => final === true)).toHaveLength(0);

  // Now stop speaking for 2.5s: still must NOT submit (threshold is 5000ms)
  speakingNow = false;
  for (let t = 0; t < 10; t += 1) {
    act(() => { tickMeasure(250); });
  }
  expect(onResult.mock.calls.filter(([, final]) => final === true)).toHaveLength(0);

  // Reach 5000ms of silence -> finalizes exactly once
  for (let t = 0; t < 11; t += 1) {
    await act(async () => {
      tickMeasure(250);
      await Promise.resolve();
    });
  }
  jest.useRealTimers();
  await waitFor(() => expect(onResult.mock.calls.filter(([, final]) => final === true)).toHaveLength(1));

  perfSpy.mockRestore();
  window.requestAnimationFrame = previousRaf;
  window.cancelAnimationFrame = previousCancelRaf;
  if (previousMediaRecorder) Object.defineProperty(window, 'MediaRecorder', previousMediaRecorder);
  else delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext);
  else delete (window as unknown as { AudioContext?: unknown }).AudioContext;
  if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices);
  else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
});
