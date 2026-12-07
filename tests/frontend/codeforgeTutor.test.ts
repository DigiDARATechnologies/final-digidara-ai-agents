jest.mock('../../src/lib/codeforgeApi', () => ({
  runProblem: jest.fn(),
  submitProblem: jest.fn(),
  submitMcqAnswer: jest.fn(),
  getProblem: jest.fn(),
  listLevelProblems: jest.fn(),
  tutorChat: jest.fn(),
}));
jest.mock('../../src/lib/learnerApi', () => ({
  fetchReadiness: jest.fn(),
  fetchLearnerSummary: jest.fn(),
}));

import * as api from '../../src/lib/codeforgeApi';
import {
  CODEFORGE_PROCTOR_END_ACTION, CODEFORGE_TAB_LIMIT_ACTION, codeforgeGuardActive, codeforgeProctorRef, codeforgeTabWarningsAllowed,
  countTabSwitch, handleCodeForgeText, runCodeForgeCode, tabWarningText, type CodeForgeFlowState,
} from '../../src/lib/codeforgeFlow';
import { setLearnerContext } from '../../src/lib/learnerContext';

const mocked = jest.mocked(api);
const at = (level: string) => setLearnerContext({ profile: {}, levels: [{ agent_name: 'codeforge_agent', level }] } as never);

function summary(slug: string) {
  return { id: slug.length, name: slug, slug, description: '', difficulty: 'Hard' as const, language: 'python', question_type: 'code' as const,
    max_score: 100, progress: 'Attempted', best_score: 0, attempts: 1, sequence: 1, topic_slug: 'basics' };
}

const solving: CodeForgeFlowState = {
  step: 'awaiting_code', sessionToken: 't', courses: [], technologies: [], topics: [],
  problems: [summary('first'), summary('second')], courseSlug: 'python-full-stack', technologySlug: 'python', technologyName: 'Python',
  problemSlug: 'first', problemId: 7, proctorSessionId: 'ps-1', proctorSitting: 1,
};

const policy = (over: Record<string, unknown> = {}) => ({
  level: 'beginner', maxHint: 4, ladder: [1, 2, 3, 4], hintNames: { 1: 'Understand', 2: 'Approach', 3: 'Steps', 4: 'Pinpoint' },
  codeAllowed: true, stepsAllowed: true, offerHintAfterFailures: 2, dailyReplyLimit: 10, hintsGiven: 1, repliesLeftToday: 9,
  nextHint: { available: true, needsRun: false, level: 2 }, ...over,
});
const reply = (over: Record<string, unknown> = {}) => ({
  source: 'ai', hintLevel: 1, hintName: 'Understand', message: 'The task asks for the sum.', steps: [], checkQuestion: 'What is 2 + 3?',
  focusLine: null, code: null, fullSolutionAllowed: false, ...over,
});
const failedRun = { submissionId: 3, mode: 'run', status: 'Wrong Answer', score: 0, passedTests: 0, totalTests: 1, tests: [] } as never;

beforeEach(() => {
  jest.clearAllMocks();
  at('beginner');
});

test('"I\'m stuck" asks the tutor for the next hint and offers the one after', async () => {
  mocked.tutorChat.mockResolvedValue({ reply: reply(), atLimit: false, policy: policy() } as never);
  const { messages } = await handleCodeForgeText(solving, 'tutor_hint');
  expect(mocked.tutorChat).toHaveBeenCalledWith('t', 7, 'hint', undefined);
  expect(messages[0].text).toContain('Hint 1: Understand');
  expect(messages[0].text).toContain('🤔 What is 2 + 3?');
  expect(messages[0].options?.map((o) => [o.value, o.label])).toEqual([['tutor_hint', '💡 Next hint: Approach']]);
});

test('a Pinpoint hint shows the exact line, and the fix only when the level allows code', async () => {
  mocked.tutorChat.mockResolvedValue({
    reply: reply({ hintLevel: 4, hintName: 'Pinpoint', focusLine: 4, code: 'return a + b' }), atLimit: true,
    policy: policy({ hintsGiven: 4, nextHint: { available: false, needsRun: false, level: null } }),
  } as never);
  const { messages } = await handleCodeForgeText(solving, 'tutor_hint');
  expect(messages[0].text).toContain('📍 Look at line 4 of your code.');
  expect(messages[0].text).toContain('return a + b');
  expect(messages[0].text).toContain('That was the last hint');
  expect(messages[0].options).toBeUndefined();
});

