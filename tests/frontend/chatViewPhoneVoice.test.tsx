jest.mock('../../src/lib/orchestratorApi', () => ({ transcribeGeneralAudio: jest.fn() }));
jest.mock('../../src/lib/voiceEngine', () => ({
  isSpeaking: jest.fn(() => false),
  previewVoice: jest.fn(() => Promise.resolve(false)),
  speakNatural: jest.fn((_text: string, handlers?: { onEnd?: () => void }) => { handlers?.onEnd?.(); return Promise.resolve(false); }),
  stopSpeaking: jest.fn(),
}));
import { act, fireEvent, render, screen } from '@testing-library/react';
import ChatView from '../../src/components/ChatView';
import type { Agent, Chat, User } from '../../src/types';

const mockStart = jest.fn();
const mockStop = jest.fn();
const mockCancel = jest.fn();
let mockRecordingMode = true;
let mockListening = false;
const mockHookArgs: unknown[][] = [];
jest.mock('../../src/hooks/useSpeechRecognition', () => ({
  __esModule: true,
  default: (...args: unknown[]) => (mockHookArgs.push(args), {
    supported: true,
    recordingMode: mockRecordingMode,
    listening: mockListening,
    transcribing: false,
    error: '',
    start: mockStart,
    stop: mockStop,
    cancel: mockCancel,
  }),
}));
const mockWatchStop = jest.fn();
let latestWatchCallback: (() => void) | null = null;
const mockWatchForSpeech = jest.fn((cb: () => void) => {
  latestWatchCallback = cb;
  return mockWatchStop;
});
jest.mock('../../src/lib/voiceActivity', () => ({
  watchForSpeech: (cb: () => void) => mockWatchForSpeech(cb),
}));
jest.mock('../../src/lib/speakingBargeIn', () => ({
  watchSpeakingBargeIn: (cb: () => void) => mockWatchForSpeech(cb),
}));
jest.mock('../../src/lib/coachVoice', () => ({
  // The coach finishes speaking at once, handing over to the microphone.
  playCoachSpeech: jest.fn((_text: string, options: { onEnd?: () => void }) => { options.onEnd?.(); return Promise.resolve(); }),
  stopCoachAudio: jest.fn(),
}));

const agent: Agent = { id: 'communication', name: 'Communication Coach', icon: 'C', color: '#000', greeting: 'Hi', kind: 'communication' } as Agent;
const chat: Chat = { id: 'chat', agentId: 'communication', title: 'Pronunciation', messages: [{ role: 'agent', text: 'Pronounce "schedule".' }], updatedAt: 0 } as Chat;
const user: User = { id: 'u', name: 'Learner', email: 'l@example.test', mobile: '', initial: 'L' };

function renderChat(onSend = jest.fn()) {
  render(
    <ChatView
      chat={chat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={onSend} onChooseOption={jest.fn()}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()}
    />,
  );
  return onSend;
}

beforeEach(() => {
  mockStart.mockReset();
  mockStop.mockReset();
  mockCancel.mockReset();
  mockRecordingMode = true;
  mockListening = false;
});

test('on a phone the mic stops after a 7 second pause and sends the answer by itself', () => {
  const onSend = renderChat();
  fireEvent.click(screen.getByTitle('Voice input'));
  const [onResult, options] = mockStart.mock.calls[0];
  expect(options).toMatchObject({ autoStopOnSilence: true, silenceMs: 7000 });

  act(() => { onResult('schedule', true); });
  expect(onSend).toHaveBeenCalledWith('schedule');
});

test('while recording, the student is told the answer sends itself after a 7 second pause', () => {
  mockListening = true;
  renderChat();
  expect(screen.getByRole('status')).toHaveTextContent('stop talking for 7 seconds');
  mockListening = false;
});

test('an empty transcript is not sent', () => {
  const onSend = renderChat();
  fireEvent.click(screen.getByTitle('Voice input'));
  act(() => { mockStart.mock.calls[0][0]('', true); });
  expect(onSend).not.toHaveBeenCalled();
});

test('desktop keeps the old behaviour: the text waits in the box for Send', () => {
  mockRecordingMode = false;
  const onSend = renderChat();
  fireEvent.click(screen.getByTitle('Voice input'));
  const [onResult, options] = mockStart.mock.calls[0];
  expect(options.silenceMs).toBeUndefined();
  act(() => { onResult('schedule', true); });
  expect(onSend).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('schedule')).toBeInTheDocument();
});

