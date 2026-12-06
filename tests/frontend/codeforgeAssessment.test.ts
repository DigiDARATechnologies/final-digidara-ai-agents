jest.mock('../../src/lib/codeforgeApi', () => ({
  ASSESSMENT_KIND_LABELS: { hard: 'Hard problem', expert: 'Expert problem', real_world: 'Real-world task' },
  getAssessmentProblem: jest.fn(), finishAssessment: jest.fn(), submitProblem: jest.fn(), runProblem: jest.fn(),
  tutorChat: jest.fn(), ensureSession: jest.fn(), listCourses: jest.fn(), listTechnologies: jest.fn(), listLevelProblems: jest.fn(),
  getProblem: jest.fn(), submitMcqAnswer: jest.fn(),
}));

import * as api from '../../src/lib/codeforgeApi';
import {
  CODEFORGE_PROCTOR_END_ACTION, codeforgeProctorRef, enterAssessment, handleCodeForgeText, keepLiveProctoring,
  startProctoredAssessment, submitCodeForgeCode, type CodeForgeFlowState,
} from '../../src/lib/codeforgeFlow';

/** Starts the assessment and turns the camera on (proctoring session ps-1). */
async function startWatched(...args: Parameters<typeof enterAssessment>) {
  const waiting = await enterAssessment(...args);
  const opened = await startProctoredAssessment(waiting.state, 'ps-1');
  return { state: opened.state, messages: [...waiting.messages, ...opened.messages] };
}

const items = [
  { position: 1, kind: 'hard' as const, best_score: 0, attempts: 0, problem_id: 11, name: 'Matrix Path', slug: 'matrix-path', difficulty: 'Hard' },
  { position: 2, kind: 'expert' as const, best_score: 0, attempts: 0, problem_id: 12, name: 'Task Order', slug: 'task-order', difficulty: 'Hard' },
  { position: 3, kind: 'real_world' as const, best_score: 0, attempts: 0, problem_id: 13, name: 'Fix the Report', slug: 'fix-report', difficulty: 'Hard' },
];
const assessment = {
  id: 5, status: 'in_progress' as const, technology: 'Python', started_at: null, deadline_at: '2026-10-12T15:00:00Z',
  finished_at: null, score: null, passed: null, items,
};
const problem = (position: number) => ({
  id: 10 + position, name: items[position - 1].name, slug: items[position - 1].slug, description: 'Do it.',
  difficulty: 'Hard', language: 'python', question_type: 'code', max_score: 100, progress: '', best_score: 0, attempts: 0, sequence: 1,
  kind: items[position - 1].kind, position, input_format: 'n', output_format: 'x', constraints: 'small', examples: [], starter_code: '# go\n',
});
const base: CodeForgeFlowState = { step: 'awaiting_problem', sessionToken: 's', courses: [], technologies: [], topics: [], problems: [] };

beforeEach(() => {
  jest.mocked(api.getAssessmentProblem).mockImplementation(async (_s, _id, position) => ({ problem: problem(position) }) as never);
});

test('an assessment waits for the camera before its first problem opens', async () => {
  jest.mocked(api.getAssessmentProblem).mockClear();
  const waiting = await enterAssessment(base, assessment, { slug: 'python', name: 'Python' });
  expect(waiting.state.awaitingCamera).toBe(true);
  expect(waiting.state.problemId).toBeUndefined();
  expect(waiting.messages[0].text).toContain('This assessment is proctored');
  expect(api.getAssessmentProblem).not.toHaveBeenCalled();
  expect(codeforgeProctorRef('chat-1', waiting.state)).toBe('assessment:5');

  const early = await handleCodeForgeText(waiting.state, 'assessment_problem_2');
  expect(early.messages[0].text).toContain('Turn on proctoring');

  const opened = await startProctoredAssessment(waiting.state, 'ps-1');
  expect(api.getAssessmentProblem).toHaveBeenCalledWith('s', 5, 1, 'ps-1');
  expect(opened.state).toMatchObject({ step: 'awaiting_code', problemId: 11, proctorSessionId: 'ps-1', awaitingCamera: false });
});

test('an assessment ended by proctoring closes as not passed', async () => {
  const started = await startWatched(base, assessment, { slug: 'python', name: 'Python' });
  jest.mocked(api.finishAssessment).mockResolvedValue({ assessment: { ...assessment, status: 'terminated', score: 80, passed: false } } as never);
  const ended = await handleCodeForgeText(started.state, CODEFORGE_PROCTOR_END_ACTION);
  expect(api.finishAssessment).toHaveBeenCalledWith('s', 5, 'ps-1');
  expect(ended.state.assessment).toBeUndefined();
  expect(ended.state.proctorSessionId).toBeUndefined();
  expect(ended.messages[0].text).toContain('ended by proctoring');
  expect(ended.messages[0].text).not.toContain('Passed');
});