test('at Hard the last hint says the fix is the learner\'s to find', async () => {
  at('hard');
  mocked.tutorChat.mockResolvedValue({
    reply: reply({ hintLevel: 4, hintName: 'Pinpoint', focusLine: 4 }), atLimit: true,
    policy: policy({ level: 'hard', ladder: [1, 2, 4], codeAllowed: false, nextHint: { available: false, needsRun: false, level: null } }),
  } as never);
  const { messages } = await handleCodeForgeText(solving, 'tutor_hint');
  expect(messages[0].text).toContain('📍 Look at line 4');
  expect(messages[0].text).toContain('the fix is yours to find');
});

test('the next hint waits for a run, and the server\'s reason is shown as it is', async () => {
  mocked.tutorChat.mockResolvedValueOnce({
    reply: reply({ hintLevel: 2, hintName: 'Approach' }), atLimit: false,
    policy: policy({ nextHint: { available: false, needsRun: true, level: 3 } }),
  } as never);
  const waiting = await handleCodeForgeText(solving, 'tutor_hint');
  expect(waiting.messages[0].text).toContain('the next hint opens after your next run');
  expect(waiting.messages[0].options).toBeUndefined();

  mocked.tutorChat.mockRejectedValueOnce(new Error('Try the last hint first: run your code, then ask for the next hint.'));
  const refused = await handleCodeForgeText(solving, 'tutor_hint');
  expect(refused.messages[0].text).toBe('💡 Try the last hint first: run your code, then ask for the next hint.');
});

test('typing while coding asks the tutor, and "Explain this error" is a question too', async () => {
  mocked.tutorChat.mockResolvedValue({ reply: reply(), atLimit: false, policy: policy() } as never);
  await handleCodeForgeText(solving, 'why does my loop stop early?');
  expect(mocked.tutorChat).toHaveBeenLastCalledWith('t', 7, 'question', 'why does my loop stop early?');

  await handleCodeForgeText({ ...solving, lastResult: failedRun }, 'explain_error');
  expect(mocked.tutorChat).toHaveBeenLastCalledWith('t', 7, 'question', expect.stringContaining('Explain the error'));
});

test('Beginner is offered a hint after 2 failed runs; runs carry the camera session', async () => {
  mocked.runProblem.mockResolvedValue(failedRun);
  const first = await runCodeForgeCode(solving, 'x');
  expect(mocked.runProblem).toHaveBeenCalledWith('t', 7, 'x', 'ps-1');
  expect(first.messages[0].text).not.toContain('Still stuck');
  expect(first.messages[0].options?.[0].value).toBe('tutor_hint');
  const second = await runCodeForgeCode(first.state, 'x');
  expect(second.state.failedRuns).toBe(2);
  expect(second.messages[0].text).toContain('Still stuck after 2 tries');
});

test('Hard is not pushed towards hints after failed runs', async () => {
  at('hard');
  mocked.runProblem.mockResolvedValue(failedRun);
  const result = await runCodeForgeCode({ ...solving, failedRuns: 5 }, 'x');
  expect(result.messages[0].text).not.toContain('Still stuck');
});

test('a run refused for the camera says to turn it on', async () => {
  mocked.runProblem.mockRejectedValue(new Error('This is a proctored test: turn on your camera to start.'));
  const result = await runCodeForgeCode(solving, 'x');
  expect(result.messages[0].text).toContain('turn on your camera in the Proctored panel');
});

test('only Hard and Professional practice is proctored; Beginner and Medium get the browser guard', () => {
  at('beginner');
  expect(codeforgeProctorRef('chat-1', solving)).toBeNull();
  expect(codeforgeGuardActive(solving)).toBe(true);
  at('medium');
  expect(codeforgeProctorRef('chat-1', solving)).toBeNull();
  at('hard');
  expect(codeforgeProctorRef('chat-1', solving)).toBe('practice:chat-1:1');
  expect(codeforgeGuardActive(solving)).toBe(false);
  at('professional');
  expect(codeforgeProctorRef('chat-1', { ...solving, proctorSitting: 3 })).toBe('practice:chat-1:3');
  expect(codeforgeProctorRef('chat-1', { ...solving, problemId: undefined })).toBeNull();
});

