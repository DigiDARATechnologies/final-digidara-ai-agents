/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { GdLiveRoom } from "../../src/components/GdLiveRoom";
import * as coachVoice from "../../src/lib/coachVoice";

jest.mock("../../src/lib/coachVoice", () => ({
  playCoachSpeech: jest.fn(),
  stopCoachAudio: jest.fn(),
}));

const mockedPlay = coachVoice.playCoachSpeech as jest.Mock;

describe("GdLiveRoom audio-first three-participant discussion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("speaks Arjun then Meera sequentially without overlap, then unlocks mic, with transcript collapsed by default", () => {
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

    // Transcript is collapsed by default: long AI paragraphs are not shown
    expect(screen.queryByTestId("gd-transcript-drawer")).not.toBeInTheDocument();
    expect(screen.getByText("Arjun")).toBeInTheDocument();
    expect(screen.getByText("Meera")).toBeInTheDocument();
    expect(screen.getByText("Asha")).toBeInTheDocument();

    // Only Arjun has started speaking so far (no overlapping Meera call)
    expect(mockedPlay).toHaveBeenCalledTimes(1);
    expect(mockedPlay).toHaveBeenNthCalledWith(
      1,
      "Arjun opening statement.",
      expect.objectContaining({ speakerGender: "male" }),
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
      expect.objectContaining({ speakerGender: "female" }),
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

    // Optional transcript opens on demand
    fireEvent.click(screen.getByRole("button", { name: /view transcript/i }));
    expect(screen.getByTestId("gd-transcript-drawer")).toBeInTheDocument();
  });
});