test('speaking practice on a phone shows the live preview but only ever sends the final text', () => {
  jest.useFakeTimers();
  const onSend = jest.fn();
  const preview = jest.fn();
  render(
    <ChatView
      chat={chat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={onSend} onChooseOption={jest.fn()}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()} previewAudio={preview} immersiveSpeaking
    />,
  );
  expect(mockHookArgs.at(-1)?.[2]).toBe(preview);
  const [onResult, options] = mockStart.mock.calls[0];
  expect(options).toMatchObject({ autoStopOnSilence: true, silenceMs: 3000 });

  act(() => { onResult('I went for', false); });
  expect(screen.getByDisplayValue('I went for')).toBeInTheDocument();
  // The preview text stopping is not the pause: nothing is sent early.
  act(() => { jest.advanceTimersByTime(10_000); });
  expect(onSend).not.toHaveBeenCalled();

  act(() => { onResult('I went for a walk.', true); });
  expect(onSend).toHaveBeenCalledWith('I went for a walk.');
  jest.useRealTimers();
});

describe('speaking practice nudges ("are you here?")', () => {
  const coach = jest.requireMock('../../src/lib/coachVoice') as { playCoachSpeech: jest.Mock };

  function renderSpeaking() {
    const onSend = jest.fn();
    render(
      <ChatView
        chat={chat} agent={agent} user={user} typing={false}
        onBack={jest.fn()} onSend={onSend} onChooseOption={jest.fn()}
        attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
        transcribeAudio={jest.fn()} previewAudio={jest.fn()} immersiveSpeaking
      />,
    );
    return onSend;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    coach.playCoachSpeech.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  test('on a phone, a student who is speaking is never nudged, even before any text has appeared', () => {
    renderSpeaking();
    const [, options] = mockStart.mock.calls[0];
    act(() => { options.onVoiceDetected(); });
    act(() => { jest.advanceTimersByTime(25_000); });
    expect(coach.playCoachSpeech).toHaveBeenCalledTimes(1); // only the question itself
    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockStop).not.toHaveBeenCalled();
  });

  test('on a phone, a nudge after real silence throws the silent recording away instead of sending it', () => {
    renderSpeaking();
    act(() => { jest.advanceTimersByTime(9_500); });
    expect(coach.playCoachSpeech).toHaveBeenCalledTimes(2);
    expect(coach.playCoachSpeech.mock.calls[1][0]).toContain('are you here?');
    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockStop).not.toHaveBeenCalled();
  });

  test('the answer is sent after a 3 second pause without waiting for live text', () => {
    const onSend = renderSpeaking();
    const [onResult, options] = mockStart.mock.calls[0];
    expect(options).toMatchObject({ autoStopOnSilence: true, silenceMs: 3000 });
    act(() => { options.onVoiceDetected(); });
    // No preview text ever arrived; the recording ends after the pause and
    // delivers the final transcript, which is sent.
    act(() => { onResult('I cooked dinner for my family.', true); });
    expect(onSend).toHaveBeenCalledWith('I cooked dinner for my family.');
  });

  test('"just a minute" keeps listening, and the rest of the answer is sent together', () => {
    const onSend = renderSpeaking();
    const [onResult] = mockStart.mock.calls[0];
    act(() => { onResult('I worked at Infosys, just a minute', true); });
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText(/Take your time/)).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(200); });
    expect(mockStart).toHaveBeenCalledTimes(2);
    const [onMore] = mockStart.mock.calls[1];
    act(() => { onMore('as a data analyst for two years.', true); });
    expect(onSend).toHaveBeenCalledWith('I worked at Infosys as a data analyst for two years.');
  });

  test('on a desktop the nudge still stops listening as before', () => {
    mockRecordingMode = false;
    renderSpeaking();
    act(() => { jest.advanceTimersByTime(9_500); });
    expect(coach.playCoachSpeech).toHaveBeenCalledTimes(2);
    expect(mockStop).toHaveBeenCalled();
    expect(mockCancel).not.toHaveBeenCalled();
    mockRecordingMode = true;
  });
});

test('pronunciation practice never sends by itself: the learner checks the text and presses Send', () => {
  const onSend = jest.fn();
  render(
    <ChatView
      chat={chat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={onSend} onChooseOption={jest.fn()}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()} voiceOnly autoStopVoiceOnSilence
    />,
  );
  fireEvent.click(screen.getByTitle('Click to speak your pronunciation'));
  const [onResult] = mockStart.mock.calls[0];
  act(() => { onResult('Playing soccer helps improve teamwork skills.', true); });
  expect(onSend).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('Playing soccer helps improve teamwork skills.')).toBeInTheDocument();
});

