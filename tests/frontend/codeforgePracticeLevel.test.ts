// A Hard or Professional learner going back to easier problems practises them
// at that problem's level: Beginner rules on Easy (every hint, copy/paste off,
// tab warnings, no camera), Medium rules on Medium. Their own practice is unchanged.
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
  codeforgeGuardActive, codeforgeProctorRef, codeforgeTabWarningsAllowed, countTabSwitch, handleCodeForgeText,
  practiceLevel, runCodeForgeCode, type CodeForgeFlowState,
} from '../../src/lib/codeforgeFlow';
import { setLearnerContext } from '../../src/lib/learnerContext';

const mocked = jest.mocked(api);
const at = (level: string) => setLearnerContext({ profile: {}, levels: [{ agent_name: 'codeforge_agent', level }] } as never);

function summary(slug: string, difficulty: 'Easy' | 'Medium' | 'Hard') {
  return { id: 7, name: slug, slug, description: '', difficulty, language: 'python', question_type: 'code' as const,
    max_score: 100, progress: 'Attempted', best_score: 0, attempts: 1, sequence: 1, topic_slug: 'basics' };
}

const solving = (difficulty?: string): CodeForgeFlowState => ({
  step: 'awaiting_code', sessionToken: 't', courses: [], technologies: [], topics: [], problems: [],
  courseSlug: 'python-full-stack', technologySlug: 'python', technologyName: 'Python',
  problemSlug: 'first', problemId: 7, proctorSitting: 1, problemDifficulty: difficulty,
});

beforeEach(() => {
  jest.clearAllMocks();
  at('professional');
});

test('the practice level drops to an easier problem\'s level, never above the learner', () => {
  expect(practiceLevel({ problemDifficulty: 'Easy' })).toBe('beginner');
  expect(practiceLevel({ problemDifficulty: 'Medium' })).toBe('medium');
  expect(practiceLevel({ problemDifficulty: 'Hard' })).toBe('professional');
  expect(practiceLevel({})).toBe('professional');
  at('hard');
  expect(practiceLevel({ problemDifficulty: 'Easy' })).toBe('beginner');
  expect(practiceLevel({ problemDifficulty: 'Hard' })).toBe('hard');
  at('beginner');
  expect(practiceLevel({ problemDifficulty: 'Hard' })).toBe('beginner');
});

test('a Professional learner on an Easy problem gets Beginner integrity rules, no camera', () => {
  const state = solving('Easy');
  expect(codeforgeProctorRef('chat-1', state)).toBeNull();
  expect(codeforgeGuardActive(state)).toBe(true);
  expect(codeforgeTabWarningsAllowed(state)).toBe(5);
  expect(countTabSwitch(state).allowed).toBe(5);
});

test('on a Medium problem the Medium rules apply', () => {
  const state = solving('Medium');
  expect(codeforgeProctorRef('chat-1', state)).toBeNull();
  expect(codeforgeTabWarningsAllowed(state)).toBe(3);
});

test('their own Hard practice, and old chats without a difficulty, stay camera-proctored', () => {
  expect(codeforgeProctorRef('chat-1', solving('Hard'))).toBe('practice:chat-1:1');
  expect(codeforgeGuardActive(solving('Hard'))).toBe(false);
  expect(codeforgeProctorRef('chat-1', solving(undefined))).toBe('practice:chat-1:1');
});

test('an assessment is proctored whatever was practised before', () => {
  const state = { ...solving('Easy'), assessment: { id: 5, deadline: null, technology: 'python', items: [], position: 1 } };
  expect(codeforgeProctorRef('chat-1', state)).toBe('assessment:5');
  expect(codeforgeGuardActive(state)).toBe(false);
});

test('opening an Easy problem says Beginner rules apply and remembers the difficulty', async () => {
  mocked.getProblem.mockResolvedValue({ problem: { ...summary('first', 'Easy'), input_format: 'n', output_format: 'x',
    constraints: '', examples: [], starter_code: '' } } as never);
  const listing: CodeForgeFlowState = { ...solving(), step: 'awaiting_problem', problemId: undefined, problems: [summary('first', 'Easy')] };
  const { state, messages } = await handleCodeForgeText(listing, 'first');
  expect(state.problemDifficulty).toBe('Easy');
  expect(codeforgeProctorRef('chat-1', state)).toBeNull();
  expect(messages[0].text).toContain('Practising at Beginner level');
  expect(messages[0].text).toContain('Copy and paste are off');
  expect(messages[0].text).not.toContain('camera');
  expect(messages[0].text).toContain("I'll guide you step by step");
});

test('failed runs on an Easy problem offer a hint, as for a Beginner', async () => {
  mocked.runProblem.mockResolvedValue({ submissionId: 3, mode: 'run', status: 'Wrong Answer', score: 0, passedTests: 0,
    totalTests: 1, tests: [] } as never);
  const first = await runCodeForgeCode(solving('Easy'), 'x');
  const second = await runCodeForgeCode(first.state, 'x');
  expect(second.messages[0].text).toContain('Still stuck after 2 tries');
  const hard = await runCodeForgeCode({ ...solving('Hard'), failedRuns: 5 }, 'x');
  expect(hard.messages[0].text).not.toContain('Still stuck');
});
