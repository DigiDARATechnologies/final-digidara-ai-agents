import { AgentSpeechTracker, ECHO_TAIL_WINDOW_MS, isAgentTextEcho } from '../../src/lib/agentSpeechEcho';

describe('AgentSpeechTracker & centralized echo protection', () => {
  test('rejects arbitrary feedback echoes including "correct", "clearly explained", "thank you", and "let\'s continue"', () => {
    const tracker = new AgentSpeechTracker();
    const feedback = 'Correct! You clearly explained how closures capture outer variables. Thank you. Let’s continue to the next question.';
    const id = tracker.start(feedback, 1_000);

    // Partial interim & final echoes of arbitrary feedback wording
    expect(tracker.isEcho('Correct! You clearly explained', [], 1_500)).toBe(true);
    expect(tracker.isEcho('thank you', [], 2_000)).toBe(true);
    expect(tracker.isEcho("let's continue", [], 2_200)).toBe(true);
    expect(tracker.isEcho('closures capture outer variables', [], 2_500)).toBe(true);

    // Genuine candidate interruption with distinct cue is NOT rejected
    expect(tracker.isEcho('Wait, I have a doubt.', [], 2_600)).toBe(false);
    expect(tracker.isEcho('Can you repeat?', [], 2_700)).toBe(false);

    tracker.end(id, 3_000);
  });

  test('rejects long explanation echoes with minor ASR variations', () => {
    const explanation = 'A RESTful API uses standard HTTP methods like GET and POST to exchange JSON data between a frontend client and a backend server.';
    expect(
      isAgentTextEcho(
        'RESTful API uses standard HTTP methods like GET and POST to exchange JSON data between frontend client and backend',
        explanation,
      ),
    ).toBe(true);
  });

  test('rejects delayed recognition results from previous TTS across rapid feedback-to-question transitions', () => {
    const tracker = new AgentSpeechTracker();
    const feedbackId = tracker.start('Not exactly. HTML defines page structure rather than server routing.', 1_000);
    tracker.end(feedbackId, 4_000);

    // Next question starts immediately
    tracker.start('Question 5 of 5: What is state in React?', 4_050);

    // Delayed ASR result from previous feedback still rejected within echo-tail window
    expect(tracker.isEcho('HTML defines page structure rather than server routing', [], 6_500)).toBe(true);

    // Candidate's actual answer to Q5 is not rejected
    expect(tracker.isEcho('State stores component data that changes over time.', [], 7_000)).toBe(false);

    // After echo-tail window expires, old ended feedback is no longer treated as active echo
    expect(
      tracker.isEcho('HTML defines page structure rather than server routing', [], 4_000 + ECHO_TAIL_WINDOW_MS + 1),
    ).toBe(false);
  });

  test('tracks progress and cancellation while keeping cancelled utterance in echo-tail window', () => {
    const tracker = new AgentSpeechTracker();
    const id = tracker.start('Okay, we will skip this question and move on.', 1_000);
    tracker.updateProgress(id, 'skip this question and move on.');
    tracker.cancel(id, 2_000);

    expect(tracker.isEcho('skip this question', [], 2_500)).toBe(true);
    expect(tracker.isEcho('Wait, I have a doubt.', [], 2_500)).toBe(false);
  });
});