describe('pasting a screenshot or a file', () => {
  const paste = (files: File[]) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { files } });
    document.body.dispatchEvent(event);
    return event;
  };
  const view = (attachEnabled: boolean) => {
    const onAttachFiles = jest.fn();
    const onAttachDisabled = jest.fn();
    render(
      <ChatView
        chat={chat} agent={agent} user={user} typing={false}
        onBack={jest.fn()} onSend={jest.fn()} onChooseOption={jest.fn()}
        attachEnabled={attachEnabled} pendingFiles={[]} onAttachFiles={onAttachFiles} onAttachDisabled={onAttachDisabled}
        transcribeAudio={jest.fn()}
      />,
    );
    return { onAttachFiles, onAttachDisabled };
  };

  test('attaches it like the paperclip does, wherever the cursor is', () => {
    const { onAttachFiles } = view(true);
    const image = new File(['x'], 'image.png', { type: 'image/png' });
    expect(paste([image]).defaultPrevented).toBe(true);
    expect(onAttachFiles).toHaveBeenCalledWith([image]);
  });

  test('says so where this agent takes no files', () => {
    const { onAttachFiles, onAttachDisabled } = view(false);
    paste([new File(['x'], 'report.zip')]);
    expect(onAttachDisabled).toHaveBeenCalled();
    expect(onAttachFiles).not.toHaveBeenCalled();
  });

  test('plain text pastes as usual', () => {
    const { onAttachFiles } = view(true);
    expect(paste([]).defaultPrevented).toBe(false);
    expect(onAttachFiles).not.toHaveBeenCalled();
  });
});

describe('the microphone in word practice', () => {
  const practice = () => render(
    <ChatView
      chat={chat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={jest.fn()} onChooseOption={jest.fn()}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()} voiceOnly autoStopVoiceOnSilence
    />,
  );
  const mic = () => screen.getByTitle('Click to speak your pronunciation');

  test('uses the whole recording, and needs someone to have spoken', () => {
    practice();
    fireEvent.click(mic());
    expect(mockStart.mock.calls[0][1]).toMatchObject({ requireSpeech: true, finalFromPreview: false, silenceMs: 2500 });
  });

  test('a double tap does not start and stop it', () => {
    practice();
    fireEvent.click(mic());
    fireEvent.click(mic());
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockStop).not.toHaveBeenCalled();
  });
});

