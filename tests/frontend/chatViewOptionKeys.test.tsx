/**
 * @jest-environment jsdom
 */
jest.mock("../../src/lib/communicationApi", () => ({}));
jest.mock("../../src/lib/voiceApiBase", () => ({ VOICE_API_BASE: "http://api.test" }));
jest.mock("../../src/lib/voiceEngine", () => ({
  isSpeaking: () => false,
  speakNatural: jest.fn(),
  stopSpeaking: jest.fn(),
}));
jest.mock("../../src/components/VoiceConversation", () => ({
  VoiceConversation: () => null,
}));

import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import ChatView from "../../src/components/ChatView";
import { MENU_OPTIONS } from "../../src/lib/communicationFlow";

jest.mock("../../src/hooks/useSpeechRecognition", () => () => ({
  listening: false,
  transcribing: false,
  error: "",
  recordingMode: false,
  supported: true,
  start: jest.fn(),
  stop: jest.fn(),
  cancel: jest.fn(),
}));

jest.mock("../../src/lib/coachVoice", () => ({
  playCoachSpeech: jest.fn(),
  stopCoachAudio: jest.fn(),
}));

describe("ChatView option keys", () => {
  test("renders post-speaking options sharing value 'speaking' without React duplicate key warnings", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const options = [
      { label: "🚀 Start Recommended Practice", value: "speaking", description: "Start your recommended next session" },
      { label: "📄 Download PDF Report", value: "download_speaking_pdf", description: "Download your detailed speaking analysis PDF" },
      ...MENU_OPTIONS,
    ];

    render(
      <ChatView
        agent={{
          id: "communication-coach",
          name: "Communication Coach",
          role: "Coach",
          desc: "Practice English",
          icon: "mic",
          color: "#0e90b4",
          kind: "communication",
          category: ["Communication"],
          rating: 4.9,
        } as any}
        chat={{
          id: "c1",
          agentId: "communication-coach",
          title: "Speaking",
          updatedAt: Date.now(),
          messages: [{ role: "agent", text: "Session complete!", time: "10:00", options }],
        }}
        user={{ id: "u1", name: "Asha", email: "asha@example.com", initial: "A" } as any}
        typing={false}
        attachEnabled={false}
        pendingFiles={[]}
        onAttachFiles={jest.fn()}
        onRemovePendingFile={jest.fn()}
        onAttachDisabled={jest.fn()}
        onBack={jest.fn()}
        onSend={jest.fn()}
        onChooseOption={jest.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /start recommended practice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /speaking practice/i })).toBeInTheDocument();

    const dupKeyWarnings = errorSpy.mock.calls.filter((args) =>
      args.some((arg) => String(arg).includes("same key")),
    );
    expect(dupKeyWarnings).toHaveLength(0);
    errorSpy.mockRestore();
  });
});
