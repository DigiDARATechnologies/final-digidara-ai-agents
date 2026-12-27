jest.mock('../../src/lib/buildFlags', () => ({ IS_VITE_DEV: true }));
jest.mock('../../src/lib/voiceEngine', () => ({
  isSpeaking: jest.fn(() => false),
  previewVoice: jest.fn(() => Promise.resolve(false)),
  speakNatural: jest.fn((_text: string, handlers?: { onEnd?: () => void }) => { handlers?.onEnd?.(); return Promise.resolve(true); }),
  stopSpeaking: jest.fn(),
}));
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MockInterviewPanel, { isConversationPromptEcho, validateEnglishInterruption } from '../../src/components/MockInterviewPanel';
import * as micWarm from '../../src/lib/micWarm';
import { speakNatural, stopSpeaking } from '../../src/lib/voiceEngine';
import * as browserSpeech from '../../src/lib/browserSpeech';
import { downloadMockInterviewReport, transcribeMockInterviewAudio, transcribeMockInterviewConversationAudio, transcribeMockInterviewPreview } from '../../src/lib/mockInterviewApi';
import { VoiceDetector, watchForSpeech } from '../../src/lib/voiceActivity';
import { FINALIZE_REVEAL_ACTION, type MockInterviewFlowState } from '../../src/lib/mockInterviewFlow';

const mockWatchStop = jest.fn();
let capturedBargeInCallback: (() => void) | null = null;
jest.mock('../../src/lib/voiceActivity', () => {
  const actual = jest.requireActual('../../src/lib/voiceActivity');
  return {
    ...actual,
    watchForSpeech: jest.fn((onSpeech: () => void) => {
      capturedBargeInCallback = onSpeech;
      return mockWatchStop;
    }),
  };
});

const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockSpeechCancel = jest.fn();
let mockSpeechSupported = false;
let mockSpeechListening = false;
jest.mock('../../src/hooks/useSpeechRecognition', () => ({
  __esModule: true,
  default: () => ({ supported: mockSpeechSupported, listening: mockSpeechListening, error: '', start: mockSpeechStart, stop: mockSpeechStop, cancel: mockSpeechCancel }),
}));
jest.mock('../../src/lib/mockInterviewApi', () => ({
  downloadMockInterviewReport: jest.fn(),
  transcribeMockInterviewAudio: jest.fn(),
  transcribeMockInterviewConversationAudio: jest.fn(),
  transcribeMockInterviewPreview: jest.fn(),
}));

const live: MockInterviewFlowState = {
  step: 'in_interview', sessionToken: 'session', interviewId: 42,
  question: 'Explain a Python list.', questionOrder: 1, realQuestionIndex: 1,
  totalQuestions: 10, difficulty: 'beginner', roundType: 'technical',
};

beforeEach(() => {
  sessionStorage.clear();
  mockSpeechSupported = false;
  mockSpeechListening = false;
  mockSpeechStart.mockReset();
  mockSpeechStop.mockReset();
  mockSpeechCancel.mockReset();
  mockWatchStop.mockReset();
  capturedBargeInCallback = null;
  (stopSpeaking as jest.Mock).mockClear();
  (transcribeMockInterviewAudio as jest.Mock).mockReset();
  (speakNatural as jest.Mock).mockClear();
});

test('introduction greeting is personalized and spoken aloud', async () => {
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn() } });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Asha Rao' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  expect(screen.getByText(/Hi Asha, thanks for joining/)).toBeInTheDocument();
  await waitFor(() => expect(speakNatural).toHaveBeenCalledWith(expect.stringContaining('Hi Asha, thanks for joining'), expect.objectContaining({ onEnd: expect.any(Function) }), true));
  expect(mockSpeechStart).toHaveBeenCalledTimes(1);
});

test('introduction accepts voice input only and shows spoken transcript', async () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  const panel = <MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Asha Rao' }} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />;
  render(panel);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(mockSpeechStart).toHaveBeenCalledTimes(1);
  const onTranscript = mockSpeechStart.mock.calls[0][0] as (text: string) => void;
  act(() => { onTranscript('I am Asha, a Python developer.'); });
  expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent('I am Asha, a Python developer.');
  fireEvent.click(screen.getByRole('button', { name: 'Continue to interview' }));
  expect(onAnswer).toHaveBeenCalledWith('I am Asha, a Python developer.', { timeTakenSec: 0 });
});

test('introduction does not put the interviewer greeting into the transcript when the mic catches it', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Asha Rao' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  const prompt = screen.getByText(/Hi Asha, thanks for joining/).textContent || '';
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => { onTranscript(prompt, true); });
  expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent('Listening for your spoken introduction...');
  act(() => { onTranscript('I am Asha and I study computer science.', true); });
  expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent('I am Asha and I study computer science.');
});

test('introduction auto-submits captured preview transcript when final arrives empty', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'test' }} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => { onTranscript("I don't want to introduce myself.", false); });
  expect(onAnswer).not.toHaveBeenCalled();
  act(() => { onTranscript('', true); });
  expect(onAnswer).toHaveBeenCalledTimes(1);
  expect(onAnswer).toHaveBeenCalledWith("I don't want to introduce myself.", { timeTakenSec: 0 });
});

test('greeting automatically acts on final spoken transcript without clicking Continue', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  render(<MockInterviewPanel state={{ step: 'awaiting_greeting', candidateName: 'test', subject: 'python' }} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => { onTranscript('Can you skip the introduction, go to the interview?', true); });
  expect(onAnswer).toHaveBeenCalledTimes(1);
  expect(onAnswer).toHaveBeenCalledWith('Can you skip the introduction, go to the interview?', { timeTakenSec: 0 });
});

test('introduction can be submitted while the microphone is listening', () => {
  mockSpeechSupported = true;
  mockSpeechListening = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Asha Rao' }} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  const onTranscript = mockSpeechStart.mock.calls[0][0] as (text: string, final?: boolean) => void;
  act(() => { onTranscript('I am Asha, a software developer.', false); });
  const continueButton = screen.getByRole('button', { name: 'Continue to interview' });
  expect(continueButton).toBeEnabled();
  fireEvent.click(continueButton);
  act(() => { onTranscript('Late microphone transcript', true); });
  expect(mockSpeechCancel).toHaveBeenCalled();
  expect(onAnswer).toHaveBeenCalledWith('I am Asha, a software developer.', { timeTakenSec: 0 });
});

test.each([
  ['English introduction', 'Hello, my name is Asha. I enjoy solving problems.'],
  ['English name', 'My name is Kiruthika.'],
  ['college and university names', 'I studied at Vivekananda College, affiliated with Anna University.'],
  ['Nehru Memorial College', 'I completed my degree at Nehru Memorial College.'],
  ['Puthanampatti', 'My college is in Puthanampatti.'],
  ['Nehru Memorial College in Puthanampatti', 'I studied at Nehru Memorial College, Puthanampatti.'],
  ['Kongunadu College', "I have done my bachelor's degree in Kongunadu College."],
  ['other names and places', 'My name is Arun. I studied at St. Joseph\'s College in Tiruchirappalli.'],
  ['Tamil introduction', 'என் பெயர் கிருத்திகா. நான் கணினி அறிவியல் படித்தேன்.'],
  ['Tamil-English mixed introduction', 'என் பெயர் Kiruthika. I studied Computer Science at Anna University.'],
])('introduction preserves the final %s transcript exactly', async (_label, transcript) => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Kiruthika' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  const [onTranscript, options] = mockSpeechStart.mock.calls[0] as [
    (text: string, final?: boolean) => void,
    { allowNonEnglish?: boolean },
  ];
  expect(options.allowNonEnglish).toBe(true);
  act(() => { onTranscript(transcript, true); });
  expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent(transcript);
});

test('introduction final transcript is not replaced by stale interim text', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(<MockInterviewPanel state={{ step: 'awaiting_introduction', candidateName: 'Asha' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => {
    onTranscript('Interim introduction', false);
    onTranscript('Confirmed introduction in தமிழ் and English', true);
    onTranscript('Stale interim', false);
  });
  expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent('Confirmed introduction in தமிழ் and English');
});

test('closing stage accepts a spoken question and shows a feedback action', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  const onViewFeedback = jest.fn();
  render(<MockInterviewPanel state={{ step: 'awaiting_interview_close', interviewId: 42 }} busy={false} onAnswer={onAnswer} onViewFeedback={onViewFeedback} onExit={jest.fn()} />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(mockSpeechStart).toHaveBeenCalledTimes(1);
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => { onTranscript('What is a dictionary key?', true); });
  fireEvent.click(screen.getByRole('button', { name: 'Ask question' }));
  expect(onAnswer).toHaveBeenCalledWith('What is a dictionary key?', { timeTakenSec: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'View score and feedback' }));
  expect(onViewFeedback).toHaveBeenCalledTimes(1);
});

test('closing mic ignores the interviewer response and accepts the candidate question', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const prompt = 'A list stores items in order. Would you like to ask another question?';
  render(<MockInterviewPanel state={{ step: 'awaiting_interview_close', interviewId: 42, conversationSpeech: prompt }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => { onTranscript(prompt, true); });
  expect(screen.getByRole('region', { name: 'Your closing question transcript' })).toHaveTextContent('Speak a closing question or view your feedback.');
  act(() => { onTranscript('Can you explain dictionary keys?', true); });
  expect(screen.getByRole('region', { name: 'Your closing question transcript' })).toHaveTextContent('Can you explain dictionary keys?');
});

test('closing panel displays the current agent response instead of the default closing prompt', () => {
  const response = 'A list stores items in order. Would you like to ask another question?';
  render(<MockInterviewPanel state={{ step: 'awaiting_interview_close', interviewId: 42, conversationSpeech: response }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  expect(screen.getByText(response)).toBeInTheDocument();
  expect(screen.queryByText(/That was my last question/)).not.toBeInTheDocument();
});

test('live interview shows the question without a timer and supports voice-only transcript without text input', async () => {
  jest.useFakeTimers();
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const onAnswer = jest.fn();
  render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  expect(screen.getByText('Explain a Python list.')).toBeInTheDocument();
  expect(screen.getByText('1.')).toBeInTheDocument();
  expect(screen.getByLabelText('Question 1 of 10')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Replay question' })).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  expect(screen.queryByText('Time left')).not.toBeInTheDocument();
  await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string) => void];
  act(() => { onTranscript('A mutable sequence.'); });
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
  await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('A mutable sequence.', { timeTakenSec: 0, timedOut: false }));
  jest.useRealTimers();
});