test('3 warnings end a Hard practice test: a new sitting starts on a different problem', async () => {
  at('hard');
  mocked.getProblem.mockResolvedValue({ problem: { ...summary('second'), id: 8, input_format: 'n', output_format: 'x', constraints: '', examples: [], starter_code: '' } } as never);
  const { state, messages } = await handleCodeForgeText(solving, CODEFORGE_PROCTOR_END_ACTION);
  expect(messages[0].text).toContain('3 proctoring warnings');
  expect(state.proctorSitting).toBe(2);
  expect(state.proctorSessionId).toBeUndefined();
  expect(state.problemSlug).toBe('second');
  expect(codeforgeProctorRef('chat-1', state)).toBe('practice:chat-1:2');
  expect(messages[1].text).toContain('This is a proctored test');
});

/** Leaves the tab `times` times on the open problem, as the app's guard counts it. */
function leaveTab(state: CodeForgeFlowState, times: number) {
  let current = state;
  let last = countTabSwitch(current);
  for (let n = 0; n < times; n += 1) {
    last = countTabSwitch(current);
    current = last.state;
  }
  return last;
}

test('Beginner gets 5 tab-switch warnings: the 6th switch closes the problem', () => {
  at('beginner');
  expect(codeforgeTabWarningsAllowed()).toBe(5);
  const fifth = leaveTab(solving, 5);
  expect(fifth).toMatchObject({ count: 5, allowed: 5, overLimit: false });
  expect(tabWarningText(5, 5)).toContain('Warning 5 of 5');
  expect(tabWarningText(5, 5)).toContain('Leave once more and this problem closes.');
  expect(tabWarningText(4, 5)).not.toContain('Leave once more');
  expect(countTabSwitch(fifth.state).overLimit).toBe(true);
});

test('Medium gets 3 tab-switch warnings: the 4th switch closes the problem', () => {
  at('medium');
  expect(codeforgeTabWarningsAllowed()).toBe(3);
  expect(leaveTab(solving, 3).overLimit).toBe(false);
  expect(leaveTab(solving, 4)).toMatchObject({ count: 4, overLimit: true });
});

test('Hard and Professional have no tab count: the camera proctoring handles them', () => {
  at('hard');
  expect(codeforgeTabWarningsAllowed()).toBeNull();
  at('professional');
  expect(codeforgeTabWarningsAllowed()).toBeNull();
});

test('the count belongs to the open problem: another problem starts again from 0', () => {
  at('medium');
  const onFirst = leaveTab(solving, 3).state;
  expect(countTabSwitch({ ...onFirst, problemId: 8 }).count).toBe(1);
});

test('going over the limit closes the problem and offers to start it again', async () => {
  at('beginner');
  const counted = leaveTab({ ...solving, problemName: 'First' }, 6).state;
  const { state, messages } = await handleCodeForgeText(counted, CODEFORGE_TAB_LIMIT_ACTION);
  expect(state.step).toBe('awaiting_problem');
  expect(state.tabWarnings).toBeUndefined();
  expect(codeforgeGuardActive(state)).toBe(false);
  expect(messages[0].text).toContain('You left the tab 6 times');
  expect(messages[0].options?.[0]).toEqual({ label: 'Start First again', value: 'first' });
  expect(messages[0].options?.filter((o) => o.value === 'first')).toHaveLength(1);

  mocked.getProblem.mockResolvedValue({ problem: { ...summary('first'), id: 7, input_format: 'n', output_format: 'x', constraints: '', examples: [], starter_code: '' } } as never);
  const again = await handleCodeForgeText(state, 'first');
  expect(again.state.step).toBe('awaiting_code');
  expect(again.messages[0].text).toContain('after 5 warnings, leaving once more closes the problem');
});

test('a late limit signal after the problem closed does nothing', async () => {
  const closed = { ...solving, step: 'awaiting_problem' as const };
  const { state, messages } = await handleCodeForgeText(closed, CODEFORGE_TAB_LIMIT_ACTION);
  expect(state).toBe(closed);
  expect(messages).toEqual([]);
});
