/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { GdLiveRoom } from "../../src/components/GdLiveRoom";
import * as coachVoice from "../../src/lib/coachVoice";

jest.mock("../../src/lib/coachVoice", () => ({
  playCoachSpeech: jest.fn(),
  stopCoachAudio: jest.fn(),
}));

const mockedPlay = coachVoice.playCoachSpeech as jest.Mock;
const mockedStop = coachVoice.stopCoachAudio as jest.Mock;

describe("GdLiveRoom audio-first three-participant discussion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("speaks Arjun (onyx, 0.92) then Meera (nova, 0.92) sequentially, unlocks mic, and does not replay on re-render", () => {
    const callbacks: Array<{ onStart?: () => void; onEnd?: () => void }> = [];
    mockedPlay.mockImplementation((_text, opts) => {
      callbacks.push(opts || {});
      opts?.onStart?.();
    });

    const onToggleMic = jest.fn();
    const turns = [
      { id: 1, session_id: 10, round_number: 1, sequence_order: 1, speaker: "agent_1", content: "Arjun opening statement." },
      { id: 2, session_id: 10, round_number: 1, sequence_order: 2, speaker: "agent_2", content: "Meera counterargument." },
    ];

    render(
      <GdLiveRoom
        topic="AI Tools in Education"
        round={1}
        totalRounds={3}
        turns={turns}
        newTurns={turns}
        userName="Asha"
        typing={false}
        listening={false}
        transcribing={false}
        onToggleMic={onToggleMic}
        onEndSession={jest.fn()}
      />,
    );

    expect(screen.queryByTestId("gd-transcript-drawer")).not.toBeInTheDocument();
    expect(mockedPlay).toHaveBeenCalledTimes(1);
    expect(mockedPlay).toHaveBeenNthCalledWith(
      1,
      "Arjun opening statement.",
      expect.objectContaining({ voiceName: "onyx", speakerGender: "male", rate: 0.92 }),
    );
    expect(screen.getByText("Arjun is speaking...")).toBeInTheDocument();
    const micBtn = screen.getByRole("button", { name: /speak in group discussion/i });
    expect(micBtn).toBeDisabled();

    // Arjun finishes -> Meera starts
    act(() => {
      callbacks[0].onEnd?.();
      jest.advanceTimersByTime(250);
    });
    expect(mockedPlay).toHaveBeenCalledTimes(2);
    expect(mockedPlay).toHaveBeenNthCalledWith(
      2,
      "Meera counterargument.",
      expect.objectContaining({ voiceName: "nova", speakerGender: "female", rate: 0.92 }),
    );
    expect(screen.getByText("Meera is speaking...")).toBeInTheDocument();
    expect(micBtn).toBeDisabled();

    // Meera finishes -> Human turn unlocks mic
    act(() => {
      callbacks[1].onEnd?.();
      jest.advanceTimersByTime(250);
    });
    expect(screen.getByText("Your turn — tap the microphone to join the discussion.")).toBeInTheDocument();
    expect(micBtn).not.toBeDisabled();
    fireEvent.click(micBtn);
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    // Toggling transcript re-renders without replaying already completed AI turns
    fireEvent.click(screen.getByRole("button", { name: /view transcript/i }));
    expect(screen.getByTestId("gd-transcript-drawer")).toBeInTheDocument();
    expect(mockedPlay).toHaveBeenCalledTimes(2);
  });

  test("survives React StrictMode mount/cleanup/remount and plays Arjun then Meera without permanent silence", () => {
    const callbacks: Array<{ onStart?: () => void; onEnd?: () => void }> = [];
    mockedPlay.mockImplementation((_text, opts) => {
      callbacks.push(opts || {});
      opts?.onStart?.();
    });

    const turns = [
      { id: 11, session_id: 10, round_number: 1, sequence_order: 1, speaker: "agent_1", content: "Arjun StrictMode opener." },
      { id: 12, session_id: 10, round_number: 1, sequence_order: 2, speaker: "agent_2", content: "Meera StrictMode reply." },
    ];

    render(
      <StrictMode>
        <GdLiveRoom
          topic="Remote Work"
          round={1}
          totalRounds={3}
          turns={turns}
          newTurns={turns}
          userName="Asha"
          typing={false}
          listening={false}
          transcribing={false}
          onToggleMic={jest.fn()}
          onEndSession={jest.fn()}
        />
      </StrictMode>,
    );

    // StrictMode ran mount -> cleanup (stopCoachAudio) -> remount (playCoachSpeech for Arjun again)
    expect(mockedStop).toHaveBeenCalled();
    expect(mockedPlay.mock.calls.length).toBeGreaterThanOrEqual(2);
    const lastCall = callbacks[callbacks.length - 1];

    act(() => {
      lastCall.onEnd?.();
      jest.advanceTimersByTime(250);
    });
    expect(mockedPlay).toHaveBeenLastCalledWith(
      "Meera StrictMode reply.",
      expect.objectContaining({ voiceName: "nova", speakerGender: "female", rate: 0.92 }),
    );
  });

  test("reports explicit audio failure and does not silently skip to Meera", () => {
    const callbacks: Array<{ onError?: () => void }> = [];
    mockedPlay.mockImplementation((_text, opts) => {
      callbacks.push(opts || {});
    });

    const turns = [
      { id: 21, session_id: 10, round_number: 1, sequence_order: 1, speaker: "agent_1", content: "Arjun turn." },
      { id: 22, session_id: 10, round_number: 1, sequence_order: 2, speaker: "agent_2", content: "Meera turn." },
    ];

    render(
      <GdLiveRoom
        topic="AI Ethics"
        round={1}
        totalRounds={3}
        turns={turns}
        newTurns={turns}
        userName="Asha"
        typing={false}
        listening={false}
        transcribing={false}
        onToggleMic={jest.fn()}
        onEndSession={jest.fn()}
      />,
    );

    act(() => {
      callbacks[0].onError?.();
      jest.advanceTimersByTime(250);
    });

    expect(mockedPlay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/Audio playback failed for Arjun/i);
  });
});