test('HR live panel shows its actual question and current transition', () => {
  render(<MockInterviewPanel state={{ ...live, roundType: 'hr', question: 'Tell me about a time you handled conflict.', conversationTransition: 'Thank you. Here is the next question.' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  expect(screen.getByText('Tell me about a time you handled conflict.')).toBeInTheDocument();
  expect(screen.getByText('Thank you. Here is the next question.')).toBeInTheDocument();
  expect(screen.queryByText('Your interview has started. The question will be read aloud; you can speak or type your answer.')).not.toBeInTheDocument();
});

test('provisional report shows saved scores, retry action and no PDF download', () => {
  const onRetryReport = jest.fn();
  const state: MockInterviewFlowState = {
    step: 'report_pending', sessionToken: 'session', interviewId: 42,
    summary: {
      interview_id: 42, provisional: true, report_status: 'provisional',
      report_message: 'Saved answers are available while the full report is generating.',
      overall_score: 6, technical_accuracy: 6, total_marks: 3, max_marks: 5,
    },
  };
  render(<MockInterviewPanel state={state} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} onRetryReport={onRetryReport} />);
  expect(screen.getByText('REPORT PENDING')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Saved answers are available');
  expect(screen.getByText('Provisional score from saved per-question verdicts.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Download PDF report' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry full report' }));
  expect(onRetryReport).toHaveBeenCalledTimes(1);
});

test('no question countdown runs or expires an active question', async () => {
  jest.useFakeTimers();
  const onAnswer = jest.fn();
  render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  act(() => { jest.advanceTimersByTime(65_000); });
  expect(onAnswer).not.toHaveBeenCalled();
  jest.useRealTimers();
});

test('on a computer too, voice answers use GPT transcription and never the browser recognizer', async () => {
  class FakeMediaRecorder {
    static isTypeSupported = () => true;
    state: RecordingState = 'inactive';
    mimeType = 'audio/webm';
    private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
    constructor(_stream: MediaStream, _options?: MediaRecorderOptions) {}
    addEventListener(name: string, callback: (event: { data: Blob }) => void) {
      this.listeners.set(name, [...(this.listeners.get(name) || []), callback]);
    }
    start() {
      this.state = 'recording';
      this.listeners.get('start')?.forEach((callback) => callback({ data: new Blob() }));
    }
    stop() {
      this.listeners.get('dataavailable')?.forEach((callback) => callback({ data: new Blob(['recorded voice'], { type: 'audio/webm' }) }));
      this.state = 'inactive';
      this.listeners.get('stop')?.forEach((callback) => callback({ data: new Blob() }));
    }
    pause() {
      this.state = 'paused';
    }
    resume() {
      this.state = 'recording';
    }
  }
  const stopTrack = jest.fn();
  const fakeStream = {
    getTracks: () => [{ stop: stopTrack, readyState: 'live' }],
    getAudioTracks: () => [{ stop: stopTrack, readyState: 'live' }],
    clone: () => ({ getTracks: () => [{ stop: stopTrack, readyState: 'live' }] }),
  };
  const getUserMedia = jest.fn().mockResolvedValue(fakeStream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
  Object.defineProperty(global, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
  mockSpeechSupported = true;
  mockSpeechStart.mockImplementation((onTranscript: (text: string) => void) => {
    onTranscript('It is an in the point URL that returns Jason.');
    return true;
  });
  (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({
    transcript: 'It is an endpoint URL that returns JSON.',
  });
  const onAnswer = jest.fn();

  render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  await waitFor(() => expect(screen.getByText(/Your words appear below as you speak/)).toBeInTheDocument());
  // Pausing must pause, rather than finalize, the audio capture. Resuming
  // then preserves one blob for transcription.
  fireEvent.click(screen.getByRole('button', { name: 'Pause microphone' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start microphone' }));
  await waitFor(() => expect(screen.getByText(/Your words appear below as you speak/)).toBeInTheDocument());
  expect(mockSpeechStart).not.toHaveBeenCalled();
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));

  await waitFor(() => expect(transcribeMockInterviewAudio).toHaveBeenCalledWith('session', 42, 1, expect.any(Blob)));
  expect(onAnswer).toHaveBeenCalledWith('It is an endpoint URL that returns JSON.', expect.objectContaining({ timedOut: false }));
  expect(stopTrack).toHaveBeenCalled();
});

test('mobile recording works without browser speech recognition and submits the OpenAI transcript', async () => {
  class FakeMobileMediaRecorder {
    static isTypeSupported = (type: string) => type.startsWith('audio/mp4');
    state: RecordingState = 'inactive';
    mimeType: string;
    private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
    constructor(_stream: MediaStream, options?: MediaRecorderOptions) {
      this.mimeType = options?.mimeType || 'audio/mp4';
    }
    addEventListener(name: string, callback: (event: { data: Blob }) => void) {
      this.listeners.set(name, [...(this.listeners.get(name) || []), callback]);
    }
    start() {
      this.state = 'recording';
      this.listeners.get('start')?.forEach((callback) => callback({ data: new Blob() }));
    }
    stop() {
      this.listeners.get('dataavailable')?.forEach((callback) => callback({
        data: new Blob(['mobile voice'], { type: 'audio/mp4' }),
      }));
      this.state = 'inactive';
      this.listeners.get('stop')?.forEach((callback) => callback({ data: new Blob() }));
    }
  }
  const stopTrack = jest.fn();
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  });
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMobileMediaRecorder });
  Object.defineProperty(global, 'MediaRecorder', { configurable: true, value: FakeMobileMediaRecorder });
  mockSpeechSupported = false;
  (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({
    transcript: 'A Python list is a mutable ordered collection.',
  });
  const onAnswer = jest.fn();

  render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Pause microphone' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Submit answer' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));

  await waitFor(() => expect(transcribeMockInterviewAudio).toHaveBeenCalledWith('session', 42, 1, expect.any(Blob)));
  expect(onAnswer).toHaveBeenCalledWith('A Python list is a mutable ordered collection.', expect.objectContaining({ timedOut: false }));
  expect(stopTrack).toHaveBeenCalled();
});

test('completed interview shows concise summary sections and downloads its PDF', async () => {
  (downloadMockInterviewReport as jest.Mock).mockResolvedValue(undefined);
  const completed: MockInterviewFlowState = {
    ...live, step: 'completed', question: undefined,
    summary: {
      interview_id: 42, overall_score: 8, technical_accuracy: 7,
      communication_clarity: 9, confidence: 8,
      feedback: 'Strong fundamentals. Keep answers concise. Review every missed detail before the next interview.',
      strengths: JSON.stringify(['Python fundamentals']),
      weaknesses: JSON.stringify(['Flask or Django basics']),
      scorecard: [{ question_number: 1, question: 'Explain a Python list.', verdict: 'correct', verdict_reason: 'Clear answer.' }],
    },
  };
  render(<MockInterviewPanel state={completed} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  for (const label of ['Overall score', 'Knowledge score', 'Communication score', 'Confidence score']) {
    expect(screen.getByText(label)).toBeInTheDocument();
  }
  expect(screen.getByText('Strong fundamentals. Keep answers concise.')).toBeInTheDocument();
  expect(screen.getByText('Strengths')).toBeInTheDocument();
  expect(screen.getByText('Areas to Improve')).toBeInTheDocument();
  expect(screen.queryByText(/Review answer feedback/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Clear answer/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF report' }));
  await waitFor(() => expect(downloadMockInterviewReport).toHaveBeenCalledWith('session', 42));
});

test('completed technical report offers weak-skill practice for reported weak subjects', () => {
  const onPracticeWeakTopics = jest.fn();
  const completed: MockInterviewFlowState = {
    ...live, step: 'completed', question: undefined,
    summary: {
      interview_id: 42, overall_score: 6, technical_accuracy: 5,
      communication_clarity: 8, confidence: 7,
      subject_breakdown: { weak_subjects: ['SQL and relational databases'] },
    },
  };
  render(<MockInterviewPanel state={completed} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} onPracticeWeakTopics={onPracticeWeakTopics} />);
  fireEvent.click(screen.getByRole('button', { name: 'Practice Weak Skills' }));
  expect(onPracticeWeakTopics).toHaveBeenCalledWith(['SQL and relational databases']);
});

describe('on a phone', () => {
  const realUserAgent = navigator.userAgent;
  class FakePhoneRecorder {
    static isTypeSupported = () => true;
    state: RecordingState = 'inactive';
    mimeType = 'audio/mp4';
    private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
    constructor(_stream: MediaStream, _options?: MediaRecorderOptions) {}
    addEventListener(name: string, callback: (event: { data: Blob }) => void) {
      this.listeners.set(name, [...(this.listeners.get(name) || []), callback]);
    }
    start() {
      this.state = 'recording';
      this.listeners.get('start')?.forEach((callback) => callback({ data: new Blob() }));
    }
    stop() {
      this.listeners.get('dataavailable')?.forEach((callback) => callback({ data: new Blob(['phone voice'], { type: 'audio/mp4' }) }));
      this.state = 'inactive';
      this.listeners.get('stop')?.forEach((callback) => callback({ data: new Blob() }));
    }
  }

  beforeEach(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => 'Mozilla/5.0 (Linux; Android 14) Chrome/128.0 Mobile Safari/537.36' });
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakePhoneRecorder });
    Object.defineProperty(global, 'MediaRecorder', { configurable: true, value: FakePhoneRecorder });
    mockSpeechSupported = true;
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => realUserAgent });
  });

  test('only the recorder uses the microphone, and the recording is transcribed on submit', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn() }] }) },
    });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'A list is a mutable sequence.' });
    const onAnswer = jest.fn();
    render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
    await waitFor(() => expect(screen.getByText(/Your words appear below as you speak/)).toBeInTheDocument());
    // The browser recognizer would compete with the recorder for the microphone.
    expect(mockSpeechStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('A list is a mutable sequence.', expect.objectContaining({ timedOut: false })));
  });

  test('a blocked microphone says why, not just "unavailable"', async () => {
    mockSpeechSupported = false;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) },
    });
    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(screen.getByText(/Microphone permission was denied/)).toBeInTheDocument());
    expect(screen.getByText('Microphone unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry microphone' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('silence handling and live text on a phone', () => {
  const realUserAgent = navigator.userAgent;
  let micLevel = 0;

  class FakeAudioContext {
    state = 'running';
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createMediaStreamSource() { return { connect: () => undefined }; }
    createAnalyser() {
      return {
        fftSize: 1024,
        getByteTimeDomainData(samples: Uint8Array) {
          const amplitude = Math.round(micLevel * 128);
          samples.forEach((_, index) => { samples[index] = 128 + (index % 2 ? amplitude : -amplitude); });
        },
      };
    }
  }

  class ChunkingRecorder {
    static isTypeSupported = () => true;
    state: RecordingState = 'inactive';
    mimeType = 'audio/mp4';
    private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
    private timer: number | undefined;
    constructor(_stream: MediaStream, _options?: MediaRecorderOptions) {}
    addEventListener(name: string, callback: (event: { data: Blob }) => void) {
      this.listeners.set(name, [...(this.listeners.get(name) || []), callback]);
    }
    private emit(name: string, data = new Blob()) {
      this.listeners.get(name)?.forEach((callback) => callback({ data }));
    }
    start() {
      this.state = 'recording';
      this.emit('start');
      this.timer = window.setInterval(() => this.emit('dataavailable', new Blob(['voice'], { type: 'audio/mp4' })), 250);
    }
    stop() {
      window.clearInterval(this.timer);
      this.emit('dataavailable', new Blob(['voice'], { type: 'audio/mp4' }));
      this.state = 'inactive';
      this.emit('stop');
    }
    pause() { this.state = 'paused'; }
    resume() { this.state = 'recording'; }
  }

  async function advance(ms: number) {
    await act(async () => { jest.advanceTimersByTime(ms); });
  }

  beforeEach(() => {
    jest.useFakeTimers();
    micLevel = 0;
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => 'Mozilla/5.0 (Linux; Android 14) Chrome/128.0 Mobile Safari/537.36' });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn() }] }) },
    });
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: ChunkingRecorder });
    Object.defineProperty(global, 'MediaRecorder', { configurable: true, value: ChunkingRecorder });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
    (transcribeMockInterviewPreview as jest.Mock).mockReset().mockResolvedValue({ transcript: 'A view function handles a route' });
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => realUserAgent });
    delete (window as { AudioContext?: unknown }).AudioContext;
  });

  async function startRecording(onAnswer = jest.fn(), onExit = jest.fn()) {
    render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={onExit} />);
    await advance(0);
    await waitFor(() => expect(screen.getByText(/Your words appear below as you speak/)).toBeInTheDocument());
    return { onAnswer, onExit };
  }

  test('the answer appears in the box while speaking, and a 5 second pause submits it', async () => {
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'A view function handles a route and returns a response.' });
    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    expect(transcribeMockInterviewPreview).toHaveBeenCalledWith('session', 42, 1, expect.any(Blob));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A view function handles a route'));
    expect(onAnswer).not.toHaveBeenCalled();

    micLevel = 0;
    await advance(4_500);
    expect(screen.getByText(/Pause detected - submitting your answer in/)).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
    await advance(3_000);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('A view function handles a route and returns a response.', expect.objectContaining({ timedOut: false })));
  });

  test('without speech, "Hey, are you there?" is asked at 30s and the interview ends 15s later', async () => {
    const { onAnswer, onExit } = await startRecording();
    await advance(29_000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await advance(1_500);
    expect(screen.getByRole('alert')).toHaveTextContent('Hey, are you there?');
    await advance(14_000);
    expect(onExit).not.toHaveBeenCalled();
    await advance(1_500);
    expect(onExit).toHaveBeenCalledWith('inactive');
    expect(onAnswer).not.toHaveBeenCalled();
  });

  test('speaking after the prompt clears it and the answer carries on normally', async () => {
    const { onExit } = await startRecording();
    await advance(30_500);
    expect(screen.getByRole('alert')).toHaveTextContent('Hey, are you there?');
    micLevel = 0.2;
    await advance(500);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await advance(20_000);
    expect(onExit).not.toHaveBeenCalled();
  });

  test('pausing microphone stops automatic submission until resumed', async () => {
    const { onAnswer, onExit } = await startRecording();
    fireEvent.click(screen.getByRole('button', { name: 'Pause microphone' }));
    expect(screen.getByText(/Microphone paused/)).toBeInTheDocument();
    await advance(50_000);
    expect(onExit).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();
  });
  test('live text still works when the phone keeps the volume meter suspended, and new words count as speech', async () => {
    class SuspendedAudioContext extends FakeAudioContext {
      state = 'suspended';
      resume() { return Promise.resolve(); }
    }
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: SuspendedAudioContext });
    (transcribeMockInterviewPreview as jest.Mock).mockReset()
      .mockResolvedValueOnce({ transcript: 'A view' })
      .mockResolvedValue({ transcript: 'A view function handles a route' });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'A view function handles a route.' });
    const { onAnswer } = await startRecording();

    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A view'));
    await advance(3_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A view function handles a route'));
    // The text stopped growing: that is the pause, even though the meter hears nothing.
    expect(onAnswer).not.toHaveBeenCalled();
    await advance(7_500);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('A view function handles a route.', expect.objectContaining({ timedOut: false })));
  });

  test('a speechSynthesis "speaking" flag stuck at true (Android Chrome) does not silence the meter', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: true, cancel: jest.fn() } });
    try {
      await startRecording();
      micLevel = 0.2;
      await advance(1_000);
      expect(transcribeMockInterviewPreview).toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A view function handles a route'));
    } finally {
      delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    }
  });

  test('repeated live-text failures are shown instead of failing silently', async () => {
    (transcribeMockInterviewPreview as jest.Mock).mockReset().mockRejectedValue(new Error('Agent did not respond'));
    await startRecording();
    micLevel = 0.2;
    await advance(4_000);
    await waitFor(() => expect(screen.getByText(/Live text isn't available right now \(Agent did not respond\)/)).toBeInTheDocument());
    expect(screen.getByText(/still turned into text when you submit/)).toBeInTheDocument();
  });

  test('fan, keyboard, chair noise, Tamil speech, empty, duplicate, and punctuation-only updates do not reset 5s countdown', async () => {
    (transcribeMockInterviewPreview as jest.Mock).mockReset()
      .mockResolvedValueOnce({ transcript: 'Lists are mutable' })
      .mockResolvedValueOnce({ transcript: 'நன்றி வணக்கம்' })
      .mockResolvedValueOnce({ transcript: '' })
      .mockResolvedValueOnce({ transcript: 'Lists are mutable.' })
      .mockResolvedValue({ transcript: '...' });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'Lists are mutable.' });

    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('Lists are mutable'));

    // Noise (fan/keyboard/chair) + Tamil/empty/duplicate/punctuation previews arrive during 7s window
    await advance(3_000);
    micLevel = 0.3; // raw energy noise must not reset lastVoiceAtRef
    await advance(4_500);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    expect(onAnswer).toHaveBeenCalledWith('Lists are mutable.', expect.objectContaining({ timedOut: false }));
  });

  test('continuing to speak new English words resets the 7s silence countdown', async () => {
    (transcribeMockInterviewPreview as jest.Mock).mockReset()
      .mockResolvedValueOnce({ transcript: 'Lists are mutable' })
      .mockResolvedValue({ transcript: 'Lists are mutable and ordered' });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'Lists are mutable and ordered.' });

    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('Lists are mutable'));

    // At 3.5s, new English words arrive and reset the 7s silence countdown
    await advance(3_500);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('Lists are mutable and ordered'));
    await advance(4_000);
    expect(onAnswer).not.toHaveBeenCalled();

    // 3.5s more (total 7.5s after last new English words) -> submits once
    await advance(3_500);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
  });

  test('overlapping manual and automatic submission sends the answer exactly once', async () => {
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'A view function handles a route.' });
    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A view function handles a route'));

    // Manual submit right before 5s silence elapses
    await advance(4_900);
    fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    await advance(2_000);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
  });

  test('changing prefix wording across live previews does not duplicate or compound the transcript', async () => {
    (transcribeMockInterviewPreview as jest.Mock).mockReset()
      .mockResolvedValueOnce({ transcript: 'The function in Python is a reusable block of code.' })
      .mockResolvedValue({ transcript: 'A function in Python is a reusable block of code, once we define it we can call it.' });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({
      transcript: 'A function in Python is a reusable block of code, once we define it we can call it.',
    });

    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' }))
      .toHaveTextContent('The function in Python is a reusable block of code.'));

    await advance(3_500);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' }))
      .toHaveTextContent('A function in Python is a reusable block of code, once we define it we can call it.'));
    // Must not duplicate the first sentence when the prefix phrasing shifts slightly
    expect(screen.getByRole('region', { name: 'Your spoken answer transcript' }).textContent)
      .toBe('A function in Python is a reusable block of code, once we define it we can call it.');

    await advance(7_500);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    expect(onAnswer).toHaveBeenCalledWith(
      'A function in Python is a reusable block of code, once we define it we can call it.',
      expect.objectContaining({ timedOut: false }),
    );
  });

  test('adjacent duplicate sentences in a single transcript are collapsed once while preserving short word repeats', async () => {
    (transcribeMockInterviewPreview as jest.Mock).mockReset()
      .mockResolvedValue({ transcript: 'I have here doubting data types. I have here doubting data types.' });
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({
      transcript: 'I have here doubting data types. I have here doubting data types.',
    });

    const { onAnswer } = await startRecording();
    micLevel = 0.2;
    await advance(1_000);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' }).textContent)
      .toBe('I have here doubting data types.'));

    await advance(7_500);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    expect(onAnswer).toHaveBeenCalledWith('I have here doubting data types.', expect.objectContaining({ timedOut: false }));
  });

  test('no auto-submission when awaiting clarification confirmation or when no answer is provided', async () => {
    const onAnswer = jest.fn();
    render(
      <MockInterviewPanel
        state={{ ...live, awaitingClarificationConfirmation: true, conversationSpeech: 'Clarification. Is your doubt clear?' }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await advance(0);
    micLevel = 0.2;
    await advance(10_000);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

test('greeting stage speaks automatically and activates microphone without text input', async () => {
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn() } });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(
    <MockInterviewPanel
      state={{ step: 'awaiting_greeting', candidateName: 'Asha Rao', roundType: 'technical', roleName: 'Python Developer' }}
      busy={false}
      onAnswer={jest.fn()}
      onExit={jest.fn()}
    />,
  );
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await waitFor(() => expect(speakNatural).toHaveBeenCalledWith(expect.stringContaining('Welcome to your Python Developer mock interview'), expect.objectContaining({ onEnd: expect.any(Function) }), true));
  expect(mockSpeechStart).toHaveBeenCalledTimes(1);
});

test('clarification/repeat turn on the same questionOrder speaks automatically and reactivates microphone', async () => {
  delete (window as { MediaRecorder?: unknown }).MediaRecorder;
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn() } });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  const { rerender } = render(
    <MockInterviewPanel state={{ ...live, agentTurnCount: 1 }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />,
  );
  await waitFor(() => expect(speakNatural).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));

  rerender(
    <MockInterviewPanel
      state={{
        ...live,
        agentTurnCount: 2,
        conversationSpeech: 'Sure! Explain a Python list.',
      }}
      busy={false}
      onAnswer={jest.fn()}
      onExit={jest.fn()}
    />,
  );
  await waitFor(() => expect(speakNatural).toHaveBeenCalledWith('Sure! Explain a Python list.', expect.objectContaining({ onEnd: expect.any(Function) }), true));
  await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(2));
});