describe('voice barge-in during immersive speaking practice', () => {
  const coach = jest.requireMock('../../src/lib/coachVoice') as {
    playCoachSpeech: jest.Mock;
    stopCoachAudio: jest.Mock;
  };
  const speakingChat: Chat = {
    id: 'speak-barge',
    agentId: 'communication',
    title: 'Speaking',
    messages: [{ role: 'agent', text: 'Tell me about your favourite hobby.' }],
    updatedAt: 0,
  } as Chat;

  let activeHandlers: { onStart?: () => void; onEnd?: () => void; onError?: () => void } | null = null;

  beforeEach(() => {
    activeHandlers = null;
    latestWatchCallback = null;
    mockWatchForSpeech.mockClear();
    mockWatchStop.mockClear();
    coach.stopCoachAudio.mockClear();
    coach.playCoachSpeech.mockImplementation((_text: string, opts: { onStart?: () => void; onEnd?: () => void; onError?: () => void }) => {
      activeHandlers = opts;
      opts.onStart?.();
      return Promise.resolve();
    });
  });

  afterEach(() => {
    coach.playCoachSpeech.mockImplementation((_text: string, options: { onEnd?: () => void }) => {
      options.onEnd?.();
      return Promise.resolve();
    });
  });

  const renderImmersive = (onSend = jest.fn()) => render(
    <ChatView
      chat={speakingChat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={onSend} onChooseOption={jest.fn()}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()} previewAudio={jest.fn()} alwaysRecordVoice immersiveSpeaking
    />,
  );

  test('user speech interrupts AI playback, starts mic once, and ignores late onEnd', () => {
    const onSend = jest.fn();
    renderImmersive(onSend);

    expect(mockWatchForSpeech).toHaveBeenCalledTimes(1);
    expect(mockStart).not.toHaveBeenCalled();
    expect(screen.getByText('Coach is speaking...')).toBeInTheDocument();

    act(() => { latestWatchCallback?.(); });

    expect(coach.stopCoachAudio).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockWatchStop).toHaveBeenCalledTimes(1);

    // Late onEnd/onError from stopCoachAudio must NOT start a duplicate listening session
    act(() => {
      activeHandlers?.onEnd?.();
      activeHandlers?.onError?.();
    });
    expect(mockStart).toHaveBeenCalledTimes(1);

    // Normal speaking turn submission still works after barge-in
    act(() => { mockStart.mock.calls[0][0]('I enjoy painting landscapes.', true); });
    expect(onSend).toHaveBeenCalledWith('I enjoy painting landscapes.');
  });

  test('manual orb-tap interruption still works without duplicate listening', () => {
    renderImmersive();
    expect(mockStart).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Interrupt coach'));
    expect(coach.stopCoachAudio).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledTimes(1);

    act(() => { activeHandlers?.onEnd?.(); });
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  test('no interruption detection when AI is not speaking, and cleanup runs on unmount', () => {
    coach.playCoachSpeech.mockImplementation((_text: string, opts: { onEnd?: () => void }) => {
      opts.onEnd?.();
      return Promise.resolve();
    });
    const { unmount } = renderImmersive();
    expect(mockWatchForSpeech).not.toHaveBeenCalled();
    expect(mockStart).toHaveBeenCalledTimes(1);

    unmount();
    expect(coach.stopCoachAudio).toHaveBeenCalled();
    expect(mockStop).toHaveBeenCalled();
  });

  test('watchForSpeech cleanup runs when component unmounts mid-speech', () => {
    const { unmount } = renderImmersive();
    expect(mockWatchForSpeech).toHaveBeenCalledTimes(1);
    unmount();
    expect(mockWatchStop).toHaveBeenCalledTimes(1);
  });

  test('manual orb tap during AI playback uses immersive 3s listening config and ignores late onEnd', () => {
    renderImmersive();
    fireEvent.click(screen.getByLabelText('Interrupt coach'));
    expect(coach.stopCoachAudio).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        silenceMs: 3000,
        noiseGate: true,
        requireSpeech: true,
      }),
    );

    act(() => { activeHandlers?.onEnd?.(); });
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  test('empty recording rebases silence timer instead of immediately firing 9s nudge, while true silence still nudges', () => {
    jest.useFakeTimers();
    try {
      renderImmersive();
      act(() => { activeHandlers?.onEnd?.(); });
      expect(mockStart).toHaveBeenCalledTimes(1);

      // Advance 8s, then an empty recording completes -> rebases promptFinishedAt
      act(() => { jest.advanceTimersByTime(8000); });
      act(() => { mockStart.mock.calls[0][0]('', true); });

      // 2s later (10s total, but only 2s since empty recording): nudge must NOT fire yet
      act(() => { jest.advanceTimersByTime(2000); });
      expect(coach.playCoachSpeech).toHaveBeenCalledTimes(1);

      // After a full 9s of genuine silence from rebase, 9s nudge fires
      act(() => { jest.advanceTimersByTime(7500); });
      expect(coach.playCoachSpeech).toHaveBeenCalledTimes(2);
      expect(coach.playCoachSpeech.mock.calls[1][0]).toContain('are you here?');
    } finally {
      jest.useRealTimers();
    }
  });

  test('advancing timers beyond 9s and 11s while AI is still speaking does not trigger silence nudges or start listening', () => {
    jest.useFakeTimers();
    try {
      renderImmersive();
      expect(coach.playCoachSpeech).toHaveBeenCalledTimes(1);
      expect(mockStart).not.toHaveBeenCalled();

      // Simulate a long multi-sentence AI response (>12s) still playing (onEnd not yet called)
      act(() => { jest.advanceTimersByTime(15000); });
      expect(coach.playCoachSpeech).toHaveBeenCalledTimes(1);
      expect(mockStart).not.toHaveBeenCalled();

      // Once AI finishes (onEnd fires), listening begins and genuine 9s silence triggers the nudge
      act(() => { activeHandlers?.onEnd?.(); });
      expect(mockStart).toHaveBeenCalledTimes(1);

      act(() => { jest.advanceTimersByTime(9250); });
      expect(coach.playCoachSpeech).toHaveBeenCalledTimes(2);
      expect(coach.playCoachSpeech.mock.calls[1][0]).toContain('are you here?');
    } finally {
      jest.useRealTimers();
    }
  });
});
