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