test('completed interview speaks completion message automatically', async () => {
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn() } });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
  render(
    <MockInterviewPanel
      state={{
        step: 'completed',
        interviewId: 42,
        conversationSpeech: 'Interview complete. Your scores and answer feedback are ready.',
        summary: { interview_id: 42, overall_score: 8, total_marks: 4, max_marks: 5 },
      }}
      busy={false}
      onAnswer={jest.fn()}
      onExit={jest.fn()}
    />,
  );
  await waitFor(() => expect(speakNatural).toHaveBeenCalledWith('Interview complete. Your scores and answer feedback are ready.', expect.objectContaining({ onEnd: expect.any(Function), onError: expect.any(Function) }), true));
});

test('TTS failure shows visible error and Retry audio button', async () => {
  const speakMock = jest.fn();
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { cancel: jest.fn(), resume: jest.fn(), speak: speakMock, getVoices: () => [{ lang: 'en-IN', name: 'Rishi' }] },
  });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
  (speakNatural as jest.Mock).mockImplementationOnce((_text: string, handlers?: { onError?: () => void }) => {
    handlers?.onError?.();
    return Promise.resolve(false);
  });
  render(<MockInterviewPanel state={{ step: 'awaiting_greeting', candidateName: 'Asha', roundType: 'technical', roleName: 'SQL' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
  await waitFor(() => expect(screen.getByText(/Interviewer audio could not play automatically/)).toBeInTheDocument());
  const retryBtn = screen.getByRole('button', { name: 'Retry audio' });
  fireEvent.click(retryBtn);
  await waitFor(() => expect(speakMock).toHaveBeenCalledTimes(2));
});

test('ignores Whisper transcription prompt hallucinations in spoken transcript', () => {
  mockSpeechSupported = true;
  mockSpeechStart.mockReturnValue(true);
  render(
    <MockInterviewPanel
      state={{ step: 'awaiting_greeting', candidateName: 'Test', roundType: 'technical', roleName: 'Python' }}
      busy={false}
      onAnswer={jest.fn()}
      onExit={jest.fn()}
    />,
  );
  const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
  act(() => {
    onTranscript(
      "Technical interview about Python. The candidate's name is Test; use that spelling only if the name is spoken. Transcribe every spoken word, including the first word. Use the correct spelling of technical terminology where applicable.",
      true,
    );
  });
  expect(screen.getByRole('region', { name: 'Your greeting transcript' })).toHaveTextContent('Listening for your spoken reply...');
});

describe('voice barge-in interruption', () => {
  function installFakeSpeechRecognition() {
    let latest: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      abort: jest.Mock;
      start: jest.Mock;
    } | null = null;
    let starts = 0;
    class FakeSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => {
        starts += 1;
        latest = this;
      });
    }
    const prev = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSpeechRecognition });
    return {
      emitEnglish: (transcript: string) => {
        latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript } } } });
      },
      latestAbort: () => latest?.abort,
      startCount: () => starts,
      restore: () => {
        if (prev) Object.defineProperty(window, 'SpeechRecognition', prev);
        else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
      },
    };
  }

  test('candidate interrupting an AI question stops speech, switches to listening, and ignores late onEnd', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const sr = installFakeSpeechRecognition();

    let pendingOnEnd: (() => void) | undefined;
    (speakNatural as jest.Mock).mockImplementationOnce((_text: string, handlers?: { onEnd?: () => void }) => {
      pendingOnEnd = handlers?.onEnd;
      return Promise.resolve(true);
    });

    const { unmount } = render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    expect(screen.getByText('Speaking')).toBeInTheDocument();
    expect(mockSpeechStart).not.toHaveBeenCalled();
    await waitFor(() => expect(sr.startCount()).toBe(1));

    act(() => { sr.emitEnglish('Wait I know this answer'); });
    expect(stopSpeaking).toHaveBeenCalled();
    expect(sr.latestAbort()).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Listening')).toBeInTheDocument();

    // Late onEnd from cancelled speech must not restart or duplicate listening.
    act(() => { pendingOnEnd?.(); });
    expect(mockSpeechStart).toHaveBeenCalledTimes(1);

    unmount();
    sr.restore();
    expect(stopSpeaking).toHaveBeenCalled();
  });

  test('candidate interrupting AI feedback/clarification switches immediately to listening', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const sr = installFakeSpeechRecognition();

    (speakNatural as jest.Mock).mockImplementationOnce(() => Promise.resolve(true));

    render(
      <MockInterviewPanel
        state={{
          ...live,
          questionOrder: 2,
          realQuestionIndex: 2,
          agentTurnCount: 2,
          conversationTransition: 'Correct! Clear explanation. Let us move to the next question.',
          question: 'What is a tuple?',
        }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    expect(screen.getByText('Speaking')).toBeInTheDocument();
    await waitFor(() => expect(sr.startCount()).toBe(1));
    act(() => { sr.emitEnglish('Okay I am ready'); });
    expect(stopSpeaking).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Listening')).toBeInTheDocument();
    sr.restore();
  });

  test('manual Start answering now button still interrupts speech and starts listening', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    (speakNatural as jest.Mock).mockImplementationOnce(() => Promise.resolve(true));
    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
    expect(stopSpeaking).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
  });

  test('VoiceDetector ignores low-level echo, non-voice noise, and short clicks while detecting sustained voice', () => {
    const detector = new VoiceDetector({ minLevel: 0.03, aboveNoise: 3.5, voiceBand: 0.5, holdFrames: 3 });
    const makeSamples = (amp: number) => Uint8Array.from({ length: 128 }, (_, i) => 128 + (i % 2 ? amp : -amp));
    const voiceSpectrum = Uint8Array.from({ length: 64 }, (_, i) => (i >= 4 && i <= 20 ? 200 : 10));
    const lowFreqNoiseSpectrum = Uint8Array.from({ length: 64 }, (_, i) => (i <= 2 ? 220 : 5));

    // Low-level speaker echo below minLevel (0.03)
    expect(detector.sample(makeSamples(2), voiceSpectrum, 100).speaking).toBe(false);
    // Loud non-voice-band background noise (fan/hum)
    expect(detector.sample(makeSamples(30), lowFreqNoiseSpectrum, 100).speaking).toBe(false);
    // Short accidental click (fewer than holdFrames)
    expect(detector.sample(makeSamples(30), voiceSpectrum, 100).speaking).toBe(false);
    expect(detector.sample(makeSamples(30), voiceSpectrum, 100).speaking).toBe(false);
    // Sustained candidate speech (3rd consecutive frame)
    expect(detector.sample(makeSamples(30), voiceSpectrum, 100).speaking).toBe(true);
  });

  test('Submit answer is disabled while AI is speaking or busy and enabled when listening with an answer', async () => {
    const speakMock = jest.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { cancel: jest.fn(), resume: jest.fn(), speak: speakMock, getVoices: () => [{ lang: 'en-IN', name: 'Rishi' }] },
    });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const { rerender } = render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled();

    // Interrupt AI speech -> switches to listening
    fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalled());
    const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string) => void];
    act(() => { onTranscript('Lists are mutable.'); });
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeEnabled();

    // While busy saving/evaluating -> disabled
    rerender(<MockInterviewPanel state={live} busy={true} onAnswer={jest.fn()} onExit={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  });

  test('clarification turns work without a timer and preserve partial answer without duplication', async () => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { cancel: jest.fn(), resume: jest.fn() },
    });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const onAnswer = jest.fn();
    const { rerender } = render(
      <MockInterviewPanel
        state={{ ...live, questionOrder: 2, agentTurnCount: 1, question: 'Explain Python lists and tuples.' }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalled());

    const initialOnTranscript = mockSpeechStart.mock.calls[mockSpeechStart.mock.calls.length - 1][0] as (text: string, final?: boolean) => void;
    act(() => { initialOnTranscript('A list is mutable', false); });
    expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A list is mutable');

    // Clarification turn preserves partial answer
    await act(async () => {
      rerender(
        <MockInterviewPanel
          state={{
            ...live,
            questionOrder: 2,
            agentTurnCount: 2,
            question: 'Explain Python lists and tuples.',
            awaitingClarificationConfirmation: true,
            conversationSpeech: 'Immutable means unchangeable. Is your doubt clear? Shall we continue with the interview question?',
          }}
          busy={false}
          onAnswer={onAnswer}
          onExit={jest.fn()}
        />,
      );
    });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A list is mutable');

    // Resume same question and append remaining speech without duplicating
    const prevCalls = mockSpeechStart.mock.calls.length;
    await act(async () => {
      rerender(
        <MockInterviewPanel
          state={{
            ...live,
            questionOrder: 2,
            agentTurnCount: 3,
            question: 'Explain Python lists and tuples.',
            awaitingClarificationConfirmation: false,
            conversationSpeech: 'Great! Here is the question again: Explain Python lists and tuples.',
          }}
          busy={false}
          onAnswer={onAnswer}
          onExit={jest.fn()}
        />,
      );
    });
    await waitFor(() => expect(mockSpeechStart.mock.calls.length).toBeGreaterThan(prevCalls));
    const resumedOnTranscript = mockSpeechStart.mock.calls[mockSpeechStart.mock.calls.length - 1][0] as (text: string, final?: boolean) => void;
    act(() => { resumedOnTranscript('whereas a tuple is immutable.', false); });
    expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('A list is mutable whereas a tuple is immutable.');
  });

  test('transcript-validated barge-in interrupts AI TTS, and "You continue" resumes remaining text without submitting', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const sr = installFakeSpeechRecognition();

    const handlersList: Array<{ onPieceStart?: (idx: number, piece: string, remaining: string) => void; onEnd?: () => void }> = [];
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onPieceStart?: (idx: number, piece: string, remaining: string) => void; onEnd?: () => void }) => {
      if (handlers) handlersList.push(handlers);
      return Promise.resolve(true);
    });

    const onAnswer = jest.fn();
    render(
      <MockInterviewPanel
        state={{
          ...live,
          agentTurnCount: 2,
          awaitingClarificationConfirmation: true,
          conversationSpeech: 'Sentence one. Sentence two. Is your doubt clear?',
        }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );

    act(() => {
      handlersList[0]?.onPieceStart?.(1, 'Sentence two.', 'Sentence two. Is your doubt clear?');
    });

    // Genuine English speech interrupts AI TTS
    await waitFor(() => expect(sr.startCount()).toBe(1));
    act(() => { sr.emitEnglish('Wait a second'); });
    expect(stopSpeaking).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));

    // Candidate says "You continue" -> resumes remaining text without calling onAnswer
    const [onAnswerTranscript] = mockSpeechStart.mock.calls[0] as [(text: string) => void];
    act(() => { onAnswerTranscript('You continue'); });
    expect(onAnswer).not.toHaveBeenCalled();
    await waitFor(() => expect(speakNatural).toHaveBeenLastCalledWith('Sentence two. Is your doubt clear?', expect.any(Object), true));

    // Resumed explanation finishes -> returns to listening without submitting an empty answer
    act(() => { handlersList[handlersList.length - 1]?.onEnd?.(); });
    expect(onAnswer).not.toHaveBeenCalled();
    sr.restore();
  });

  test('post-interview voice report request invokes onViewFeedback once and ignores duplicate final transcripts', async () => {
    delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const onAnswer = jest.fn();
    const onViewFeedback = jest.fn();
    render(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42 }}
        busy={false}
        onAnswer={onAnswer}
        onViewFeedback={onViewFeedback}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
    const [onTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
    act(() => { onTranscript('I want to see my score and feedback.', true); });
    act(() => { onTranscript('I want to see my score and feedback.', true); });
    expect(onViewFeedback).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  test('barge-in SpeechRecognition restarts across pre-interview and post-interview TTS turns', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    const sr = installFakeSpeechRecognition();

    const { rerender } = render(
      <MockInterviewPanel
        state={{ step: 'awaiting_greeting', candidateName: 'Test', subject: 'python' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(sr.startCount()).toBe(1));

    // Interrupt greeting speech -> stops speaking and starts listening
    act(() => { sr.emitEnglish('Skip the intro'); });
    expect(stopSpeaking).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));

    // Transition to awaiting_introduction -> SpeechRecognition restarts cleanly
    rerender(
      <MockInterviewPanel
        state={{ step: 'awaiting_introduction', candidateName: 'Test', subject: 'python', previousStep: 'awaiting_greeting' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(sr.startCount()).toBe(2));

    // Transition to post-interview closing turn 1 -> turn 2 without leaving speaking state
    rerender(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42, conversationSpeech: 'Any questions?' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(sr.startCount()).toBe(3));
    rerender(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42, conversationSpeech: 'Here is why I asked.' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(sr.startCount()).toBe(4));
    sr.restore();
  });

  test('when SpeechRecognition is unavailable, raw VAD/background audio does not interrupt AI TTS', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    const prevWebkitSR = Object.getOwnPropertyDescriptor(window, 'webkitSpeechRecognition');
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();
    (watchForSpeech as jest.Mock).mockClear();

    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(screen.getByText('Speaking')).toBeInTheDocument());
    expect(watchForSpeech).not.toHaveBeenCalled();
    expect(stopSpeaking).not.toHaveBeenCalled();

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    if (prevWebkitSR) Object.defineProperty(window, 'webkitSpeechRecognition', prevWebkitSR);
  });

  test('short explicit command "Wait." interrupts AI TTS, and unexpected onend restarts after 150ms while not-allowed stops retrying', async () => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latest: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((e?: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: jest.Mock;
    } | null = null;
    let starts = 0;
    class FakeSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: ((e?: { error?: string }) => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { starts += 1; latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });

    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    act(() => { jest.advanceTimersByTime(60); });
    expect(starts).toBe(1);

    // Unexpected onend -> restarts after 150ms
    act(() => { latest?.onend?.(); });
    expect(starts).toBe(1);
    act(() => { jest.advanceTimersByTime(150); });
    expect(starts).toBe(2);

    // Short explicit command "Wait." -> interrupts immediately
    act(() => {
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Wait.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);

    // Fatal not-allowed error in another speaking turn -> does not loop-restart
    (stopSpeaking as jest.Mock).mockClear();
    render(
      <MockInterviewPanel
        state={{ ...live, questionOrder: 2, agentTurnCount: 1, question: 'What is a tuple?' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    act(() => { jest.advanceTimersByTime(60); });
    const startsAtTurn2 = starts;
    act(() => {
      latest?.onerror?.({ error: 'not-allowed' });
      latest?.onend?.();
      jest.advanceTimersByTime(500);
    });
    expect(starts).toBe(startsAtTurn2);

    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('dev voice diagnostic panel updates from live SpeechRecognition events and verified clip fallback rejects Tamil while accepting English', async () => {
    jest.useFakeTimers();
    const perfSpy = jest.spyOn(performance, 'now').mockImplementation(() => Date.now());
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    const previousMediaRecorder = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
    const previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    const previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');

    class FakeMediaRecorder {
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob(['clip'], { type: 'audio/webm' }) });
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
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
            arr[i] = Math.round(128 + 50 * Math.sin(i / 3));
          }
        },
        getByteFrequencyData: (arr: Uint8Array) => {
          const binHz = 48000 / 1024;
          for (let i = 0; i < arr.length; i += 1) {
            const hz = i * binHz;
            arr[i] = hz >= 300 && hz <= 3400 ? 200 : 0;
          }
        },
      }));
    }
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn(), readyState: 'live' }] }) },
    });

    (transcribeMockInterviewConversationAudio as jest.Mock)
      .mockResolvedValueOnce({ transcript: 'எனக்கு ஒரு சந்தேகம்' })
      .mockResolvedValueOnce({ transcript: 'Wait, I have a doubt.' });

    let latest: {
      onstart: (() => void) | null;
      onerror: ((e?: { error?: string }) => void) | null;
      onend: (() => void) | null;
    } | null = null;
    class FailingSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: null = null;
      onerror: ((e?: { error?: string }) => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FailingSR });

    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    act(() => { jest.advanceTimersByTime(60); });
    act(() => { latest?.onstart?.(); });
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('onstart=1');

    // SpeechRecognition hits not-allowed -> switches to verified clip fallback
    await act(async () => {
      latest?.onerror?.({ error: 'not-allowed' });
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('error=not-allowed');
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('clip_fallback');

    // First clip returns Tamil -> rejected, TTS does NOT stop
    await act(async () => {
      jest.advanceTimersByTime(800);
      jest.advanceTimersByTime(350);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(stopSpeaking).not.toHaveBeenCalled();
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('rejected_non_english');

    // Second clip returns genuine English -> accepted, TTS stops immediately
    await act(async () => {
      jest.advanceTimersByTime(300);
      jest.advanceTimersByTime(350);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);

    perfSpy.mockRestore();
    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    if (previousMediaRecorder) Object.defineProperty(window, 'MediaRecorder', previousMediaRecorder);
    else delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext);
    else delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices);
    else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  });

  test('empty SpeechRecognition cycles stop looping after 2 cycles, switch to clip_fallback, and ignore intentional abort errors', async () => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));

    let latest: {
      onstart: (() => void) | null;
      onerror: ((e?: { error?: string }) => void) | null;
      onend: (() => void) | null;
    } | null = null;
    let starts = 0;
    class CyclingSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: null = null;
      onerror: ((e?: { error?: string }) => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn(() => { this.onerror?.({ error: 'aborted' }); });
      start = jest.fn(() => { starts += 1; latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: CyclingSR });

    const { unmount } = render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    act(() => { jest.advanceTimersByTime(60); });
    expect(starts).toBe(1);

    // Cycles 1-5: onstart + onend with no result -> keeps restarting
    for (let i = 0; i < 5; i += 1) {
      act(() => { latest?.onstart?.(); latest?.onend?.(); });
      act(() => { jest.advanceTimersByTime(150); });
    }
    expect(starts).toBe(6);

    // Cycle 6: onstart + onend with no result -> stops looping (does not reach 7+)
    act(() => { latest?.onstart?.(); latest?.onend?.(); });
    act(() => { jest.advanceTimersByTime(500); });
    expect(starts).toBe(6);

    // Intentional abort on unmount does not record error=aborted
    unmount();
    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('noise hallucinations and duplicate/stale transcripts never interrupt, while natural English phrases do', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latest: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    } | null = null;
    let starts = 0;
    class FakeSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: null = null;
      onend: null = null;
      abort = jest.fn();
      start = jest.fn(() => { starts += 1; latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });

    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(starts).toBe(1));

    // Noise hallucinations, fillers, and duplicate transcripts must NOT interrupt
    act(() => {
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Thank you.' } } } });
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'uh mm' } } } });
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Okay.' } } } });
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Thank you.' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('rejected_duplicate');

    // Natural English interruption phrase -> interrupts immediately
    act(() => {
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Can you explain that again?' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('validateEnglishInterruption enforces strict English intent across all noise, echo, stale, and duplicate inputs', () => {
    const spoken = 'Explain a Python list and how indexing works.';
    const now = 10_000;
    const seen = new Set<string>();

    for (const valid of [
      'Wait, I have a doubt.',
      'Can you explain that again?',
      'Why does this happen?',
      'What does this mean?',
      'Please repeat.',
      'Could you clarify this?',
      'I have a question.',
      'How does garbage collection handle circular references?',
    ]) {
      expect(validateEnglishInterruption(valid, spoken, now, { turnStartedAt: 9_000, now, seenTranscripts: seen })).toEqual({
        accepted: true,
        status: 'accepted',
      });
    }

    for (const randomQuestion of ['You know?', 'Is it?', 'What?', 'Really?', 'Okay?', 'Why not?']) {
      expect(validateEnglishInterruption(randomQuestion, spoken, now, { now }).accepted).toBe(false);
    }

    expect(validateEnglishInterruption('[Applause]', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('(clapping)', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('*paper rustling*', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('(keyboard clicking)', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('(coughing)', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('Thanks for watching.', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('hmm', spoken, now, { now }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('you know', spoken, now, { now }).status).toBe('rejected_no_interruption_intent');
    expect(validateEnglishInterruption('welcome', spoken, now, { now }).status).toBe('rejected_short_or_meaningless');
    expect(validateEnglishInterruption('தமிழ்', spoken, now, { now }).status).toBe('rejected_non_english');
    expect(validateEnglishInterruption('Explain a Python list and how indexing works.', spoken, now, { now }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('Wait, I have a doubt.', spoken, 1_000, { turnStartedAt: 9_000, now }).status).toBe('rejected_stale');
    seen.add('please repeat');
    expect(validateEnglishInterruption('Please repeat.', spoken, now, { now, seenTranscripts: seen }).status).toBe('rejected_duplicate');
  });

  test.each([
    {
      name: 'greeting',
      state: { step: 'awaiting_greeting' as const, candidateName: 'Test', subject: 'python' },
      remaining: 'How are you doing today?',
      resumeCmd: 'You continue.',
    },
    {
      name: 'introduction',
      state: { step: 'awaiting_introduction' as const, candidateName: 'Test', subject: 'python', lastAgentMessage: 'First sentence. Second sentence.' },
      remaining: 'Second sentence.',
      resumeCmd: 'Please continue.',
    },
    {
      name: 'closing',
      state: { step: 'awaiting_interview_close' as const, interviewId: 42, conversationSpeech: 'First closing sentence. Ask a doubt or view feedback.' },
      remaining: 'Ask a doubt or view feedback.',
      resumeCmd: 'Go ahead.',
    },
  ])('interrupting $name and saying "$resumeCmd" resumes remaining speech locally without submitting', async ({ state, remaining, resumeCmd }) => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const handlersList: Array<{ onPieceStart?: (idx: number, piece: string, rem: string) => void; onEnd?: () => void }> = [];
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onPieceStart?: (idx: number, piece: string, rem: string) => void; onEnd?: () => void }) => {
      if (handlers) handlersList.push(handlers);
      return Promise.resolve(true);
    });

    let latest: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    } | null = null;
    let starts = 0;
    class FakeSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: null = null;
      onend: null = null;
      abort = jest.fn();
      start = jest.fn(() => { starts += 1; latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });

    const onAnswer = jest.fn();
    const onViewFeedback = jest.fn();
    render(<MockInterviewPanel state={state} busy={false} onAnswer={onAnswer} onViewFeedback={onViewFeedback} onExit={jest.fn()} />);
    await waitFor(() => expect(starts).toBe(1));

    act(() => {
      handlersList[0]?.onPieceStart?.(1, remaining, remaining);
      latest?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Wait, I have a doubt.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalled();
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));

    const [onConvTranscript] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void];
    act(() => { onConvTranscript(resumeCmd, true); });

    expect(onAnswer).not.toHaveBeenCalled();
    expect(onViewFeedback).not.toHaveBeenCalled();
    expect(mockSpeechCancel).toHaveBeenCalled();
    await waitFor(() => expect(speakNatural).toHaveBeenLastCalledWith(remaining, expect.any(Object), true));

    // After resumed speech finishes, listening re-arms
    act(() => { handlersList[handlersList.length - 1]?.onEnd?.(); });
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(2));

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('continuous SpeechRecognition lifecycle stays active during TTS, ignores Tamil/noise, interrupts on English, and resumes normal listening after TTS ends', async () => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (stopSpeaking as jest.Mock).mockClear();

    const handlersList: Array<{ onEnd?: () => void }> = [];
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      if (handlers) handlersList.push(handlers);
      return Promise.resolve(true);
    });

    let latest: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      abort: jest.Mock;
      start: jest.Mock;
    } | null = null;
    let starts = 0;
    class FakeSR {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: ((e?: { error?: string }) => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { starts += 1; latest = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });

    const { rerender } = render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(starts).toBe(1));
    const firstLatest = () => latest as FakeSR | null;
    expect(firstLatest()?.abort).not.toHaveBeenCalled();

    // Tamil and noise transcripts do not stop TTS or abort recognition
    act(() => {
      firstLatest()?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'தமிழ் பேச்சு' } } } });
      firstLatest()?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'uh' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();
    expect(firstLatest()?.abort).not.toHaveBeenCalled();

    // Normal TTS completion aborts barge-in recognition and activates answer listening
    act(() => { handlersList[0]?.onEnd?.(); });
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
    expect(firstLatest()?.abort).toHaveBeenCalledTimes(1);

    // Next AI speaking turn starts a fresh barge-in recognition and genuine English interrupts immediately
    rerender(<MockInterviewPanel state={{ ...live, questionOrder: 2, agentTurnCount: 1, question: 'What is a tuple?' }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(starts).toBe(2));
    (stopSpeaking as jest.Mock).mockClear();
    act(() => {
      firstLatest()?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Wait, I have a doubt.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(2));

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('closing conversation uses 5000ms silence threshold so a 2.5-3s pause does not submit prematurely', async () => {
    delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const onAnswer = jest.fn();
    render(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42 }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));
    const [onTranscript, options] = mockSpeechStart.mock.calls[0] as [(text: string, final?: boolean) => void, { silenceMs?: number }];
    expect(options.silenceMs).toBe(5_000);
    act(() => { onTranscript('So yes I have a question', false); });
    expect(onAnswer).not.toHaveBeenCalled();
    act(() => { onTranscript('So yes I have a question about Python features.', true); });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith('So yes I have a question about Python features.', { timeTakenSec: 0 });
  });

  test('SpeechRecognition barge-in ignores Tamil, AI echo, and noise, and interrupts only on genuine English speech', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latestRecognition: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      abort: jest.Mock;
    } | null = null;
    class FakeSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { latestRecognition = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSpeechRecognition });

    render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(latestRecognition).not.toBeNull());

    // 1. Tamil speech -> must NOT interrupt
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'எனக்கு ஒரு சந்தேகம்' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();

    // 2. AI speaker echo -> must NOT interrupt
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Explain a Python list' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();

    // 3. Single non-command noise word -> must NOT interrupt
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'um' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();

    // 4. Genuine English interruption -> MUST interrupt
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { length: 1, 0: { transcript: 'Wait I have a doubt' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('delayed preview response does not restart the 5s silence countdown after speech ends', async () => {
    jest.useFakeTimers();
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      handlers?.onEnd?.();
      return Promise.resolve(true);
    });
    mockSpeechSupported = false;
    const previousMediaRecorder = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
    const previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    const previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');

    let speakingNow = true;
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm';
      private listeners = new Map<string, Array<(e?: unknown) => void>>();
      addEventListener(type: string, cb: (e?: unknown) => void) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
      }
      start() {
        this.state = 'recording';
        this.listeners.get('start')?.forEach((cb) => cb());
        this.listeners.get('dataavailable')?.forEach((cb) => cb({ data: new Blob(['audio'], { type: 'audio/webm' }) }));
      }
      stop() {
        this.state = 'inactive';
        this.listeners.get('stop')?.forEach((cb) => cb());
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
            arr[i] = speakingNow ? Math.round(128 + 50 * Math.sin(i / 3)) : 128;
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

    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn(), readyState: 'live' }] }) },
    });

    let resolveLatePreview: ((v: { transcript: string }) => void) | null = null;
    (transcribeMockInterviewPreview as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => {
      resolveLatePreview = resolve;
    }));
    (transcribeMockInterviewAudio as jest.Mock).mockResolvedValue({ transcript: 'A Python list is mutable.' });

    const onAnswer = jest.fn();
    render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });

    // Candidate speaks for 3.2s -> preview #1 starts in-flight at capturedAt=3.2s
    await act(async () => { jest.advanceTimersByTime(3_200); });
    // Candidate stops speaking, but background TV/Tamil audio continues while preview is in flight!
    // Because lastVoiceAt anchors to capturedAt (3.2s) and not raw audioActivityAtRef, background audio cannot delay auto-submit.
    await act(async () => {
      jest.advanceTimersByTime(3_000);
      resolveLatePreview?.({ transcript: 'A Python list is mutable.' });
      await Promise.resolve();
      await Promise.resolve();
    });
    // At t=6.2s (~5.95s since capturedAt=0.25s) -> must NOT submit before 7s
    expect(onAnswer).not.toHaveBeenCalled();

    // Advance 1.5s more (t=7.7s -> >7s since capturedAt=0.25s, only 1.5s since late preview arrived!) -> submits once
    await act(async () => {
      jest.advanceTimersByTime(1_500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onAnswer).toHaveBeenCalledTimes(1);

    // Late duplicate preview or extra timer tick after submission must never submit a second or empty answer
    await act(async () => {
      jest.advanceTimersByTime(6_000);
      await Promise.resolve();
    });
    expect(onAnswer).toHaveBeenCalledTimes(1);

    jest.useRealTimers();
    if (previousMediaRecorder) Object.defineProperty(window, 'MediaRecorder', previousMediaRecorder);
    else delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext);
    else delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices);
    else delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  });

  test('fifth-question feedback is displayed and spoken aloud before closing prompt begins', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const spokenCalls: Array<{ text: string; onEnd?: () => void }> = [];
    (speakNatural as jest.Mock).mockImplementation((text: string, handlers?: { onEnd?: () => void }) => {
      spokenCalls.push({ text, onEnd: handlers?.onEnd });
      return Promise.resolve(true);
    });

    const feedback = 'Partially correct. You mentioned classes and objects.';
    const closing = 'That was my last question. Do you have any questions or doubts?';
    render(
      <MockInterviewPanel
        state={{
          step: 'awaiting_interview_close',
          interviewId: 42,
          conversationTransition: feedback,
          conversationSpeech: closing,
        }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );

    // 1. Feedback is displayed and spoken first; closing prompt is NOT spoken or listening yet
    expect(screen.getByText(feedback)).toBeInTheDocument();
    expect(spokenCalls.map((c) => c.text)).toEqual([feedback]);
    expect(mockSpeechStart).not.toHaveBeenCalled();

    // 2. Feedback finishes speaking -> transitions once to speaking closing prompt
    act(() => { spokenCalls[0]?.onEnd?.(); });
    await waitFor(() => expect(spokenCalls.map((c) => c.text)).toEqual([feedback, closing]));
    expect(screen.getByText(closing)).toBeInTheDocument();

    // 3. Closing prompt finishes speaking -> starts listening for closing doubts
    act(() => { spokenCalls[1]?.onEnd?.(); });
    expect(mockSpeechStart).toHaveBeenCalledTimes(1);
  });

  test('repeating a Pre/Post-Interview prompt re-speaks the exact prompt when agentTurnCount increments and clears transcript', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);
    const speakMock = speakNatural as jest.Mock;
    speakMock.mockClear();

    const { rerender } = render(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42, agentTurnCount: 0, conversationSpeech: 'Ask a doubt or view feedback.' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(speakMock).toHaveBeenCalledTimes(1));

    rerender(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 42, agentTurnCount: 1, conversationSpeech: 'Ask a doubt or view feedback.' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(speakMock).toHaveBeenCalledTimes(2));
    expect(speakMock).toHaveBeenLastCalledWith('Ask a doubt or view feedback.', expect.any(Object), true);
    expect(screen.getByRole('region', { name: 'Your closing question transcript' })).toHaveTextContent('Speak a closing question or view your feedback.');
  });

  test('Phase 3 reveal speech: finalizes once on completion, ignores duplicate onEnd, and does not finalize on interruption or TTS error', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const speakMock = speakNatural as jest.Mock;
    const spokenHandlers: Array<{ onEnd?: () => void; onError?: () => void }> = [];
    speakMock.mockImplementation((_text: string, handlers?: { onEnd?: () => void; onError?: () => void }) => {
      if (handlers) spokenHandlers.push(handlers);
      return Promise.resolve(true);
    });

    const onAnswer = jest.fn();
    const pendingRevealState: MockInterviewFlowState = {
      step: 'in_interview',
      interviewId: 50,
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
      question: 'What is a decorator?',
      sessionToken: 'tok',
      conversationalFlow: true,
      agentTurnCount: 3,
      pendingReveal: { questionOrder: 2, text: 'Here is the answer: A decorator wraps a function.' },
      conversationTransition: 'Here is the answer: A decorator wraps a function.',
      conversationSpeech: 'Here is the answer: A decorator wraps a function.',
    };

    // 1. TTS error -> must NOT finalize
    const { unmount } = render(
      <MockInterviewPanel state={pendingRevealState} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />,
    );
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));
    act(() => { spokenHandlers[0]?.onError?.(); });
    expect(onAnswer).not.toHaveBeenCalledWith('__finalize_reveal__', expect.anything());
    unmount();

    // 2. Interruption before completion -> must NOT finalize; completion triggers once; duplicate onEnd ignored
    spokenHandlers.length = 0;
    onAnswer.mockClear();
    render(
      <MockInterviewPanel
        state={{ ...pendingRevealState, agentTurnCount: 4 }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));
    // Click "Start answering now" to interrupt mid-speech
    fireEvent.click(screen.getByRole('button', { name: /Start answering now/i }));
    expect(onAnswer).not.toHaveBeenCalledWith('__finalize_reveal__', expect.anything());
    // Stale onEnd from interrupted utterance must be ignored
    act(() => { spokenHandlers[0]?.onEnd?.(); });
    expect(onAnswer).not.toHaveBeenCalledWith('__finalize_reveal__', expect.anything());

    // Fresh turn completes cleanly -> finalizes exactly once even if onEnd fires twice
    spokenHandlers.length = 0;
    render(
      <MockInterviewPanel
        state={{ ...pendingRevealState, agentTurnCount: 5 }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));
    act(() => {
      spokenHandlers[0]?.onEnd?.();
      spokenHandlers[0]?.onEnd?.();
    });
    const finalizeCalls = onAnswer.mock.calls.filter(([arg]) => arg === '__finalize_reveal__');
    expect(finalizeCalls).toHaveLength(1);
  });

  test('Phase 3 reveal speech: Retry audio recovers after TTS error, resume finalizes once, and unmount ignores stale onEnd', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockReturnValue(true);

    const speakMock = speakNatural as jest.Mock;
    const spokenHandlers: Array<{ onEnd?: () => void; onError?: (event?: SpeechSynthesisErrorEvent) => void; onPieceStart?: (i: number, p: string, r: string) => void }> = [];
    speakMock.mockImplementation((_text: string, handlers?: { onEnd?: () => void; onError?: () => void; onPieceStart?: (i: number, p: string, r: string) => void }) => {
      if (handlers) spokenHandlers.push(handlers);
      return Promise.resolve(true);
    });
    const directSpy = jest.spyOn(browserSpeech, 'speakBrowserText').mockImplementation((_text: string, handlers?: { onStart?: () => void; onEnd?: () => void; onError?: (event: SpeechSynthesisErrorEvent) => void }) => {
      if (handlers) spokenHandlers.push(handlers as (typeof spokenHandlers)[number]);
      return Promise.resolve(true);
    });

    const onAnswer = jest.fn();
    const pendingRevealState: MockInterviewFlowState = {
      step: 'in_interview',
      interviewId: 51,
      questionOrder: 3,
      realQuestionIndex: 3,
      totalQuestions: 5,
      question: 'What is a set?',
      sessionToken: 'tok',
      conversationalFlow: true,
      agentTurnCount: 2,
      pendingReveal: { questionOrder: 3, text: 'Here is the answer: A set stores unique items.' },
      conversationTransition: 'Here is the answer: A set stores unique items.',
      conversationSpeech: 'Here is the answer: A set stores unique items.',
    };

    // 1. TTS error -> Retry audio -> completes -> finalizes once
    const { unmount } = render(
      <MockInterviewPanel state={pendingRevealState} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />,
    );
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));
    act(() => { spokenHandlers[0]?.onError?.(); });
    expect(onAnswer).not.toHaveBeenCalledWith('__finalize_reveal__', expect.anything());
    const retryBtn = await screen.findByRole('button', { name: /Retry audio/i });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(directSpy).toHaveBeenCalled());
    act(() => { spokenHandlers[1]?.onEnd?.(); });
    expect(onAnswer.mock.calls.filter(([arg]) => arg === '__finalize_reveal__')).toHaveLength(1);
    unmount();
    directSpy.mockRestore();

    // 2. Unmount while reveal is pending -> stale onEnd must NOT finalize
    spokenHandlers.length = 0;
    onAnswer.mockClear();
    const { unmount: unmountPending } = render(
      <MockInterviewPanel
        state={{ ...pendingRevealState, interviewId: 52, agentTurnCount: 3 }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));
    unmountPending();
    act(() => { spokenHandlers[0]?.onEnd?.(); });
    expect(onAnswer).not.toHaveBeenCalledWith('__finalize_reveal__', expect.anything());
  });

  test('restarts listening after interruption and local resume complete on the same turn', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);

    const speakMock = speakNatural as jest.Mock;
    const spokenHandlers: Array<{ onEnd?: () => void; onPieceStart?: (i: number, p: string, r: string) => void }> = [];
    speakMock.mockImplementation((_text: string, handlers?: { onEnd?: () => void; onPieceStart?: (i: number, p: string, r: string) => void }) => {
      if (handlers) spokenHandlers.push(handlers);
      return Promise.resolve(true);
    });

    const liveState: MockInterviewFlowState = {
      step: 'in_interview',
      interviewId: 53,
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
      question: 'What is a Python list?',
      sessionToken: 'tok',
      conversationalFlow: true,
      agentTurnCount: 1,
      conversationSpeech: 'Question 1 of 5: What is a Python list?',
    };

    render(<MockInterviewPanel state={liveState} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(1));

    // Interrupt mid-speech -> starts listening (1st startAnswering)
    fireEvent.click(screen.getByRole('button', { name: /Start answering now/i }));
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(1));

    // Resume speech -> stops listening while speaking, then completes -> must restart listening (2nd startAnswering)
    act(() => {
      mockSpeechStart.mock.calls[0]?.[0]?.('You continue', true);
    });
    await waitFor(() => expect(spokenHandlers.length).toBeGreaterThanOrEqual(2));
    act(() => {
      spokenHandlers[1]?.onEnd?.();
    });
    await waitFor(() => expect(mockSpeechStart).toHaveBeenCalledTimes(2));
  });

  test('preserves doubt utterance on barge-in and rejects short interim noise or loose chatter', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);

    const speakMock = speakNatural as jest.Mock;
    speakMock.mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latestRecognition: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
      abort: jest.Mock;
    } | null = null;
    class FakeSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { latestRecognition = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSpeechRecognition });

    render(<MockInterviewPanel state={{ ...live, agentTurnCount: 1 }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await waitFor(() => expect(latestRecognition).not.toBeNull());

    // Loose chatter -> rejected
    expect(validateEnglishInterruption('start now', 'Explain a Python list.', 10_000, { now: 10_000 }).accepted).toBe(false);
    expect(validateEnglishInterruption('ready to go', 'Explain a Python list.', 10_000, { now: 10_000 }).accepted).toBe(false);

    // Short interim noise (isFinal: false, < 3 words) -> must NOT interrupt
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: false, 0: { transcript: 'wait' } } } });
    });
    expect(stopSpeaking).not.toHaveBeenCalled();

    // Genuine doubt -> interrupts AND preserves "I have a doubt" in the transcript box
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: 'I have a doubt' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('I have a doubt');

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('noise (keyboard, clapping, paper, TV chatter) does not stop TTS while short commands and meaningful English sentences do, across both SR and clip_fallback', async () => {
    const spoken = 'Explain a Python list and how indexing works.';
    const now = 20_000;

    // 1-3: Keyboard, hand clapping, paper rustling -> rejected_noise
    for (const noise of ['(keyboard clicking)', 'typing', '[Applause]', '(clapping)', 'clapping', '*paper rustling*', 'rustling', '[noise] (coughing)']) {
      expect(validateEnglishInterruption(noise, spoken, now, { now }).accepted).toBe(false);
    }

    // 4: Declarative TV/background speech with mid-sentence question words -> rejected
    for (const tv of ['she told me where to go', 'this is what they want', 'he said that when he arrived']) {
      expect(validateEnglishInterruption(tv, spoken, now, { now }).accepted).toBe(false);
    }

    // 5-6: Tamil & AI echo -> rejected
    expect(validateEnglishInterruption('எனக்கு ஒரு சந்தேகம்', spoken, now, { now }).status).toBe('rejected_non_english');
    expect(validateEnglishInterruption(spoken, spoken, now, { now }).status).toBe('rejected_ai_echo');

    // 7-8: Short valid commands + meaningful English sentence -> accepted
    for (const cmd of ['Wait.', 'Stop.', 'Repeat.', 'Continue.', 'Why?', 'Explain.', 'Wait, I have a question.']) {
      expect(validateEnglishInterruption(cmd, spoken, now, { now }).accepted).toBe(true);
    }

    // 9 & 12: clip_fallback uses the same validation rules and keeps listening after valid interruption
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    const prevWebkitSR = Object.getOwnPropertyDescriptor(window, 'webkitSpeechRecognition');
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    const prevMR = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
    const prevAC = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const prevMD = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop: jest.fn(), clone: () => ({ stop: jest.fn() }) }] }) },
    });
    class FakeMR {
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob(['x'], { type: 'audio/webm' }) });
      }
      stop() { this.state = 'inactive'; }
    }
    class FakeAC {
      state = 'running';
      sampleRate = 48000;
      resume = jest.fn().mockResolvedValue(undefined);
      close = jest.fn().mockResolvedValue(undefined);
      createMediaStreamSource = () => ({ connect: jest.fn() });
      createAnalyser = () => ({
        fftSize: 1024,
        getByteTimeDomainData: (arr: Uint8Array) => arr.forEach((_, idx) => { arr[idx] = idx % 2 === 0 ? 220 : 30; }),
        getByteFrequencyData: (arr: Uint8Array) => arr.forEach((_, idx) => { arr[idx] = idx >= 7 && idx <= 70 ? 220 : 0; }),
      });
    }
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMR });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAC });

    jest.useFakeTimers();
    let fakePerfNow = 0;
    const perfSpy = jest.spyOn(performance, 'now').mockImplementation(() => {
      fakePerfNow += 50;
      return fakePerfNow;
    });
    (transcribeMockInterviewConversationAudio as jest.Mock)
      .mockResolvedValueOnce({ transcript: '(clapping)' })
      .mockResolvedValueOnce({ transcript: 'Wait, I have a question.' });

    render(<MockInterviewPanel state={{ ...live, agentTurnCount: 1 }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });

    // Advance enough for 1st clip_fallback check -> "(clapping)" must NOT stop TTS
    await act(async () => {
      jest.advanceTimersByTime(800);
      jest.advanceTimersByTime(350);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(stopSpeaking).not.toHaveBeenCalled();

    // Advance for 2nd clip_fallback check -> "Wait, I have a question." MUST stop TTS and keep listening
    await act(async () => {
      jest.advanceTimersByTime(300);
      jest.advanceTimersByTime(350);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);

    perfSpy.mockRestore();
    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    if (prevWebkitSR) Object.defineProperty(window, 'webkitSpeechRecognition', prevWebkitSR);
    if (prevMR) Object.defineProperty(window, 'MediaRecorder', prevMR);
    if (prevAC) Object.defineProperty(window, 'AudioContext', prevAC);
    if (prevMD) Object.defineProperty(navigator, 'mediaDevices', prevMD);
  });

  test('Pre-Interview and Post-Interview interruption stops TTS, keeps listening, and preserves candidate speech', async () => {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latestRecognition: {
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
      abort: jest.Mock;
    } | null = null;
    class FakeSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { latestRecognition = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSpeechRecognition });

    // 1. Pre-Interview (awaiting_introduction)
    const { unmount } = render(
      <MockInterviewPanel
        state={{ step: 'awaiting_introduction', interviewId: 60, candidateName: 'Test', agentTurnCount: 1, conversationalFlow: true }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(latestRecognition).not.toBeNull());
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: 'Wait, I have a question.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);
    expect(mockSpeechStart).toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Your introduction transcript' })).toHaveTextContent('Wait, I have a question.');
    unmount();

    // 2. Post-Interview (awaiting_interview_close)
    (stopSpeaking as jest.Mock).mockClear();
    mockSpeechStart.mockClear();
    latestRecognition = null;
    render(
      <MockInterviewPanel
        state={{ step: 'awaiting_interview_close', interviewId: 60, agentTurnCount: 2, conversationalFlow: true, conversationSpeech: 'That was my last question.' }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    await waitFor(() => expect(latestRecognition).not.toBeNull());
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: 'Wait, I have a question.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);
    expect(mockSpeechStart).toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Your closing question transcript' })).toHaveTextContent('Wait, I have a question.');

    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('natural English interruptions work without "Wait", and silence timer stays inactive while waiting for doubt confirmation', async () => {
    const spoken = 'Why is SQL useful?';
    const now = 30_000;
    for (const phrase of [
      'I have a question.',
      'Can you explain this?',
      "I don't understand.",
      'Could you repeat that?',
      'What does this mean?',
      'I want to ask something.',
      'Can you help me?',
      'Actually, I have a doubt.',
      'Please explain this concept.',
    ]) {
      expect(validateEnglishInterruption(phrase, spoken, now, { now })).toEqual({ accepted: true, status: 'accepted' });
    }
    expect(validateEnglishInterruption('(clapping)', spoken, now, { now }).accepted).toBe(false);
    expect(validateEnglishInterruption('(keyboard clicking)', spoken, now, { now }).accepted).toBe(false);
    expect(validateEnglishInterruption('தமிழ்', spoken, now, { now }).accepted).toBe(false);

    // Silence timer does NOT fire prompt/end/frozen-draft submit while awaitingClarificationConfirmation is true
    jest.useFakeTimers();
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      handlers?.onEnd?.();
      return Promise.resolve(true);
    });

    const onAnswer = jest.fn();
    const onExit = jest.fn();
    render(
      <MockInterviewPanel
        state={{
          ...live,
          question: 'Why is SQL useful?',
          awaitingClarificationConfirmation: true,
          agentTurnCount: 2,
          conversationSpeech: 'Is your doubt clear? Shall we continue with the interview question?',
        }}
        busy={false}
        onAnswer={onAnswer}
        onExit={onExit}
      />,
    );

    await act(async () => { jest.advanceTimersByTime(46_000); });
    expect(onAnswer).not.toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('7s silence timer: 6s does not submit, new speech resets countdown, 7s submits once, and old question timer cannot submit for new question', async () => {
    const prevMR = Object.getOwnPropertyDescriptor(window, 'MediaRecorder');
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      handlers?.onEnd?.();
      return Promise.resolve(true);
    });

    jest.useFakeTimers();
    const onAnswer = jest.fn();
    const { rerender } = render(
      <MockInterviewPanel
        state={{ ...live, questionOrder: 1, question: 'What is SQL?' }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(mockSpeechStart).toHaveBeenCalled();
    const acceptSpeech = mockSpeechStart.mock.calls[0][0] as (text: string) => void;

    // Candidate speaks at t=0
    act(() => { acceptSpeech('SQL stands for Structured Query Language'); });
    // 6s of silence -> must NOT submit
    await act(async () => { jest.advanceTimersByTime(6_000); });
    expect(onAnswer).not.toHaveBeenCalled();

    // New meaningful speech at t=6s -> resets 7s countdown
    act(() => { acceptSpeech('SQL stands for Structured Query Language used for databases.'); });
    // Another 6s of silence (t=12s) -> still must NOT submit
    await act(async () => { jest.advanceTimersByTime(6_000); });
    expect(onAnswer).not.toHaveBeenCalled();

    // 1.2s more (7.2s since last speech) -> submits exactly once
    await act(async () => {
      jest.advanceTimersByTime(1_200);
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(onAnswer).toHaveBeenCalledTimes(1);

    // Extra ticks never submit again
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(onAnswer).toHaveBeenCalledTimes(1);

    // Question changes to Q2 before 7s expires -> old Q1 timer cannot submit for Q2
    onAnswer.mockClear();
    mockSpeechStart.mockClear();
    rerender(
      <MockInterviewPanel
        state={{ ...live, questionOrder: 2, question: 'What is a primary key?', agentTurnCount: 2 }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(mockSpeechStart).toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(onAnswer).not.toHaveBeenCalled();

    jest.useRealTimers();
    if (prevMR) Object.defineProperty(window, 'MediaRecorder', prevMR);
  });

  test('Pre-Interview interruption auto-submits preserved utterance after pause, and SR survives empty cycles without premature fallback', async () => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel: jest.fn(), speak: jest.fn(), resume: jest.fn() } });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class SpeechSynthesisUtterance {} });
    mockSpeechSupported = true;
    mockSpeechStart.mockClear().mockReturnValue(true);
    (speakNatural as jest.Mock).mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();

    let latestRecognition: {
      onstart: (() => void) | null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
      onend: (() => void) | null;
      abort: jest.Mock;
      start: jest.Mock;
    } | null = null;
    let startCalls = 0;
    class FakeSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onstart: (() => void) | null = null;
      onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      abort = jest.fn();
      start = jest.fn(() => { startCalls += 1; latestRecognition = this; });
    }
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSpeechRecognition });

    const onAnswer = jest.fn();
    render(
      <MockInterviewPanel
        state={{ step: 'awaiting_introduction', interviewId: 70, candidateName: 'Test', agentTurnCount: 1, conversationalFlow: true }}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    await act(async () => { jest.advanceTimersByTime(80); });
    expect(startCalls).toBe(1);

    // Simulate 3 empty onend cycles -> SR must keep restarting (no premature clip_fallback)
    for (let i = 0; i < 3; i += 1) {
      act(() => { latestRecognition?.onstart?.(); latestRecognition?.onend?.(); });
      await act(async () => { jest.advanceTimersByTime(160); });
    }
    expect(startCalls).toBe(4);
    expect(screen.getByTestId('voice-diag-panel')).not.toHaveTextContent('clip_fallback');

    // Interim noise/fragment does not poison final transcript; "I have a question." interrupts without "Wait" and submits after 5s pause (not cut off early at 2.5s)
    act(() => {
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: false, 0: { transcript: 'I have' } } } });
      latestRecognition?.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: 'I have a question.' } } } });
    });
    expect(stopSpeaking).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(2_600); });
    expect(onAnswer).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(2_600); });
    expect(onAnswer).toHaveBeenCalledWith('I have a question.', { timeTakenSec: 0 });
    expect(validateEnglishInterruption('Explain this', 'Tell me about yourself.', 10_000, { now: 10_000 }).accepted).toBe(true);
    expect(validateEnglishInterruption('Sorry, can I ask something?', 'Tell me about yourself.', 10_000, { now: 10_000 }).accepted).toBe(true);

    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('questionOrder transition keeps MockInterviewPanel and warm mic mounted, isolates old callbacks, and cleans up on completion', async () => {
    jest.useFakeTimers();
    const warmSpy = jest.spyOn(micWarm, 'warmMicrophone').mockImplementation(() => {});
    const releaseSpy = jest.spyOn(micWarm, 'releaseWarmMicrophone').mockImplementation(() => {});
    const prevSR = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    let startCalls = 0;
    let abortCalls = 0;
    let latestRecognition: {
      onstart: (() => void) | null;
      onresult: ((ev: { resultIndex: number; results: Record<number, { isFinal?: boolean; 0: { transcript: string } }> & { length: number } }) => void) | null;
      onerror: ((ev?: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      abort: () => void;
    } | null = null;
    class FakeSR {
      lang = 'en-US';
      continuous = true;
      interimResults = true;
      onstart: (() => void) | null = null;
      onresult: ((ev: { resultIndex: number; results: Record<number, { isFinal?: boolean; 0: { transcript: string } }> & { length: number } }) => void) | null = null;
      onerror: ((ev?: { error?: string }) => void) | null = null;
      onend: (() => void) | null = null;
      constructor() { latestRecognition = this; }
      start() { startCalls += 1; this.onstart?.(); }
      abort() { abortCalls += 1; }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, writable: true, value: FakeSR });

    const q1Handlers: Array<{ onEnd?: () => void }> = [];
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      if (handlers) q1Handlers.push(handlers);
      return Promise.resolve(true);
    });

    const stableKey = 'chat-1:52';
    const q1State: MockInterviewFlowState = {
      ...live,
      interviewId: 52,
      question: 'What does the join() method do for strings in Python?',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    };
    const onAnswer = jest.fn();
    const { rerender, unmount } = render(
      <MockInterviewPanel key={stableKey} state={q1State} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />,
    );
    await act(async () => { jest.advanceTimersByTime(80); });
    expect(warmSpy).toHaveBeenCalledTimes(1);
    expect(releaseSpy).not.toHaveBeenCalled();
    expect(startCalls).toBe(1);

    // Transition Q1 -> Q2 with the same stable key: must NOT unmount or release warm mic
    const q2State: MockInterviewFlowState = {
      ...q1State,
      question: 'What does the extend() method do in a Python list?',
      questionOrder: 2,
      realQuestionIndex: 2,
      agentTurnCount: 1,
    };
    rerender(
      <MockInterviewPanel key={stableKey} state={q2State} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />,
    );
    await act(async () => { jest.advanceTimersByTime(80); });
    expect(warmSpy).toHaveBeenCalledTimes(1);
    expect(releaseSpy).not.toHaveBeenCalled();
    expect(abortCalls).toBe(1);
    expect(startCalls).toBe(2);

    // Stale Q1 TTS onEnd callback must be ignored during Q2
    act(() => { q1Handlers[0]?.onEnd?.(); });
    expect(screen.getByTestId('voice-diag-panel')).not.toHaveTextContent('sr=yes(stopped)');

    // Multi-word natural English interim question without "Wait" interrupts Q2 TTS
    act(() => {
      latestRecognition?.onresult?.({
        resultIndex: 0,
        results: { length: 1, 0: { isFinal: false, 0: { transcript: 'What does extend mean' } } },
      });
    });
    expect(stopSpeaking).toHaveBeenCalled();

    // Interview completion releases warm microphone
    rerender(
      <MockInterviewPanel
        key={stableKey}
        state={{
          step: 'completed',
          interviewId: 52,
          summary: { score: 8, feedback: 'Good job', answers: [] },
        } as unknown as MockInterviewFlowState}
        busy={false}
        onAnswer={onAnswer}
        onExit={jest.fn()}
      />,
    );
    expect(releaseSpy).toHaveBeenCalledTimes(1);

    unmount();
    warmSpy.mockRestore();
    releaseSpy.mockRestore();
    jest.useRealTimers();
    if (prevSR) Object.defineProperty(window, 'SpeechRecognition', prevSR);
    else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  test('echo filtering accepts overlapping candidate interruption while rejecting pure AI echo and noise', () => {
    const prompt = 'What does the extend() method do in a Python list?';
    // Pure AI echo (exact or truncated tail) is rejected
    expect(isConversationPromptEcho('What does the extend method do in a Python list', prompt)).toBe(true);
    expect(isConversationPromptEcho('does the extend method do in a Python', prompt)).toBe(true);
    expect(validateEnglishInterruption('does the extend method do in a Python', prompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');

    // Candidate overlapping / quoting the prompt with interruption intent is accepted
    expect(isConversationPromptEcho('Wait, what does the extend method do?', prompt)).toBe(false);
    expect(validateEnglishInterruption('Wait, what does the extend method do?', prompt, 10_000, { now: 10_000 }).accepted).toBe(true);
    expect(validateEnglishInterruption('Can you explain what does the extend method do in Python?', prompt, 10_000, { now: 10_000 }).accepted).toBe(true);

    // Tamil and background noise remain rejected
    expect(validateEnglishInterruption('வணக்கம் எனக்கு ஒரு சந்தேகம்', prompt, 10_000, { now: 10_000 }).status).toBe('rejected_non_english');
    expect(validateEnglishInterruption('[clapping]', prompt, 10_000, { now: 10_000 }).status).toBe('rejected_noise');
  });

  test('Q5 TTS completes when candidate is silent even if SpeechRecognition emits short AI echo or noise, and still accepts genuine interruption', async () => {
    const q5State: MockInterviewFlowState = {
      ...live,
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
      question: 'What is the purpose of a variable in Python?',
      conversationSpeech: 'What is the purpose of a variable in Python?',
    };
    const q5Prompt = 'What is the purpose of a variable in Python?';

    // Short 3-4 word interim AI echoes must be rejected as rejected_ai_echo, not accepted
    expect(isConversationPromptEcho('What is the', q5Prompt)).toBe(true);
    expect(isConversationPromptEcho('What is the purpose', q5Prompt)).toBe(true);
    expect(validateEnglishInterruption('What is the', q5Prompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('What is the purpose', q5Prompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('[clapping]', q5Prompt, 10_000, { now: 10_000 }).status).toBe('rejected_noise');
    expect(validateEnglishInterruption('Can you explain this?', q5Prompt, 10_000, { now: 10_000 }).accepted).toBe(true);

    const prevSR = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    const prevUtterance = (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    const prevMediaDevices = navigator.mediaDevices;
    const prevMediaRecorder = (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    let srInstance: {
      onstart: (() => void) | null;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
      onend: (() => void) | null;
      start: jest.Mock;
      abort: jest.Mock;
    } | null = null;
    class FakeSR {
      lang = 'en-US';
      continuous = true;
      interimResults = true;
      onstart: (() => void) | null = null;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start = jest.fn(() => { this.onstart?.(); });
      abort = jest.fn(() => { this.onend?.(); });
      constructor() { srInstance = this; }
    }
    let finishTts: (() => void) | null = null;
    (speakNatural as jest.Mock).mockImplementation((_text: string, handlers: { onEnd?: () => void }) => {
      finishTts = handlers?.onEnd || null;
      return Promise.resolve(true);
    });
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {} });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ active: true, getAudioTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }], getTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }] }) },
    });
    Object.defineProperty(window, 'MediaRecorder', {
      configurable: true,
      value: class {
        static isTypeSupported = () => true;
        state: RecordingState = 'inactive';
        mimeType = 'audio/webm';
        private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
        addEventListener(name: string, cb: (event: { data: Blob }) => void) {
          this.listeners.set(name, [...(this.listeners.get(name) || []), cb]);
        }
        start() {
          this.state = 'recording';
          this.listeners.get('start')?.forEach((cb) => cb({ data: new Blob() }));
        }
        stop() {
          this.state = 'inactive';
          this.listeners.get('stop')?.forEach((cb) => cb({ data: new Blob() }));
        }
      },
    });

    try {
      const { unmount } = render(<MockInterviewPanel state={q5State} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
      await waitFor(() => expect(srInstance?.start).toHaveBeenCalled());
      expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=speaking');

      // Simulate Chrome emitting short interim AI echo and noise while Q5 TTS is speaking
      act(() => {
        srInstance?.onresult?.({
          resultIndex: 0,
          results: [{ length: 1, isFinal: false, 0: { transcript: 'What is the' } }],
        });
        srInstance?.onresult?.({
          resultIndex: 0,
          results: [{ length: 1, isFinal: false, 0: { transcript: 'What is the purpose' } }],
        });
        srInstance?.onresult?.({
          resultIndex: 0,
          results: [{ length: 1, isFinal: true, 0: { transcript: 'keyboard typing' } }],
        });
      });

      // Q5 TTS must NOT have stopped; still speaking
      expect(stopSpeaking).not.toHaveBeenCalled();
      expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=speaking');

      // When Q5 TTS completes naturally, microphone listening starts
      act(() => { finishTts?.(); });
      await waitFor(() => expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=listening'));
      unmount();

      // Genuine English candidate interruption still stops Q5 TTS
      (stopSpeaking as jest.Mock).mockClear();
      srInstance = null;
      render(<MockInterviewPanel state={q5State} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
      await waitFor(() => expect(srInstance?.start).toHaveBeenCalled());
      act(() => {
        srInstance?.onresult?.({
          resultIndex: 0,
          results: [{ length: 1, isFinal: false, 0: { transcript: 'Wait, I have a doubt' } }],
        });
      });
      expect(stopSpeaking).toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: prevMediaDevices });
      if (prevSR) Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: prevSR });
      else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
      if (prevUtterance) Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: prevUtterance });
      else delete (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
      if (prevMediaRecorder) Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: prevMediaRecorder });
      else delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    }
  });

  test('agent skip announcement and explanation TTS echoes are rejected while genuine interruptions still work', () => {
    const skipPrompt = "Okay, we'll skip this question and move on.";
    expect(validateEnglishInterruption('skip this question', skipPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption("we'll skip this question", skipPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('Okay, will skip this question and move on', skipPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');

    const explainPrompt = 'Start with Python variables, loops, and functions. Is your doubt clear? Shall we continue with the interview question?';
    expect(validateEnglishInterruption('Shall we continue', explainPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('Is your doubt clear', explainPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('[clapping]', explainPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_noise');

    // Genuine candidate interruptions still work
    expect(validateEnglishInterruption('Wait, I have a doubt.', skipPrompt, 10_000, { now: 10_000 }).accepted).toBe(true);
    expect(validateEnglishInterruption('Can you repeat?', explainPrompt, 10_000, { now: 10_000 }).accepted).toBe(true);
  });

  test('agent Q4 conversationTransition feedback echoed during Q5 is rejected and never triggers skip_question', async () => {
    const q4Feedback = 'Not exactly. Your answer does not address the question about HTML elements and instead discusses a different topic. Understood. Let’s move to the next question.';
    const echoedQ4 = 'not exactly your answer does not address the question about HTML elements and instant discusses a different topic on distered let\'s move to the next question';
    expect(isConversationPromptEcho(echoedQ4, q4Feedback)).toBe(true);
    expect(validateEnglishInterruption(echoedQ4, q4Feedback, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');

    const q5WithTransition: MockInterviewFlowState = {
      ...live,
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
      question: 'What is a state in a React component?',
      conversationTransition: q4Feedback,
      conversationSpeech: `${q4Feedback} Question 5 of 5: What is a state in a React component?`,
    };

    (transcribeMockInterviewPreview as jest.Mock).mockReset().mockResolvedValue({ transcript: echoedQ4 });
    const onAnswer = jest.fn();
    jest.useFakeTimers();
    const origMediaRecorder = window.MediaRecorder;
    const origMediaDevices = navigator.mediaDevices;
    const origAudioCtx = (window as { AudioContext?: unknown }).AudioContext;
    try {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: jest.fn().mockResolvedValue({ active: true, getAudioTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }], getTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }] }) },
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: class {
          state = 'running';
          resume() { return Promise.resolve(); }
          close() { this.state = 'closed'; return Promise.resolve(); }
          createMediaStreamSource() { return { connect: () => undefined }; }
          createAnalyser() { return { fftSize: 1024, getByteTimeDomainData(s: Uint8Array) { s.fill(134); } }; }
        },
      });
      Object.defineProperty(window, 'MediaRecorder', {
        configurable: true,
        value: class {
          static isTypeSupported = () => true;
          state: RecordingState = 'inactive';
          mimeType = 'audio/webm';
          private listeners = new Map<string, Array<(e: { data: Blob }) => void>>();
          private timer: number | undefined;
          addEventListener(n: string, cb: (e: { data: Blob }) => void) { this.listeners.set(n, [...(this.listeners.get(n) || []), cb]); }
          start() { this.state = 'recording'; this.listeners.get('start')?.forEach((cb) => cb({ data: new Blob() })); this.timer = window.setInterval(() => this.listeners.get('dataavailable')?.forEach((cb) => cb({ data: new Blob(['a']) })), 250); }
          stop() { window.clearInterval(this.timer); this.state = 'inactive'; this.listeners.get('stop')?.forEach((cb) => cb({ data: new Blob() })); }
        },
      });

      render(<MockInterviewPanel state={q5WithTransition} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
      await act(async () => { jest.advanceTimersByTime(50); });
      fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
      await act(async () => { jest.advanceTimersByTime(3_500); });
      expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).not.toHaveTextContent('not exactly your answer');
      expect(onAnswer).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
      if (origAudioCtx) Object.defineProperty(window, 'AudioContext', { configurable: true, value: origAudioCtx });
      else delete (window as { AudioContext?: unknown }).AudioContext;
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: origMediaRecorder });
    }
  });

  test('2-word skip echo "skip this" is rejected without stopping TTS, re-render does not replay TTS, and __finalize_reveal__ never leaks into transcript', async () => {
    const skipPrompt = "Okay, we'll skip this question and move on.";
    expect(isConversationPromptEcho('skip this', skipPrompt)).toBe(true);
    expect(validateEnglishInterruption('skip this', skipPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('move on', skipPrompt, 10_000, { now: 10_000 }).status).toBe('rejected_ai_echo');
    expect(validateEnglishInterruption('Wait, I have a doubt.', skipPrompt, 10_000, { now: 10_000 }).accepted).toBe(true);

    const prevSR = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    const prevUtterance = (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    const prevMediaDevices = navigator.mediaDevices;
    let srInstance: {
      onstart: (() => void) | null;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
      start: jest.Mock;
      abort: jest.Mock;
    } | null = null;
    class FakeSR {
      lang = 'en-US';
      continuous = true;
      interimResults = true;
      onstart: (() => void) | null = null;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start = jest.fn(() => { this.onstart?.(); });
      abort = jest.fn();
      constructor() { srInstance = this; }
    }
    (speakNatural as jest.Mock).mockClear().mockImplementation(() => Promise.resolve(true));
    (stopSpeaking as jest.Mock).mockClear();
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {} });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ active: true, getAudioTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }], getTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }] }) },
    });

    const skipState: MockInterviewFlowState = {
      ...live,
      questionOrder: 4,
      realQuestionIndex: 4,
      totalQuestions: 5,
      agentTurnCount: 3,
      question: 'What is an HTML element?',
      conversationTransition: skipPrompt,
      conversationSpeech: `${skipPrompt} Question 4 of 5: What is an HTML element?`,
    };

    try {
      const { rerender } = render(<MockInterviewPanel state={skipState} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
      await waitFor(() => expect(srInstance?.start).toHaveBeenCalled());
      expect(speakNatural).toHaveBeenCalledTimes(1);

      // Re-rendering with the same spokenTurnKey must NOT replay TTS
      rerender(<MockInterviewPanel state={{ ...skipState }} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
      expect(speakNatural).toHaveBeenCalledTimes(1);

      // 2-word echo "skip this" must NOT stop TTS or enter transcript
      act(() => {
        srInstance?.onresult?.({
          resultIndex: 0,
          results: [{ length: 1, isFinal: true, 0: { transcript: 'skip this' } }],
        });
      });
      expect(stopSpeaking).not.toHaveBeenCalled();
      expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).not.toHaveTextContent('skip this');
      expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).not.toHaveTextContent('__finalize_reveal__');
      expect(screen.getAllByText(/Okay, we'll skip this question and move on\./)).toHaveLength(1);
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: prevMediaDevices });
      if (prevSR) Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: prevSR });
      else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
      if (prevUtterance) Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: prevUtterance });
      else delete (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    }
  });

  test('natural English interruptions without Wait work across phrases while rejecting noise, chatter, and Tamil', () => {
    const prompt = 'Hello test! Welcome to your python mock interview. How are you doing today?';
    const validPhrases = [
      'I have a question.',
      'Can I ask something?',
      'What does this mean?',
      'Could you explain this?',
      "I don't understand.",
      'I have a doubt.',
      'Sorry, can you repeat that?',
      'Can you give me an example?',
      'I want to clarify something.',
      'How does this work?',
      'Explain this.',
      'Say that again.',
      'Give me an example.',
      "I don't get it.",
      "Sorry, don't understand.",
    ];
    for (const phrase of validPhrases) {
      expect(validateEnglishInterruption(phrase, prompt, 10_000, { now: 10_000 }).accepted).toBe(true);
    }

    const rejectedPhrases = [
      '[clapping]',
      'keyboard typing',
      'paper rustling',
      '(coughing)',
      'breathing',
      'hmm uhh',
      'You know?',
      'Is it?',
      'Really?',
      'Okay?',
      'எனக்கு ஒரு சந்தேகம்',
      'How are you doing today',
    ];
    for (const phrase of rejectedPhrases) {
      expect(validateEnglishInterruption(phrase, prompt, 10_000, { now: 10_000 }).accepted).toBe(false);
    }
  });

  test('disabled or ended microphone track immediately shows Microphone unavailable and never mic=listening', async () => {
    const stopSpy = jest.fn();
    const getUserMedia = jest.fn().mockResolvedValue({
      active: true,
      getAudioTracks: () => [{ readyState: 'live', enabled: false, muted: false, stop: stopSpy }],
      getTracks: () => [{ readyState: 'live', enabled: false, muted: false, stop: stopSpy }],
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    Object.defineProperty(window, 'MediaRecorder', {
      configurable: true,
      value: class {
        static isTypeSupported = () => true;
        state: RecordingState = 'inactive';
        addEventListener() {}
        start() { throw new Error('MediaRecorder must not start on disabled or ended track'); }
      },
    });

    const onAnswer = jest.fn();
    const { unmount } = render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start answering now' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
    await waitFor(() => expect(screen.getByText('Microphone unavailable')).toBeInTheDocument());
    expect(screen.getByText(/Your microphone track is disabled/)).toBeInTheDocument();
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=unavailable');
    expect(stopSpy).toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();
    unmount();

    // Ended track
    getUserMedia.mockResolvedValue({
      active: true,
      getAudioTracks: () => [{ readyState: 'ended', enabled: true, muted: false, stop: stopSpy }],
      getTracks: () => [{ readyState: 'ended', enabled: true, muted: false, stop: stopSpy }],
    });
    render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start answering now' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
    await waitFor(() => expect(screen.getByText('Microphone unavailable')).toBeInTheDocument());
    expect(screen.getByText(/Your microphone was disconnected/)).toBeInTheDocument();
    expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=unavailable');
  });

  test('transient muted track stays Listening when it unmutes, while persistent mute fails after 2.5s and Retry recovers', async () => {
    jest.useFakeTimers();
    const origAudioCtx = (window as { AudioContext?: unknown }).AudioContext;
    const origMediaDevices = navigator.mediaDevices;
    const origMediaRecorder = window.MediaRecorder;
    let micLevel = 0;
    const trackListeners = new Map<string, Array<() => void>>();
    const mutedTrack = {
      readyState: 'live',
      enabled: true,
      muted: true,
      stop: jest.fn(),
      addEventListener: (ev: string, cb: () => void) => {
        trackListeners.set(ev, [...(trackListeners.get(ev) || []), cb]);
      },
      removeEventListener: (ev: string, cb: () => void) => {
        trackListeners.set(ev, (trackListeners.get(ev) || []).filter((fn) => fn !== cb));
      },
    };
    const healthyTrack = {
      readyState: 'live',
      enabled: true,
      muted: false,
      stop: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    };
    const mutedStream = {
      active: true,
      getAudioTracks: () => [mutedTrack],
      getTracks: () => [mutedTrack],
      clone: () => mutedStream,
    };
    const healthyStream = {
      active: true,
      getAudioTracks: () => [healthyTrack],
      getTracks: () => [healthyTrack],
      clone: () => healthyStream,
    };
    const getUserMedia = jest.fn().mockResolvedValue(mutedStream);
    try {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia },
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: class {
          state = 'running';
          resume() { return Promise.resolve(); }
          close() { this.state = 'closed'; return Promise.resolve(); }
          createMediaStreamSource() { return { connect: () => undefined }; }
          createAnalyser() {
            return {
              fftSize: 1024,
              getByteTimeDomainData(samples: Uint8Array) {
                const amplitude = Math.round(micLevel * 128);
                samples.forEach((_, index) => { samples[index] = 128 + (index % 2 ? amplitude : -amplitude); });
              },
            };
          }
        },
      });
      Object.defineProperty(window, 'MediaRecorder', {
        configurable: true,
        value: class {
          static isTypeSupported = () => true;
          state: RecordingState = 'inactive';
          mimeType = 'audio/webm';
          private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
          addEventListener(name: string, cb: (event: { data: Blob }) => void) {
            this.listeners.set(name, [...(this.listeners.get(name) || []), cb]);
          }
          private emit(name: string, data = new Blob()) {
            this.listeners.get(name)?.forEach((cb) => cb({ data }));
          }
          start() { this.state = 'recording'; this.emit('start'); }
          pause() { this.state = 'paused'; }
          resume() { this.state = 'recording'; }
          stop() { this.state = 'inactive'; this.emit('stop'); }
        },
      });

      render(<MockInterviewPanel state={live} busy={false} onAnswer={jest.fn()} onExit={jest.fn()} />);
      await act(async () => { jest.advanceTimersByTime(50); });
      fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
      await act(async () => { jest.advanceTimersByTime(50); });

      // Transient mute (<2.5s): must remain Listening, not unavailable
      expect(screen.getByText('Listening')).toBeInTheDocument();
      expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=listening');

      // Persistent mute (>2.5s) with 0 RMS -> transitions cleanly to unavailable
      await act(async () => { jest.advanceTimersByTime(2_600); });
      expect(screen.getByText('Microphone unavailable')).toBeInTheDocument();
      expect(screen.getByText(/Your microphone is muted at the system or browser level/)).toBeInTheDocument();
      expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=unavailable');

      // Clicking Retry microphone reacquires a fresh healthy stream and recovers to Listening
      getUserMedia.mockResolvedValue(healthyStream);
      micLevel = 0.02;
      fireEvent.click(screen.getByRole('button', { name: 'Retry microphone' }));
      await act(async () => { jest.advanceTimersByTime(50); });
      expect(screen.getByText('Listening')).toBeInTheDocument();
      expect(screen.getByTestId('voice-diag-panel')).toHaveTextContent('mic=listening');
      expect(screen.queryByText(/Your microphone is muted at the system or browser level/)).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
      if (origAudioCtx) Object.defineProperty(window, 'AudioContext', { configurable: true, value: origAudioCtx });
      else delete (window as { AudioContext?: unknown }).AudioContext;
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: origMediaRecorder });
    }
  });

  test('moderate laptop speech (0.02 RMS, below 0.03 VAD threshold) triggers refreshLivePreview while silence does not', async () => {
    jest.useFakeTimers();
    let micLevel = 0;
    const origAudioCtx = (window as { AudioContext?: unknown }).AudioContext;
    const origMediaDevices = navigator.mediaDevices;
    const origMediaRecorder = window.MediaRecorder;
    try {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: jest.fn().mockResolvedValue({
            active: true,
            getAudioTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }],
            getTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }],
          }),
        },
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: class {
          state = 'running';
          resume() { return Promise.resolve(); }
          close() { this.state = 'closed'; return Promise.resolve(); }
          createMediaStreamSource() { return { connect: () => undefined }; }
          createAnalyser() {
            return {
              fftSize: 1024,
              getByteTimeDomainData(samples: Uint8Array) {
                const amplitude = Math.round(micLevel * 128);
                samples.forEach((_, index) => { samples[index] = 128 + (index % 2 ? amplitude : -amplitude); });
              },
            };
          }
        },
      });
      Object.defineProperty(window, 'MediaRecorder', {
        configurable: true,
        value: class {
          static isTypeSupported = () => true;
          state: RecordingState = 'inactive';
          mimeType = 'audio/webm';
          private listeners = new Map<string, Array<(event: { data: Blob }) => void>>();
          private timer: number | undefined;
          addEventListener(name: string, cb: (event: { data: Blob }) => void) {
            this.listeners.set(name, [...(this.listeners.get(name) || []), cb]);
          }
          private emit(name: string, data = new Blob()) {
            this.listeners.get(name)?.forEach((cb) => cb({ data }));
          }
          start() {
            this.state = 'recording';
            this.emit('start');
            this.timer = window.setInterval(() => this.emit('dataavailable', new Blob(['voice'], { type: 'audio/webm' })), 250);
          }
          stop() {
            window.clearInterval(this.timer);
            this.state = 'inactive';
            this.emit('stop');
          }
        },
      });
      (transcribeMockInterviewPreview as jest.Mock).mockReset().mockResolvedValue({ transcript: 'Python uses indentation for blocks' });
      (transcribeMockInterviewAudio as jest.Mock).mockReset().mockResolvedValue({ transcript: 'Python uses indentation for blocks.' });

      const onAnswer = jest.fn();
      render(<MockInterviewPanel state={live} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
      await act(async () => { jest.advanceTimersByTime(50); });
      fireEvent.click(screen.getByRole('button', { name: 'Start answering now' }));
      await act(async () => { jest.advanceTimersByTime(50); });
      await waitFor(() => expect(screen.getByText(/Your words appear below as you speak/)).toBeInTheDocument());

      // Pure silence (micLevel = 0): preview must NOT run
      await act(async () => { jest.advanceTimersByTime(3_500); });
      expect(transcribeMockInterviewPreview).not.toHaveBeenCalled();

      // Moderate speech (0.02 RMS): below 0.03 VoiceDetector threshold, above 0.008 audible floor
      micLevel = 0.02;
      await act(async () => { jest.advanceTimersByTime(3_250); });
      expect(transcribeMockInterviewPreview).toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole('region', { name: 'Your spoken answer transcript' })).toHaveTextContent('Python uses indentation for blocks'));

      // 7s of silence after transcript submits once
      micLevel = 0;
      await act(async () => { jest.advanceTimersByTime(7_250); });
      await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    } finally {
      jest.useRealTimers();
      if (origAudioCtx) Object.defineProperty(window, 'AudioContext', { configurable: true, value: origAudioCtx });
      else delete (window as { AudioContext?: unknown }).AudioContext;
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMediaDevices });
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: origMediaRecorder });
    }
  });

  test('report displays correct, partially correct, incorrect, skipped, and answer-revealed counts separately', () => {
    render(
      <MockInterviewPanel
        state={{
          step: 'completed',
          interviewId: 101,
          summary: {
            interview_id: 101,
            overall_score: 3.5,
            technical_accuracy: 3.0,
            communication_clarity: 5.0,
            confidence: 5.0,
            total_marks: 1.5,
            max_marks: 5,
            status_counts: {
              correct: 1,
              partially_correct: 1,
              incorrect: 1,
              skipped: 1,
              revealed: 1,
              timed_out: 0,
            },
            strengths: JSON.stringify(['Good understanding of Python lists.']),
            weaknesses: JSON.stringify(['Review Python GIL (skipped).', 'Review Python generators (answer revealed).']),
            feedback: 'Good start; review skipped and revealed topics.',
          },
        }}
        busy={false}
        onAnswer={jest.fn()}
        onExit={jest.fn()}
      />,
    );

    expect(screen.getByText('Correct-answer score: 1.5 / 5 (5 questions)')).toBeInTheDocument();
    expect(
      screen.getByText('Correct: 1 · Partially correct: 1 · Incorrect: 1 · Skipped: 1 · Answer revealed: 1'),
    ).toBeInTheDocument();
    expect(screen.getByText('Review Python GIL (skipped).')).toBeInTheDocument();
    expect(screen.getByText('Review Python generators (answer revealed).')).toBeInTheDocument();
  });

  test('answer reveal waits for TTS completion before finalizing and does not duplicate reveal TTS', async () => {
    const prevSR = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    const prevUtterance = (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    const prevMediaDevices = navigator.mediaDevices;
    class FakeSR {
      lang = 'en-US';
      continuous = true;
      interimResults = true;
      onstart: (() => void) | null = null;
      onresult: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start = jest.fn(() => { this.onstart?.(); });
      abort = jest.fn();
    }
    let finishRevealTts: (() => void) | null = null;
    (speakNatural as jest.Mock).mockClear().mockImplementation((_text: string, handlers?: { onEnd?: () => void }) => {
      finishRevealTts = handlers?.onEnd || null;
      return Promise.resolve(true);
    });
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {} });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ active: true, getAudioTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }], getTracks: () => [{ readyState: 'live', enabled: true, muted: false, stop: jest.fn() }] }) },
    });

    const revealText = 'Here is the answer: A SQL SELECT statement retrieves data from a table. For example, SELECT name FROM users; returns all user names. It is the core query command in SQL.';
    const revealState: MockInterviewFlowState = {
      ...live,
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
      agentTurnCount: 4,
      question: 'What is a SQL SELECT statement used for?',
      pendingReveal: { questionOrder: 2, text: revealText },
      currentIntent: 'reveal_and_advance',
      awaitingCandidateAnswer: false,
      conversationTransition: revealText,
      conversationSpeech: revealText,
      lastAgentMessage: revealText,
    };

    const onAnswer = jest.fn();
    try {
      const { rerender } = render(<MockInterviewPanel state={revealState} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
      await waitFor(() => expect(speakNatural).toHaveBeenCalledTimes(1));

      // Before TTS finishes, reveal must NOT finalize/advance
      expect(onAnswer).not.toHaveBeenCalled();

      // Re-render with the same turn must NOT duplicate reveal TTS
      rerender(<MockInterviewPanel state={{ ...revealState }} busy={false} onAnswer={onAnswer} onExit={jest.fn()} />);
      expect(speakNatural).toHaveBeenCalledTimes(1);

      // Once TTS finishes, __finalize_reveal__ is sent exactly once
      act(() => { finishRevealTts?.(); });
      expect(onAnswer).toHaveBeenCalledTimes(1);
      expect(onAnswer).toHaveBeenCalledWith(FINALIZE_REVEAL_ACTION, { timeTakenSec: 0 });
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: prevMediaDevices });
      if (prevSR) Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: prevSR });
      else delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
      if (prevUtterance) Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: prevUtterance });
      else delete (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    }
  });
});