test('a camera refusal keeps the attempt running instead of ending it', async () => {
  const started = await startWatched(base, assessment, { slug: 'python', name: 'Python' });
  jest.mocked(api.finishAssessment).mockClear();
  jest.mocked(api.getAssessmentProblem).mockRejectedValueOnce(new Error('This is a proctored test: turn on your camera to start.'));
  const refused = await handleCodeForgeText(started.state, 'assessment_problem_2');
  expect(refused.state.assessment?.id).toBe(5);
  expect(refused.messages[0].text).toContain('turn on your camera');
  expect(api.finishAssessment).not.toHaveBeenCalled();
});

test('a camera session id that arrives during a turn is kept', () => {
  const before: CodeForgeFlowState = { ...base, problemId: 1, proctorSitting: 1 };
  const latest = { ...before, proctorSessionId: 'ps-9' };
  expect(keepLiveProctoring(latest, before, { ...before, step: 'awaiting_code' }).proctorSessionId).toBe('ps-9');
  // A new sitting is a new test: the old session does not carry over.
  expect(keepLiveProctoring(latest, before, { ...before, proctorSitting: 2 }).proctorSessionId).toBeUndefined();
});

test('an assessment switches problems, keeps the best score and has no tutor', async () => {
  const started = await startWatched(base, assessment, { slug: 'python', name: 'Python' });
  expect(started.messages[0].text).toContain('Professional assessment · Python: 3 problems');
  expect(started.state.step).toBe('awaiting_code');
  expect(started.state.problemId).toBe(11);
  expect(started.messages[1].options?.map((o) => o.value)).toEqual(['assessment_problem_2', 'assessment_problem_3', 'finish_assessment']);

  const tutor = await handleCodeForgeText(started.state, 'explain_error');
  expect(tutor.messages[0].text).toContain('The AI tutor is off');
  const hint = await handleCodeForgeText(started.state, 'tutor_hint');
  expect(hint.messages[0].text).toContain('The AI tutor is off');
  expect(api.tutorChat).not.toHaveBeenCalled();

  jest.mocked(api.submitProblem).mockResolvedValue({ submissionId: 1, mode: 'submit', status: 'Wrong Answer', score: 60, passedTests: 3, totalTests: 5, tests: [] });
  const submitted = await submitCodeForgeCode(started.state, 'print(1)');
  expect(submitted.state.assessment?.items[0].best_score).toBe(60);
  expect(submitted.messages[0].text).toContain('Best for this problem: 60/100');

  const second = await handleCodeForgeText(submitted.state, 'assessment_problem_2');
  expect(second.state.problemId).toBe(12);
  expect(second.messages[0].text).toContain('Problem 2 of 3 · Expert problem');
});

test('finishing shows the result and leaves the assessment', async () => {
  const started = await startWatched(base, assessment, { slug: 'python', name: 'Python' });
  jest.mocked(api.finishAssessment).mockResolvedValue({ assessment: { ...assessment, status: 'submitted', score: 73.3, passed: true,
    items: items.map((i, n) => ({ ...i, best_score: [100, 60, 60][n] })) } } as never);
  const done = await handleCodeForgeText(started.state, 'finish_assessment');
  expect(done.state.assessment).toBeUndefined();
  expect(done.messages[0].text).toContain('✅ Passed with 73.3/100.');
  expect(done.messages[0].text).toContain('Problem 3 (Real-world task): 60/100');
});

test('HTML assessments are multiple-choice: each question is answered once', async () => {
  const mcqItems = [1, 2].map((position) => ({ ...items[position - 1], question_type: 'mcq' as const }));
  jest.mocked(api.getAssessmentProblem).mockImplementation(async (_s, _id, position) => ({ problem: {
    ...problem(position), question_type: 'mcq', language: 'html', description: `Question ${position}?`,
    options: { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
  } }) as never);
  const started = await startWatched(base, { ...assessment, technology: 'HTML', items: mcqItems }, { slug: 'html', name: 'HTML' });
  expect(started.messages[0].text).toContain('HTML: 2 questions');
  expect(started.state.step).toBe('awaiting_mcq_answer');
  expect(started.messages[1].text).toContain('Question 1 of 2 · Hard question');
  expect(started.messages[1].options?.map((o) => o.value)).toEqual(['A', 'B', 'C', 'D', 'assessment_problem_2', 'finish_assessment']);

  jest.mocked(api.submitMcqAnswer).mockResolvedValue({ status: 'Wrong Answer', score: 0, isCorrect: false, correctKey: 'C', explanation: 'Because.' } as never);
  const answered = await handleCodeForgeText(started.state, 'B');
  expect(api.submitMcqAnswer).toHaveBeenCalledWith('s', 11, 'B', 'ps-1');
  expect(answered.messages[0].text).toContain('The answer was C.');
  expect(answered.state.assessment?.items[0].attempts).toBe(1);

  const back = await handleCodeForgeText(answered.state, 'assessment_problem_1');
  expect(back.state.step).toBe('awaiting_problem');
  expect(back.messages[0].text).toContain('You have already answered this question.');
});
