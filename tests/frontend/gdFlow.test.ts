import { MENU_OPTIONS, handleCommunicationText, openCommunicationChat } from "../../src/lib/communicationFlow";
import * as api from "../../src/lib/communicationApi";

jest.mock("../../src/lib/communicationApi", () => ({
  bridgeIdentity: jest.fn(),
  getGdTopics: jest.fn(),
  startGd: jest.fn(),
  respondGd: jest.fn(),
  endGd: jest.fn(),
  downloadGdReportPdf: jest.fn(),
  downloadSpeakingReportPdf: jest.fn(),
  downloadWritingReportPdf: jest.fn(),
  finishWritingChat: jest.fn(),
  endPronunciationSession: jest.fn(),
  endSpeaking: jest.fn(),
  endWriting: jest.fn(),
  getDailyChallengeToday: jest.fn(),
  getDashboard: jest.fn(),
  getHistory: jest.fn(),
  respondSpeaking: jest.fn(),
  respondWriting: jest.fn(),
  startPronunciationAttempt: jest.fn(),
  startPronunciationSession: jest.fn(),
  startSpeaking: jest.fn(),
  startWriting: jest.fn(),
  writingChat: jest.fn(),
  submitPronunciation: jest.fn(),
}));

const mockedApi = api as jest.Mocked<typeof api>;

describe("Group Discussion frontend flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedApi.bridgeIdentity.mockResolvedValue({
      authToken: "jwt-gd-1",
      user: { id: 1, name: "Asha Kumar", email: "asha@example.com", total_xp: 0 },
    });
  });

  test("includes Group Discussion in MENU_OPTIONS without removing existing modes", () => {
    const values = MENU_OPTIONS.map((o) => o.value);
    expect(values).toEqual(expect.arrayContaining(["speaking", "writing", "pronunciation", "group_discussion"]));
  });

  test("completes a multi-round Group Discussion and offers PDF download", async () => {
    mockedApi.getGdTopics.mockResolvedValue({
      success: true,
      difficulty: "medium",
      topics: [{ title: "AI Tools in Education", description: "Debate AI in classrooms", source: "predefined" }],
    });
    mockedApi.startGd.mockResolvedValue({
      success: true,
      session_id: 42,
      session: { id: 42 },
      current_round: 1,
      total_rounds: 2,
      turns: [
        { id: 1, session_id: 42, round_number: 1, sequence_order: 1, speaker: "agent_1", content: "Arjun opening." },
        { id: 2, session_id: 42, round_number: 1, sequence_order: 2, speaker: "agent_2", content: "Meera reply." },
      ],
    });
    mockedApi.respondGd
      .mockResolvedValueOnce({
        success: true,
        done: false,
        session_id: 42,
        status: "in_progress",
        current_round: 2,
        total_rounds: 2,
        new_turns: [
          { id: 3, session_id: 42, round_number: 1, sequence_order: 3, speaker: "human", content: "My R1 point." },
          { id: 4, session_id: 42, round_number: 2, sequence_order: 4, speaker: "agent_1", content: "Arjun R2." },
          { id: 5, session_id: 42, round_number: 2, sequence_order: 5, speaker: "agent_2", content: "Meera R2." },
        ],
      })
      .mockResolvedValueOnce({
        success: true,
        done: true,
        session_id: 42,
        status: "completed",
        current_round: 2,
        total_rounds: 2,
        new_turns: [{ id: 6, session_id: 42, round_number: 2, sequence_order: 6, speaker: "human", content: "My R2 point." }],
        summary: {
          human_turns_count: 2,
          scores_100: { overall: 84, grammar: 82, fluency: 85 },
          summary_feedback: "Well structured arguments.",
        },
      });

    const opened = await openCommunicationChat({ id: "u1", name: "Asha Kumar", email: "asha@example.com" } as any);
    const stepDiff = await handleCommunicationText(opened.state, "group_discussion");
    expect(stepDiff.state.step).toBe("awaiting_gd_difficulty");

    const stepTopic = await handleCommunicationText(stepDiff.state, "medium");
    expect(stepTopic.state.step).toBe("awaiting_gd_topic");

    const stepStart = await handleCommunicationText(stepTopic.state, "gd_topic_0");
    expect(stepStart.state.step).toBe("gd_turn");
    expect(stepStart.state.activeModule).toBe("gd");
    expect(stepStart.messages[0].text).toContain("Arjun (Proponent)");
    expect(stepStart.messages[0].text).toContain("Meera (Challenger)");

    const r1 = await handleCommunicationText(stepStart.state, "My R1 point.");
    expect(r1.state.step).toBe("gd_turn");
    expect(r1.messages[0].text).toContain("Round 2 of 2");

    const r2 = await handleCommunicationText(r1.state, "My R2 point.");
    expect(r2.state.step).toBe("main_menu");
    expect(r2.messages[0].text).toContain("Group Discussion Complete");
    expect(r2.messages[0].options?.some((o) => o.value === "download_gd_pdf")).toBe(true);
  });
});
