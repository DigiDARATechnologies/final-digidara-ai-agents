jest.mock('../../src/lib/mockInterviewApi', () => ({
  ensureMockInterviewSession: jest.fn(),
  answerMockInterviewClosingQuestion: jest.fn(),
  clarifyMockInterviewQuestion: jest.fn(),
  getActiveMockInterview: jest.fn(),
  startMockInterview: jest.fn(),
  submitMockInterviewAnswer: jest.fn(),
  endMockInterview: jest.fn(),
  exitMockInterview: jest.fn(),
}));

import * as api from '../../src/lib/mockInterviewApi';
import { setLearnerContext } from '../../src/lib/learnerContext';
import { createInitialMockInterviewState, FINALIZE_REVEAL_ACTION, handleMockInterviewText, isUnclearConversationTranscript, openMockInterviewChat, startWeakSkillsPracticeState, type MockInterviewFlowState } from '../../src/lib/mockInterviewFlow';

const user = { id: 'u1', name: 'Asha Rao', email: 'asha@example.com', mobile: '', initial: 'A' };
const mocked = api as jest.Mocked<typeof api>;
const withSession = (extra: Partial<MockInterviewFlowState> = {}): MockInterviewFlowState => ({ ...createInitialMockInterviewState(), sessionToken: 'token', ...extra });
async function chooseQuestionCount(state: MockInterviewFlowState, count: '5' | '10' | '15') {
  let result = await handleMockInterviewText(state, user, count);
  if (result.state.step === 'awaiting_confirmation') {
    result = await handleMockInterviewText(result.state, user, 'start_configured_interview');
  }
  if (result.state.step === 'awaiting_greeting') {
    result = await handleMockInterviewText(result.state, user, "I'm doing good.");
  }
  if (result.state.step === 'awaiting_introduction') {
    result = await handleMockInterviewText(result.state, user, 'I am practising for my next interview.');
  }
  return result;
}

test('opening the chat creates a session and offers both rounds', async () => {
  mocked.ensureMockInterviewSession.mockResolvedValue({ sessionToken: 'token', student_id: 1 });
  mocked.getActiveMockInterview.mockResolvedValue({ active: false });
  const { state, messages } = await openMockInterviewChat(user);
  expect(mocked.ensureMockInterviewSession).toHaveBeenCalledWith('u1', 'Asha Rao', 'asha@example.com');
  expect(state.sessionToken).toBe('token');
  expect(messages[0].options?.map((o) => o.value)).toEqual(['technical', 'resume_upload', 'hr']);
});

test('natural-language setup uses Job Readiness difficulty and waits for confirmation before the shared start flow', async () => {
  const configured = await handleMockInterviewText(withSession(), user,
    'I want a Prompt Engineer interview with intermediate difficulty and 10 questions.');
  expect(configured.state).toMatchObject({
    step: 'awaiting_confirmation', roundType: 'technical', interviewMode: 'role',
    roleName: 'Prompt Engineer', difficulty: 'beginner', questionCount: 10,
  });
  expect(configured.messages[0].text).not.toContain('choose a difficulty');
  expect(configured.messages[0].text).toContain('Shall we start?');
  expect(mocked.startMockInterview).not.toHaveBeenCalled();

  const accepted = await handleMockInterviewText(configured.state, user, 'start_configured_interview');
  expect(accepted.state.step).toBe('awaiting_greeting');
  const greeted = await handleMockInterviewText(accepted.state, user, "I'm doing good.");
  expect(greeted.state.step).toBe('awaiting_introduction');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 90, question_order: 1, question: 'What is a prompt?', total_questions: 10 });
  const started = await handleMockInterviewText(greeted.state, user, 'My name is Asha.');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', {
    round_type: 'technical', interview_mode: 'role', role_name: 'Prompt Engineer',
    difficulty: 'beginner', num_questions: 10,
  });
  expect(started.state.step).toBe('in_interview');
});

test('natural-language configuration across turns asks for question count without a separate difficulty choice', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'I want a Prompt Engineer interview.');
  expect(result.state).toMatchObject({ step: 'choose_question_count', roleName: 'Prompt Engineer', difficulty: 'beginner' });
  result = await handleMockInterviewText(result.state, user, '10 questions');
  expect(result.state).toMatchObject({ step: 'awaiting_confirmation', questionCount: 10, difficulty: 'beginner' });
  result = await handleMockInterviewText(result.state, user, 'Make it 15 questions instead.');
  expect(result.state).toMatchObject({ step: 'awaiting_confirmation', questionCount: 15, difficulty: 'beginner', roleName: 'Prompt Engineer' });
});

test.each([
  ['Full Stack Developer interview', 'Full Stack Developer'],
  ['Robotics Engineer', 'Robotics Engineer'],
  ['I need an AI Engineer interview', 'AI Engineer'],
  ['Python Developer interview', 'Python Developer'],
  ['Machine Learning Engineer interview', 'Machine Learning Engineer'],
  ['Quantum Controls Engineer', 'Quantum Controls Engineer'],
])('recognizes a dynamic technical role from "%s" and proceeds to question count', async (input, role) => {
  const result = await handleMockInterviewText(withSession(), user, input);
  expect(result.state).toMatchObject({
    step: 'choose_question_count', roundType: 'technical', interviewMode: 'role',
    roleName: role, roleSkillsRequired: false, difficulty: 'beginner',
  });
  expect(result.messages[0].text).toContain('How many questions');
  expect(result.messages[0].text).not.toContain('difficulty');
  expect(result.messages[0].options?.map((option) => option.value)).toEqual([
    '5', '10', '15', 'back_selection',
  ]);
  expect(mocked.startMockInterview).not.toHaveBeenCalled();
});

test('typed difficulty does not override Job Readiness when role and question count are provided', async () => {
  const result = await handleMockInterviewText(withSession(), user,
    'I want a Robotics Engineer interview with advanced difficulty and 15 questions.');
  expect(result.state).toMatchObject({
    step: 'awaiting_confirmation', roundType: 'technical', interviewMode: 'role',
    roleName: 'Robotics Engineer', difficulty: 'beginner', questionCount: 15,
  });
  expect(result.messages[0].text).toContain('Robotics Engineer');
  expect(result.messages[0].text).toContain('15');
});

test('an unfamiliar role reaches the existing interview start API without invented skills', async () => {
  let result = await handleMockInterviewText(withSession(), user,
    'I want a Robotics Engineer interview with intermediate difficulty and 5 questions.');
  result = await handleMockInterviewText(result.state, user, 'Start interview');
  expect(result.state.step).toBe('awaiting_greeting');
  result = await handleMockInterviewText(result.state, user, "I'm doing great.");
  expect(result.state.step).toBe('awaiting_introduction');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 92, question_order: 1, question: 'How do sensors support a robot?', total_questions: 5 });
  result = await handleMockInterviewText(result.state, user, 'I build robotics projects.');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', {
    round_type: 'technical', interview_mode: 'role', role_name: 'Robotics Engineer',
    difficulty: 'beginner', num_questions: 5,
  });
  expect(result.state.step).toBe('in_interview');
});

test('role plus question count skips directly to confirmation', async () => {
  const result = await handleMockInterviewText(withSession(), user,
    'I want an AI Engineer interview with 5 questions.');
  expect(result.state).toMatchObject({ step: 'awaiting_confirmation', roleName: 'AI Engineer', questionCount: 5, difficulty: 'beginner' });
});

test('role plus a typed difficulty still asks only for question count and uses readiness difficulty', async () => {
  const result = await handleMockInterviewText(withSession(), user,
    'I want a Robotics Engineer interview with intermediate difficulty.');
  expect(result.state).toMatchObject({ step: 'choose_question_count', roleName: 'Robotics Engineer', difficulty: 'beginner' });
});

test('explicit HR wording stays HR even when it includes a technical role', async () => {
  const result = await handleMockInterviewText(withSession(), user,
    'I want an HR interview for a Full Stack Developer role with 10 questions.');
  expect(result.state).toMatchObject({
    step: 'awaiting_confirmation', roundType: 'hr', interviewMode: 'course', difficulty: 'beginner',
    roleName: 'Full Stack Developer', questionCount: 10,
  });
});

test.each(['Python interview', 'SQL interview'])('recognizes a specific skill interview: %s', async (input) => {
  setLearnerContext(null);
  const result = await handleMockInterviewText(withSession(), user, input);
  expect(result.state).toMatchObject({
    step: 'choose_question_count', roundType: 'technical', interviewMode: 'custom_topic', difficulty: 'beginner',
    subject: input.replace(/ interview$/i, ''),
  });
});

test('explicit Custom role + skills cards still request the candidate supplied skill list', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'custom_role');
  result = await handleMockInterviewText(result.state, user, 'Robotics Engineer');
  expect(result.state).toMatchObject({ step: 'awaiting_role_skills', roleName: 'Robotics Engineer', roleSkillsRequired: true });
});

test.each(['resume interview', 'resume-based interview', 'I want to upload my resume.', 'resume resume'])
('resume wording "%s" opens the existing resume upload flow', async (input) => {
  const result = await handleMockInterviewText(withSession(), user, input);
  expect(result.state).toMatchObject({ step: 'awaiting_resume', roundType: 'technical', interviewMode: 'role' });
  expect(result.messages[0].text).toContain('Attach your resume');
});

test('card selections use Job Readiness difficulty and retain the shared confirmation flow', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'custom_topic');
  result = await handleMockInterviewText(result.state, user, 'Python');
  expect(result.state.step).toBe('choose_question_count');
  expect(result.state.difficulty).toBe('beginner');
  expect(result.messages[0].options?.map((option) => option.value)).toEqual(['5', '10', '15', 'back_selection']);
  result = await handleMockInterviewText(result.state, user, '5');
  expect(result.state).toMatchObject({ step: 'awaiting_confirmation', subject: 'Python', difficulty: 'beginner', questionCount: 5 });
  mocked.startMockInterview.mockResolvedValue({ interview_id: 91, question_order: 1, question: 'Q', total_questions: 5 });
  result = await handleMockInterviewText(result.state, user, 'Start interview');
  expect(result.state.step).toBe('awaiting_greeting');
  result = await handleMockInterviewText(result.state, user, "I'm good.");
  expect(result.state.step).toBe('awaiting_introduction');
  result = await handleMockInterviewText(result.state, user, 'My name is Asha.');
  expect(result.state.step).toBe('in_interview');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', {
    round_type: 'technical', interview_mode: 'custom_topic', subject: 'Python',
    resolved_subjects: ['Python'], difficulty: 'beginner', num_questions: 5,
  });
});

test.each([
  ['I want 100 questions.', 'currently supports 5, 10, or 15'],
  ['I want some questions.', 'How many questions'],
  ['I want a developer interview.', 'Which specific developer'],
])('ambiguous or unsupported setup is clarified without starting: %s', async (input, expected) => {
  const result = await handleMockInterviewText(withSession(), user, input);
  expect(result.messages[0].text).toContain(expected);
  expect(result.state.questionCount).toBeUndefined();
  expect(mocked.startMockInterview).not.toHaveBeenCalled();
});

test('ambiguous generic role clarification keeps the custom-role card actionable', async () => {
  const clarification = await handleMockInterviewText(withSession(), user, 'I want a developer interview.');
  expect(clarification.state.step).toBe('choose_role');
  const customRole = await handleMockInterviewText(clarification.state, user, 'custom_role');
  expect(customRole.state.step).toBe('awaiting_role');
});

test.each(['resume interview', 'resume based interview'])('typed "%s" opens the existing resume upload step', async (text) => {
  const result = await handleMockInterviewText(withSession(), user, text);
  expect(result.state).toMatchObject({ step: 'awaiting_resume', roundType: 'technical', interviewMode: 'role' });
  expect(result.messages[0].text).toContain('Attach your resume');
});

test('a specific role phrase without the introductory words opens the next configuration field', async () => {
  const result = await handleMockInterviewText(withSession(), user, 'robotics engineer interview');
  expect(result.state).toMatchObject({ step: 'choose_question_count', roleName: 'Robotics Engineer', interviewMode: 'role', roleSkillsRequired: false });
});

test('Back from question count preserves the dynamic role and readiness difficulty', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'Robotics Engineer interview with intermediate difficulty.');
  result = await handleMockInterviewText(result.state, user, 'back');
  expect(result.state).toMatchObject({ step: 'choose_round', roleName: 'Robotics Engineer', difficulty: 'beginner' });
});

test('a failed session surfaces a retry option instead of throwing', async () => {
  mocked.ensureMockInterviewSession.mockRejectedValue(new Error('Agent unavailable'));
  const { state, messages } = await openMockInterviewChat(user);
  expect(state.step).toBe('error');
  expect(messages[0].text).toContain('Agent unavailable');
  expect(messages[0].options?.[0].value).toBe('retry');
});

test('a technical custom-topic round asks for topic and question count before confirmation', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  expect(result.state.step).toBe('choose_mode');
  result = await handleMockInterviewText(result.state, user, 'custom_topic');
  expect(result.state.step).toBe('awaiting_subject');
  result = await handleMockInterviewText(result.state, user, 'Python');
  expect(result.state).toMatchObject({ step: 'choose_question_count', subject: 'Python', difficulty: 'beginner' });

  mocked.startMockInterview.mockResolvedValue({ interview_id: 9, question_order: 1, question: 'What is a list?', total_questions: 10 });
  result = await chooseQuestionCount(result.state, '10');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', { round_type: 'technical', interview_mode: 'custom_topic', subject: 'Python', resolved_subjects: ['Python'], difficulty: 'beginner', num_questions: 10 });
  expect(result.state).toMatchObject({ step: 'in_interview', interviewId: 9, questionOrder: 1 });
  expect(result.messages[0].text).toContain('What is a list?');
  expect(result.messages).toHaveLength(1);
  expect(result.messages[0].text).not.toContain('Your interview has started');
});

test('starting a new interview while a finished one waits for its report shows that report, not its last question', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'custom_topic');
  result = await handleMockInterviewText(result.state, user, 'Excel');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 30, question_order: 15, question: 'How would you troubleshoot an Excel dashboard?', total_questions: 15, resumed_existing: true, awaiting_report: true });
  mocked.endMockInterview.mockResolvedValue({ total_marks: 10, max_marks: 15, scorecard: [] } as never);
  result = await chooseQuestionCount(result.state, '5');
  expect(mocked.endMockInterview).toHaveBeenCalledWith('token', 30);
  expect(result.state.step).toBe('completed');
  expect(result.messages.map((m) => m.text).join(' ')).not.toContain('How would you troubleshoot');
  expect(result.messages[0].text).toContain('previous interview was finished');
});

test('a report that cannot be made still offers a way out of the interview', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'custom_topic');
  result = await handleMockInterviewText(result.state, user, 'Excel');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 31, question_order: 3, question: 'Q3', total_questions: 5, resumed_existing: true, awaiting_report: true });
  mocked.endMockInterview.mockRejectedValue(new Error('This interview is not ready to complete.'));
  // Closing it failed too, so the learner is offered the way out.
  mocked.exitMockInterview.mockRejectedValueOnce(new Error('offline'));
  result = await chooseQuestionCount(result.state, '5');
  expect(result.state.step).toBe('in_interview');
  expect(result.messages[result.messages.length - 1].options?.map((o) => o.value)).toEqual(['retry_report', 'exit_interview']);
});

test('a resumed interview whose next question was just issued continues with it', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'custom_topic');
  result = await handleMockInterviewText(result.state, user, 'Excel');
  mocked.endMockInterview.mockClear();
  mocked.startMockInterview.mockResolvedValue({ interview_id: 32, question_order: 4, real_question_index: 4, question: 'What is a pivot table?', total_questions: 5, resumed_existing: true, awaiting_report: false });
  result = await chooseQuestionCount(result.state, '5');
  expect(mocked.endMockInterview).not.toHaveBeenCalled();
  expect(result.state).toMatchObject({ step: 'in_interview', interviewId: 32, questionOrder: 4 });
  expect(result.messages[1].text).toContain('What is a pivot table?');
});

test('opening the chat resumes an existing interview with its original difficulty', async () => {
  mocked.ensureMockInterviewSession.mockResolvedValue({ sessionToken: 'token', student_id: 1 });
  mocked.getActiveMockInterview.mockResolvedValue({ active: true, interview_id: 19, question_order: 3, real_question_index: 3, question: 'Describe an index.', total_questions: 10, difficulty: 'advanced', round_type: 'technical', interview_mode: 'role', role_name: 'Data Analyst' });
  const { state, messages } = await openMockInterviewChat(user);
  expect(state).toMatchObject({ step: 'in_interview', interviewId: 19, difficulty: 'advanced', questionOrder: 3, roleName: 'Data Analyst' });
  expect(messages[1].text).toContain('Describe an index.');
});

test('a technical role round sends the selected role to the backend', async () => {
  let result = await handleMockInterviewText(withSession(), user, 'technical');
  result = await handleMockInterviewText(result.state, user, 'role');
  expect(result.state.step).toBe('choose_role');
  result = await handleMockInterviewText(result.state, user, 'AI Engineer');
  expect(result.state.roleName).toBe('AI Engineer');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 10, question_order: 1, question: 'What is retrieval?', total_questions: 10 });
  expect(result.state.step).toBe('choose_question_count');
  await chooseQuestionCount(result.state, '10');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', { round_type: 'technical', interview_mode: 'role', role_name: 'AI Engineer', difficulty: 'beginner', num_questions: 10 });
});

test('an HR round skips the topic step', async () => {
  const result = await handleMockInterviewText(withSession(), user, 'hr');
  expect(result.state.step).toBe('choose_question_count');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 11, question_order: 1, question: 'Tell me about yourself.', total_questions: 10 });
  await chooseQuestionCount(result.state, '10');
  expect(mocked.startMockInterview).toHaveBeenCalledWith('token', { round_type: 'hr', interview_mode: 'course', subject: undefined, difficulty: 'beginner', num_questions: 10 });
});

test('skipping the introduction does not thank the learner for an introduction', async () => {
  const state = withSession({ step: 'choose_question_count', roundType: 'technical', interviewMode: 'custom_topic', subject: 'Python', difficulty: 'beginner' });
  const prompt = await handleMockInterviewText(state, user, '5');
  expect(prompt.state.step).toBe('awaiting_confirmation');
  const confirmed = await handleMockInterviewText(prompt.state, user, 'start_configured_interview');
  expect(confirmed.state.step).toBe('awaiting_greeting');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 50, question_order: 1, question: 'What is a dictionary?', total_questions: 5 });
  const started = await handleMockInterviewText(confirmed.state, user, 'skip_introduction');
  expect(started.state.step).toBe('in_interview');
  expect(started.messages[0].text).toContain('No problem. Let’s begin');
  expect(started.messages[0].text).not.toContain('Thank you for introducing yourself');
});

test('HR interview starts with its generated question and no generic start paragraph', async () => {
  const state = await handleMockInterviewText(withSession(), user, 'hr');
  mocked.startMockInterview.mockResolvedValue({ interview_id: 61, question_order: 1, question: 'Tell me about a time you handled conflict.', total_questions: 5, round_type: 'hr' });
  const started = await chooseQuestionCount(state.state, '5');
  expect(started.state).toMatchObject({ step: 'in_interview', roundType: 'hr' });
  expect(started.messages.at(-1)?.text).toContain('Tell me about a time you handled conflict.');
  expect(started.messages.map((message) => message.text).join(' ')).not.toContain('Your interview has started');
});

test('closing questions get a concise answer before the report is shown', async () => {
  const state = withSession({ step: 'awaiting_interview_close', interviewId: 51, roleName: 'Python Developer', conversationalFlow: true });
  mocked.answerMockInterviewClosingQuestion.mockResolvedValue({ answer: 'Dictionary keys are unique and hashable.' });
  const reply = await handleMockInterviewText(state, user, 'What can be a dictionary key?');
  expect(mocked.answerMockInterviewClosingQuestion).toHaveBeenCalledWith('token', 51, 'What can be a dictionary key?', 'Python Developer');
  expect(reply.state.step).toBe('awaiting_interview_close');
  expect(reply.messages[0].text).toContain('Dictionary keys are unique and hashable.');
  expect(reply.messages[0].options?.map((option) => option.value)).toEqual(['show_feedback']);
});

test('a timed-out answer gets a neutral transition before the next question', async () => {
  const state = withSession({ step: 'in_interview', conversationalFlow: true, interviewId: 52, question: 'What is a list?', questionOrder: 1, realQuestionIndex: 1, totalQuestions: 5 });
  mocked.submitMockInterviewAnswer.mockResolvedValue({ question: 'What is a tuple?', question_order: 2, real_question_index: 2, total_questions: 5 });
  const result = await handleMockInterviewText(state, user, '', { timeTakenSec: 60, timedOut: true });
  expect(result.messages[0].text).toContain('No worries. Let’s move to the next question.');
  expect(result.messages[0].text).not.toContain('Thanks for your answer');
});

test('answers advance with their timing and finish with the four scores and scorecard', async () => {
  const inInterview = withSession({ step: 'in_interview', interviewId: 9, questionOrder: 1, totalQuestions: 2 });
  mocked.submitMockInterviewAnswer.mockResolvedValueOnce({ done: false, verdict: 'correct', verdict_reason: 'Clear explanation.', question: 'Second?', question_order: 2, total_questions: 2 });
  let result = await handleMockInterviewText(inInterview, user, 'my answer', { timeTakenSec: 25 });
  expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 9, 1, 'my answer', 25, undefined);
  expect(result.state.questionOrder).toBe(2);
  expect(result.messages[0].text).toContain('Correct! Clear explanation.');

  mocked.submitMockInterviewAnswer.mockResolvedValueOnce({ done: true, verdict: 'correct', verdict_reason: 'Well answered.' });
  mocked.endMockInterview.mockResolvedValue({ interview_id: 9, total_marks: 7, max_marks: 10, overall_score: 8, technical_accuracy: 7, communication_clarity: 9, confidence: 8, scorecard: [{ question_number: 1, verdict: 'correct', verdict_reason: 'Clear answer' }] });
  result = await handleMockInterviewText(result.state, user, 'last answer');
  expect(result.state.step).toBe('awaiting_interview_close');
  result = await handleMockInterviewText(result.state, user, 'show_feedback');
  expect(result.state.step).toBe('completed');
  expect(result.state.summary).toMatchObject({ overall_score: 8, technical_accuracy: 7, communication_clarity: 9, confidence: 8 });
  expect(result.state.summary?.scorecard?.[0].verdict_reason).toBe('Clear answer');
});

test('an expired unanswered question is submitted as a timeout', async () => {
  mocked.submitMockInterviewAnswer.mockResolvedValue({ done: false, question: 'Next?', question_order: 2, total_questions: 10 });
  const result = await handleMockInterviewText(withSession({ step: 'in_interview', interviewId: 9, questionOrder: 1 }), user, '', { timeTakenSec: 60, timedOut: true });
  expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 9, 1, '', 60, true);
  expect(result.messages[0].text).toContain('No worries. Let’s move to the next question.');
  expect(result.messages[0].text).toContain('Next?');
});

test('exiting calls the agent and ends the flow', async () => {
  mocked.exitMockInterview.mockResolvedValue({});
  const result = await handleMockInterviewText(withSession({ step: 'in_interview', interviewId: 9, questionOrder: 3 }), user, 'exit_interview');
  expect(mocked.exitMockInterview).toHaveBeenCalledWith('token', 9, 3);
  expect(result.state.step).toBe('completed');
});

test('exiting shows the score for the questions already answered', async () => {
  mocked.exitMockInterview.mockResolvedValue({
    status: 'exited', completed_question_count: 2, total_marks: 1.5, max_marks: 2,
    scorecard: [
      { question: 'What is a list?', verdict: 'correct', verdict_reason: 'Clear and accurate.' },
      { question: 'What is a dictionary used for?', verdict: 'partial' },
    ],
  });
  const result = await handleMockInterviewText(withSession({ step: 'in_interview', interviewId: 9, questionOrder: 3, totalQuestions: 5 }), user, 'exit_interview');
  const text = result.messages[0].text;
  expect(text).toContain("You've exited the interview.");
  expect(text).toContain('Your score: 1.5 / 2');
  expect(text).toContain('2 of 5 questions answered');
  expect(text).toContain('Correct - Clear and accurate.');
  expect(text).toContain('Partly correct');
});

test('exiting before answering anything says there is no score', async () => {
  mocked.exitMockInterview.mockResolvedValue({ status: 'exited', completed_question_count: 0 });
  const result = await handleMockInterviewText(withSession({ step: 'in_interview', interviewId: 9, questionOrder: 1 }), user, 'exit_interview');
  expect(result.messages[0].text).toContain('No questions were answered');
});

test('an interview ended for silence exits the same way and says why', async () => {
  mocked.exitMockInterview.mockResolvedValue({});
  const result = await handleMockInterviewText(withSession({ step: 'in_interview', interviewId: 9, questionOrder: 3 }), user, 'exit_interview_inactive');
  expect(mocked.exitMockInterview).toHaveBeenCalledWith('token', 9, 3);
  expect(result.state.step).toBe('completed');
  expect(result.messages[0].text).toContain('no answer was heard');
  expect(result.messages[0].text).toContain('Hey, are you there?');
});

test('without a session token the flow reopens instead of calling the agent blindly', async () => {
  mocked.ensureMockInterviewSession.mockResolvedValue({ sessionToken: 'fresh', student_id: 1 });
  mocked.getActiveMockInterview.mockResolvedValue({ active: false });
  const result = await handleMockInterviewText(createInitialMockInterviewState(), user, 'technical');
  expect(result.state.sessionToken).toBe('fresh');
  expect(mocked.startMockInterview).not.toHaveBeenCalled();
});

describe('with a target role', () => {
  beforeEach(() => setLearnerContext({
    profile: { target_role: 'python developer', degree: 'B.E', skills: ['Python', 'Django', 'SQL'], experience: 'fresher',
      onboarding_completed: true, onboarding_completed_at: '2026-10-08T00:00:00' },
    levels: [{ agent_name: 'mock_interview_agent', agent_label: 'Mock Interview', level: 'hard' as never, source: 'readiness', updated_at: null }],
    level_choices: [], consent_required: false, membership: null,
  } as never));
  afterEach(() => setLearnerContext(null));

  test('every round offered comes from the target role and skills, never a level choice', async () => {
    mocked.ensureMockInterviewSession.mockResolvedValue({ sessionToken: 'token', student_id: 1 });
    mocked.getActiveMockInterview.mockResolvedValue({ active: false } as never);
    const { messages } = await openMockInterviewChat(user);
    expect(messages[0].options?.map((o) => o.label)).toEqual([
      'Technical interview for Python Developer', 'Python interview', 'Django interview', 'SQL interview',
      'Custom technical interview', 'Upload a resume', 'HR interview for Python Developer',
    ]);
    expect(JSON.stringify(messages)).not.toMatch(/Beginner|Intermediate|Advanced/);
  });

  test.each(['python', 'python interview'])('typed profile skill "%s" follows the same path as its opening skill card', async (text) => {
    const result = await handleMockInterviewText(withSession(), user, text);
    expect(result.state).toMatchObject({
      step: 'choose_question_count', roundType: 'technical', interviewMode: 'custom_topic', subject: 'Python', difficulty: 'advanced',
    });
    expect(result.messages[0].text).toContain('How many questions');
    expect(result.messages[0].text).not.toContain('difficulty');
    expect(result.messages[0].text).not.toContain('Please choose an interview type');
    expect(mocked.startMockInterview).not.toHaveBeenCalled();
  });

  test('a skill round runs that skill at the learner Job Readiness level', async () => {
    let result = await handleMockInterviewText(withSession(), user, 'skill:Django');
    expect(result.state).toMatchObject({ step: 'choose_question_count', subject: 'Django', interviewMode: 'custom_topic', difficulty: 'advanced' });
    mocked.startMockInterview.mockResolvedValue({ interview_id: 12, question_order: 1, question: 'What is an ORM?', total_questions: 5 });
    result = await chooseQuestionCount(result.state, '5');
    expect(mocked.startMockInterview).toHaveBeenCalledWith('token', { round_type: 'technical', interview_mode: 'custom_topic', subject: 'Django', difficulty: 'advanced', num_questions: 5 });
  });

  test.each([
    ['beginner', 'beginner'],
    ['medium', 'intermediate'],
    ['hard', 'advanced'],
    ['professional', 'advanced'],
  ] as const)('uses Job Readiness level %s as interview difficulty %s', async (level, expectedDifficulty) => {
    setLearnerContext({
      profile: { target_role: 'python developer', degree: 'B.E', skills: ['Python'], experience: 'fresher',
        onboarding_completed: true, onboarding_completed_at: '2026-10-08T00:00:00' },
      levels: [{ agent_name: 'mock_interview_agent', agent_label: 'Mock Interview', level: level as never, source: 'readiness', updated_at: null }],
      level_choices: [], consent_required: false, membership: null,
    } as never);
    mocked.startMockInterview.mockResolvedValue({ interview_id: 13, question_order: 1, question: 'First question?', total_questions: 5 });

    const configured = await handleMockInterviewText(withSession(), user,
      `I want a Robotics Engineer interview with ${level} difficulty and 5 questions.`);
    expect(configured.state).toMatchObject({ step: 'awaiting_confirmation', difficulty: expectedDifficulty, questionCount: 5 });
    expect(configured.messages[0].options?.map((option) => option.value)).toEqual(['start_configured_interview', 'edit_configuration']);
    let started = await handleMockInterviewText(configured.state, user, 'start_configured_interview');
    expect(started.state.conversationalFlow).toBe(true);
    if (started.state.step === 'awaiting_greeting') {
      started = await handleMockInterviewText(started.state, user, "I'm doing good.");
    }
    if (started.state.step === 'awaiting_introduction') {
      started = await handleMockInterviewText(started.state, user, 'My name is Asha.');
    }
    expect(mocked.startMockInterview).toHaveBeenLastCalledWith('token', {
      round_type: 'technical', interview_mode: 'role', role_name: 'Robotics Engineer',
      difficulty: expectedDifficulty, num_questions: 5,
    });
  });
});

describe('a previous interview whose report can never be made', () => {
  const resumed = { interview_id: 7, question: 'Old question', question_order: 5, total_questions: 5, resumed_existing: true, awaiting_report: true };
  const fresh = { interview_id: 8, question: 'New question', question_order: 1, total_questions: 5 };
  const choosing = { step: 'choose_question_count', sessionToken: 'token', roundType: 'technical', interviewMode: 'custom_topic', subject: 'SQL', difficulty: 'beginner' } as const;

  test('is closed, and the interview the learner asked for starts', async () => {
    jest.mocked(api.startMockInterview).mockResolvedValueOnce(resumed as never).mockResolvedValueOnce(fresh as never);
    jest.mocked(api.endMockInterview).mockRejectedValueOnce(new Error('This interview is not ready to complete. Answer all main questions or exit the interview instead.'));
    jest.mocked(api.exitMockInterview).mockResolvedValueOnce({ scorecard: [] } as never);
    const result = await chooseQuestionCount(choosing as never, '5');
    expect(api.exitMockInterview).toHaveBeenCalledWith('token', 7, 5);
    expect(result.state.step).toBe('in_interview');
    expect(result.state.interviewId).toBe(8);
    expect(result.messages[0].text).toContain('could not be continued');
  });

  test('never loops when the same interview keeps coming back', async () => {
    jest.mocked(api.exitMockInterview).mockClear();
    jest.mocked(api.startMockInterview).mockResolvedValue(resumed as never);
    jest.mocked(api.endMockInterview).mockRejectedValue(new Error('This interview is not ready to complete.'));
    jest.mocked(api.exitMockInterview).mockResolvedValue({ scorecard: [] } as never);
    const result = await chooseQuestionCount(choosing as never, '5');
    expect(api.exitMockInterview).toHaveBeenCalledTimes(1);
    expect(result.state.step).toBe('in_interview');
    jest.mocked(api.startMockInterview).mockReset();
    jest.mocked(api.endMockInterview).mockReset();
  });

  test('a report that is only delayed is not closed', async () => {
    jest.mocked(api.exitMockInterview).mockClear();
    jest.mocked(api.startMockInterview).mockResolvedValueOnce(resumed as never);
    jest.mocked(api.endMockInterview).mockRejectedValueOnce(new Error('Interview evaluation is temporarily unavailable.'));
    const result = await chooseQuestionCount(choosing as never, '5');
    expect(api.exitMockInterview).not.toHaveBeenCalled();
    expect(result.messages.map((m) => m.text).join(' ')).toContain('still processing');
  });
});

test('one failed save is sent again by itself and the next question follows', async () => {
  const live = { step: 'in_interview', sessionToken: 'token', interviewId: 9, question: 'Q1', questionOrder: 1, realQuestionIndex: 1, totalQuestions: 5 } as MockInterviewFlowState;
  jest.mocked(api.submitMockInterviewAnswer)
    .mockReset()
    .mockRejectedValueOnce(new Error('502'))
    .mockResolvedValueOnce({ question: 'Q2', question_order: 2, real_question_index: 2, total_questions: 5 } as never);
  const result = await handleMockInterviewText(live, user, 'My answer');
  expect(api.submitMockInterviewAnswer).toHaveBeenCalledTimes(2);
  expect(result.state.question).toBe('Q2');
});

test('Retry on a report that can never be made closes the interview instead of failing again', async () => {
  jest.mocked(api.endMockInterview).mockReset().mockRejectedValue(new Error('This interview is not ready to complete.'));
  jest.mocked(api.exitMockInterview).mockReset().mockResolvedValue({ scorecard: [] } as never);
  const stuck = { step: 'in_interview', sessionToken: 't', interviewId: 7, questionOrder: 5, totalQuestions: 5 } as MockInterviewFlowState;
  const result = await handleMockInterviewText(stuck, user, 'retry_report');
  expect(api.exitMockInterview).toHaveBeenCalledWith('t', 7, 5);
  expect(result.state.step).toBe('completed');
  expect(result.messages[0].text).toContain('could not be continued');
  jest.mocked(api.endMockInterview).mockReset();
});

test('a provisional scorecard remains visible and retry completes the full report', async () => {
  const state = {
    step: 'in_interview', sessionToken: 'token', interviewId: 31,
    question: undefined, questionOrder: 5, totalQuestions: 5,
  } as MockInterviewFlowState;
  jest.mocked(api.endMockInterview).mockReset().mockResolvedValueOnce({
    interview_id: 31, provisional: true, report_status: 'provisional', retryable: true,
    report_message: 'Saved answers are ready; detailed evaluation is pending.',
    overall_score: 6, total_marks: 3, max_marks: 5,
  } as never).mockResolvedValueOnce({
    interview_id: 31, overall_score: 7, total_marks: 4, max_marks: 5,
  } as never);

  const provisional = await handleMockInterviewText(state, user, 'retry_report');
  expect(provisional.state.step).toBe('report_pending');
  expect(provisional.state.summary?.provisional).toBe(true);
  expect(provisional.messages[0].options).toEqual([
    { label: 'Retry full report', value: 'retry_report' },
  ]);

  const completed = await handleMockInterviewText(provisional.state, user, 'retry_report');
  expect(completed.state.step).toBe('completed');
  expect(completed.state.summary?.overall_score).toBe(7);
  expect(api.endMockInterview).toHaveBeenCalledTimes(2);
  expect(api.exitMockInterview).not.toHaveBeenCalled();
});

test('a failed full-report retry keeps the provisional scorecard available', async () => {
  const pending = {
    step: 'report_pending', sessionToken: 'token', interviewId: 32,
    summary: { interview_id: 32, provisional: true, report_status: 'provisional', overall_score: 4 },
  } as MockInterviewFlowState;
  jest.mocked(api.endMockInterview).mockReset().mockRejectedValueOnce(new Error('provider timeout'));

  const result = await handleMockInterviewText(pending, user, 'retry_report');
  expect(result.state.step).toBe('report_pending');
  expect(result.state.summary).toEqual(pending.summary);
  expect(result.messages[0].options).toEqual([
    { label: 'Retry full report', value: 'retry_report' },
  ]);
});

describe('Step 2: fully conversational mock interview flow', () => {
  test('greeting and introduction warm-up do not consume configured questions', async () => {
    const configured = await handleMockInterviewText(
      withSession(),
      user,
      'I want a Full Stack Developer interview with 5 questions.',
    );
    expect(configured.state.step).toBe('awaiting_confirmation');

    const greeted = await handleMockInterviewText(configured.state, user, 'start_configured_interview');
    expect(greeted.state.step).toBe('awaiting_greeting');
    expect(greeted.state.conversationalFlow).toBe(true);
    expect(greeted.messages[0].text).toContain('How are you doing today?');
    expect(mocked.startMockInterview).not.toHaveBeenCalled();

    const intro = await handleMockInterviewText(greeted.state, user, "I'm doing good.");
    expect(intro.state.step).toBe('awaiting_introduction');
    expect(intro.messages[0].text).toContain('briefly introduce yourself');
    expect(mocked.startMockInterview).not.toHaveBeenCalled();

    mocked.startMockInterview.mockResolvedValueOnce({
      interview_id: 201,
      question_order: 1,
      real_question_index: 1,
      question: 'What is the difference between Python lists and tuples?',
      total_questions: 5,
    } as never);
    const q1 = await handleMockInterviewText(intro.state, user, 'I am Asha, a full stack developer.');
    expect(q1.state).toMatchObject({
      step: 'in_interview',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
      questionCount: 5,
    });
    expect(q1.messages[0].text).toContain('Thank you for introducing yourself.');
    expect(q1.messages[0].text).toContain('Question 1 of 5');
  });

  test('correct, partially correct, and wrong answers produce natural evaluation-based responses', async () => {
    const baseState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 202,
      question: 'Q1',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    });

    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Lists are mutable whereas tuples are immutable.',
      question: 'Q2',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const afterCorrect = await handleMockInterviewText(baseState, user, 'Lists are mutable and tuples are immutable.');
    expect(afterCorrect.messages[0].text).toContain('Correct! Lists are mutable whereas tuples are immutable.');

    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'partial',
      verdict_reason: 'You mentioned keys, but forgot that dictionary keys must be hashable.',
      question: 'Q3',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const afterPartial = await handleMockInterviewText(afterCorrect.state, user, 'It stores key value pairs.');
    expect(afterPartial.messages[0].text).toContain('Partially correct.');
    expect(afterPartial.messages[0].text).toContain('hashable');

    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'wrong',
      verdict_reason: 'Supervised learning uses labelled data, while unsupervised learning finds patterns in unlabelled data.',
      question: 'Q4',
      question_order: 4,
      real_question_index: 4,
      total_questions: 5,
    } as never);
    const afterWrong = await handleMockInterviewText(afterPartial.state, user, 'Both are the same.');
    expect(afterWrong.messages[0].text).toContain('Not exactly.');
    expect(afterWrong.messages[0].text).toContain('Supervised learning uses labelled data');
  });

  test('repeat, doubt, hint, thinking time, and confirmation do not increment question count or call submit_answer', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.clarifyMockInterviewQuestion.mockReset();

    let state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 203,
      roundType: 'technical',
      roleName: 'Python Developer',
      question: 'What is automation?',
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
    });

    // Repeat question
    const repeated = await handleMockInterviewText(state, user, 'Can you repeat the question?');
    expect(repeated.state.questionOrder).toBe(2);
    expect(repeated.state.realQuestionIndex).toBe(2);
    expect(repeated.messages[0].text).toContain('What is automation?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Thinking time
    const thinking = await handleMockInterviewText(repeated.state, user, 'Can I take a moment to think?');
    expect(thinking.state.questionOrder).toBe(2);
    expect(thinking.state.currentIntent).toBe('thinking_time');
    expect(thinking.messages[0].text).toContain('take a moment to think');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Doubt clarification
    mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({
      reply: 'Automation means using technology to perform tasks with minimal manual effort.',
    });
    const doubt = await handleMockInterviewText(thinking.state, user, 'What does automation mean?');
    expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalledWith(
      'token',
      203,
      'What is automation?',
      'What does automation mean?',
      'doubt',
      'Python Developer',
      undefined,
    );
    expect(doubt.state.questionOrder).toBe(2);
    expect(doubt.state.awaitingClarificationConfirmation).toBe(true);
    expect(doubt.messages[0].text).toContain('Is your doubt clear? Shall we continue with the interview question?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Confirmation before continuing
    const confirmed = await handleMockInterviewText(doubt.state, user, 'Yes');
    expect(confirmed.state.questionOrder).toBe(2);
    expect(confirmed.state.realQuestionIndex).toBe(2);
    expect(confirmed.state.awaitingClarificationConfirmation).toBe(false);
    expect(confirmed.messages[0].text).toContain('What is automation?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Hint request
    mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({
      reply: 'Think about replacing repetitive manual steps with scripts or workflows.',
    });
    const hint = await handleMockInterviewText(confirmed.state, user, 'Can you give me a hint?');
    expect(hint.state.questionOrder).toBe(2);
    expect(hint.state.currentIntent).toBe('hint');
    expect(hint.messages[0].text).toContain('Does that help?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Now candidate answers for real -> advances to question 3
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Good explanation.',
      question: 'What is machine learning?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const answered = await handleMockInterviewText(hint.state, user, 'Automation executes repetitive tasks via software.');
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(answered.state.questionOrder).toBe(3);
    expect(answered.state.realQuestionIndex).toBe(3);
  });

  test.each([5, 10])('%i-question conversational interview completes exact question count and integrates with report generation', async (count) => {
    mocked.submitMockInterviewAnswer.mockReset();
    mocked.endMockInterview.mockReset();

    let state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 300 + count,
      question: 'Question 1',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: count,
      questionCount: count as 5 | 10,
    });

    for (let i = 1; i <= count; i += 1) {
      const isLast = i === count;
      mocked.submitMockInterviewAnswer.mockResolvedValueOnce(
        isLast
          ? ({ done: true, verdict: 'correct', verdict_reason: 'Good answer.' } as never)
          : ({
              done: false,
              verdict: 'correct',
              verdict_reason: 'Good answer.',
              question: `Question ${i + 1}`,
              question_order: i + 1,
              real_question_index: i + 1,
              total_questions: count,
            } as never),
      );
      const res = await handleMockInterviewText(state, user, `Answer ${i}`);
      state = res.state;
      if (!isLast) {
        expect(state.step).toBe('in_interview');
        expect(state.questionOrder).toBe(i + 1);
      } else {
        expect(state.step).toBe('awaiting_interview_close');
      }
    }

    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(count);
    mocked.endMockInterview.mockResolvedValueOnce({
      interview_id: 300 + count,
      overall_score: 8.5,
      total_marks: count,
      max_marks: count,
      scorecard: [],
    } as never);
    const done = await handleMockInterviewText(state, user, 'show_feedback');
    expect(mocked.endMockInterview).toHaveBeenCalledWith('token', 300 + count);
    expect(done.state.step).toBe('completed');
    expect(done.state.summary?.overall_score).toBe(8.5);
  });

  test('follow-up doubt phrases like "Can you explain the function in Python?" are not graded as wrong answers', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.clarifyMockInterviewQuestion.mockResolvedValue({
      reply: 'A Python function is a reusable block of code defined with def.',
    });
    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 401,
      roundType: 'technical',
      subject: 'python',
      question: 'What is a string in Python?',
      questionOrder: 3,
      realQuestionIndex: 3,
      totalQuestions: 5,
    });
    const res1 = await handleMockInterviewText(state, user, 'Okay, I have one doubt. Can you explain the function in Python?');
    expect(res1.state.questionOrder).toBe(3);
    expect(res1.state.awaitingClarificationConfirmation).toBe(true);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const res2 = await handleMockInterviewText(res1.state, user, 'Can you explain the function in Python that you did not explain me?');
    expect(res2.state.questionOrder).toBe(3);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
  });

  test('greeting responds naturally when the candidate asks how the interviewer is doing', async () => {
    const greeted = withSession({ step: 'awaiting_greeting', candidateName: 'Sita', roundType: 'technical', subject: 'python' });
    const res = await handleMockInterviewText(greeted, user, 'Yeah, good. I am doing good. So, what are you doing?');
    expect(res.state.step).toBe('awaiting_introduction');
    expect(res.messages[0].text).toContain("I'm doing great, thanks for asking!");
  });

  test.each([
    "I don't want to introduce myself.",
    "I don't want answer the how are you doing today. I want to go to the interview section.",
    'Can we skip the introduction?',
    'Skip the question.',
    "Let's go directly to the interview.",
    "Let's directly start the interview.",
    "I don't want to answer these introductory questions.",
    'I want to start the technical interview.',
    'Move to the actual interview.',
    'Can you start the interview questions?',
    'I prefer to skip the intro.',
  ])('spoken skip request "%s" during greeting starts Question 1 directly', async (phrase) => {
    mocked.startMockInterview.mockClear();
    mocked.startMockInterview.mockResolvedValueOnce({
      interview_id: 402,
      question: 'What is a set in Python?',
      question_order: 1,
      real_question_index: 1,
      total_questions: 5,
    } as never);
    const greeted = withSession({
      step: 'awaiting_greeting',
      candidateName: 'test',
      roundType: 'technical',
      interviewMode: 'custom_topic',
      subject: 'python',
      questionCount: 5,
    });
    const started = await handleMockInterviewText(greeted, user, phrase);
    expect(mocked.startMockInterview).toHaveBeenCalledTimes(1);
    expect(mocked.startMockInterview).toHaveBeenCalledWith('token', expect.objectContaining({ num_questions: 5 }));
    expect(started.state.step).toBe('in_interview');
    expect(started.state.introSkipped).toBe(true);
    expect(started.state.questionOrder).toBe(1);
    expect(started.state.totalQuestions).toBe(5);
  });

  test('spoken skip request during awaiting_introduction starts Question 1 directly', async () => {
    mocked.startMockInterview.mockClear();
    mocked.startMockInterview.mockResolvedValueOnce({
      interview_id: 404,
      question: 'What is a tuple in Python?',
      question_order: 1,
      real_question_index: 1,
      total_questions: 10,
    } as never);
    const intro = withSession({
      step: 'awaiting_introduction',
      candidateName: 'test',
      roundType: 'technical',
      interviewMode: 'custom_topic',
      subject: 'python',
      questionCount: 10,
    });
    const started = await handleMockInterviewText(intro, user, 'I prefer to skip the intro.');
    expect(mocked.startMockInterview).toHaveBeenCalledTimes(1);
    expect(mocked.startMockInterview).toHaveBeenCalledWith('token', expect.objectContaining({ num_questions: 10 }));
    expect(started.state.step).toBe('in_interview');
    expect(started.state.introSkipped).toBe(true);
    expect(started.state.questionOrder).toBe(1);
    expect(started.state.totalQuestions).toBe(10);
  });

  test('normal introduction still works without setting introSkipped', async () => {
    mocked.startMockInterview.mockClear();
    mocked.startMockInterview.mockResolvedValueOnce({
      interview_id: 405,
      question: 'What is a list in Python?',
      question_order: 1,
      real_question_index: 1,
      total_questions: 5,
    } as never);
    const intro = withSession({
      step: 'awaiting_introduction',
      candidateName: 'Sita',
      roundType: 'technical',
      interviewMode: 'custom_topic',
      subject: 'python',
      questionCount: 5,
    });
    const started = await handleMockInterviewText(intro, user, 'Hi, I am Sita, a Python developer.');
    expect(mocked.startMockInterview).toHaveBeenCalledTimes(1);
    expect(started.state.step).toBe('in_interview');
    expect(started.state.introSkipped).toBe(false);
    expect(started.state.questionOrder).toBe(1);
  });

  test('multiple consecutive doubts keep clarification active and resume same question only after confirmation', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.clarifyMockInterviewQuestion
      .mockResolvedValueOnce({ reply: 'A tuple is an ordered immutable sequence.' })
      .mockResolvedValueOnce({ reply: 'Immutable means its elements cannot be changed after creation.' });

    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 406,
      roundType: 'technical',
      subject: 'python',
      question: 'What is the difference between a list and a tuple in Python?',
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
    });

    const firstDoubt = await handleMockInterviewText(state, user, 'What does tuple mean?');
    expect(firstDoubt.state.awaitingClarificationConfirmation).toBe(true);
    expect(firstDoubt.messages[0].text).toContain('Is your doubt clear? Shall we continue with the interview question?');
    expect(firstDoubt.state.questionOrder).toBe(2);

    const secondDoubt = await handleMockInterviewText(firstDoubt.state, user, 'No, I still have a doubt. Explain that again.');
    expect(secondDoubt.state.awaitingClarificationConfirmation).toBe(true);
    expect(secondDoubt.state.questionOrder).toBe(2);
    expect(secondDoubt.messages[0].text).toContain('Is your doubt clear? Shall we continue with the interview question?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const confirmed = await handleMockInterviewText(secondDoubt.state, user, 'Yes, it is clear.');
    expect(confirmed.state.awaitingClarificationConfirmation).toBe(false);
    expect(confirmed.state.questionOrder).toBe(2);
    expect(confirmed.messages[0].text).toContain('What is the difference between a list and a tuple in Python?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
  });

  test('doubt clears previous conversationTransition, accepts multi-phrase confirmation, and handles natural-language exit', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({
      reply: 'Dictionary keys uniquely identify stored values.',
    });
    mocked.exitMockInterview.mockResolvedValueOnce({
      total_marks: 1,
      max_marks: 1,
      scorecard: [],
    } as never);

    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 407,
      roundType: 'technical',
      subject: 'python',
      question: 'What is the purpose of the keys() method in a Python dictionary?',
      conversationTransition: 'Partially correct. Previous feedback.',
      questionOrder: 4,
      realQuestionIndex: 4,
      totalQuestions: 5,
    });

    const doubt = await handleMockInterviewText(state, user, 'I have a doubt about this question.');
    expect(doubt.state.conversationTransition).toBeUndefined();
    expect(doubt.state.awaitingClarificationConfirmation).toBe(true);

    const confirmed = await handleMockInterviewText(
      doubt.state,
      user,
      'Yes, continue. What is the purpose of the key method? Yes, continue the question. Go to the next question.',
    );
    expect(confirmed.state.awaitingClarificationConfirmation).toBe(false);
    expect(confirmed.state.questionOrder).toBe(4);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const exited = await handleMockInterviewText(
      confirmed.state,
      user,
      "I don't know the answer. I want to exit the interview and give me my feedback.",
    );
    expect(mocked.exitMockInterview).toHaveBeenCalledWith('token', 407, 4);
    expect(exited.state.step).toBe('completed');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
  });

  test.each([
    'So, can you move to the third question?',
    'Move to the next question.',
    'Can we go to question three?',
    'Skip this question.',
    "I don't want to answer this.",
    "Let's continue with the next question.",
    "I don't know the answer. Let's continue.",
  ])('explicit navigation request "%s" advances cleanly without evaluating as a wrong answer', async (phrase) => {
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'wrong',
      verdict_reason: 'No answer provided.',
      question: 'What is a tuple in Python?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 408,
      roundType: 'technical',
      subject: 'python',
      question: 'What does REST stand for?',
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(state, user, phrase);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 408, 2, '', 0, false, { skipped: true });
    expect(res.state.questionOrder).toBe(3);
    expect(res.messages[0].text).toContain("Okay, we'll skip this question and move on.");
    expect(res.messages[0].text).not.toContain('Not exactly');
  });

  test('3 consecutive doubts preserve clarificationHistory, pass it to clarify API, and reset it on the next question', async () => {
    mocked.clarifyMockInterviewQuestion.mockReset()
      .mockResolvedValueOnce({ reply: 'REST is an architectural style for web APIs.' })
      .mockResolvedValueOnce({ reply: 'Stateless means each request carries all needed context.' })
      .mockResolvedValueOnce({ reply: 'For example, sending an auth token on every GET /users call.' });
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Clear explanation.',
      question: 'What is HTTP POST?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);

    const q1: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 409,
      roundType: 'technical',
      subject: 'web',
      question: 'What is REST API?',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    });

    const d1 = await handleMockInterviewText(q1, user, 'What is REST? Can you explain it?');
    expect(d1.state.questionOrder).toBe(1);
    expect(d1.state.clarificationHistory).toEqual([
      { role: 'candidate', text: 'What is REST? Can you explain it?' },
      { role: 'interviewer', text: 'REST is an architectural style for web APIs.' },
    ]);

    const d2 = await handleMockInterviewText(d1.state, user, 'What do you mean by stateless?');
    expect(mocked.clarifyMockInterviewQuestion).toHaveBeenNthCalledWith(
      2,
      'token',
      409,
      'What is REST API?',
      'What do you mean by stateless?',
      'doubt',
      'web',
      [
        { role: 'candidate', text: 'What is REST? Can you explain it?' },
        { role: 'interviewer', text: 'REST is an architectural style for web APIs.' },
      ],
    );
    expect(d2.state.questionOrder).toBe(1);

    const d3 = await handleMockInterviewText(d2.state, user, 'Can you give me an example?');
    expect(d3.state.questionOrder).toBe(1);
    expect(d3.state.clarificationHistory?.length).toBe(6);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const confirmed = await handleMockInterviewText(d3.state, user, 'Yes, continue');
    expect(confirmed.state.awaitingClarificationConfirmation).toBe(false);
    expect(confirmed.state.questionOrder).toBe(1);

    const answered = await handleMockInterviewText(confirmed.state, user, 'REST uses stateless HTTP requests to access resources.');
    expect(answered.state.questionOrder).toBe(2);
    expect(answered.state.clarificationHistory).toEqual([]);
  });

  test('"Okay, I want to skip this and..." during introduction skips directly to Q1 without thanking for introduction', async () => {
    mocked.startMockInterview.mockClear();
    mocked.startMockInterview.mockResolvedValueOnce({
      interview_id: 410,
      question: 'What is one core concept in Python?',
      question_order: 1,
      real_question_index: 1,
      total_questions: 5,
    } as never);
    const intro = withSession({
      step: 'awaiting_introduction',
      candidateName: 'test',
      roundType: 'technical',
      interviewMode: 'custom_topic',
      subject: 'python',
      questionCount: 5,
    });
    const res = await handleMockInterviewText(intro, user, 'Okay, I want to skip this and...');
    expect(res.state.step).toBe('in_interview');
    expect(res.state.introSkipped).toBe(true);
    expect(res.messages[0].text).not.toContain('Thank you for introducing yourself');
  });

  test.each([
    'Yes, I have a doubt here. Can you go to the next question?',
    "I don't know that answer. Can we move to the fifth question?",
  ])('combined doubt/unknown navigation "%s" advances exactly 1 question without empty-answer error', async (phrase) => {
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'wrong',
      verdict_reason: 'No answer submitted.',
      question: 'Question 3 text',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 411,
      roundType: 'technical',
      subject: 'python',
      question: 'What is REST?',
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
      awaitingClarificationConfirmation: true,
    });
    const res = await handleMockInterviewText(state, user, phrase);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 411, 2, '', 0, false, { skipped: true });
    expect(res.state.questionOrder).toBe(3);
    expect(res.state.awaitingClarificationConfirmation).toBe(false);
    expect(res.messages[0].text).toContain("Okay, we'll skip this question and move on.");
  });

  test('requesting previous explanation and feedback returns stored evaluation without advancing question', async () => {
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'partial',
      verdict_reason: 'You mentioned lists, but missed immutability.',
      ideal_answer: 'Lists are mutable whereas tuples are immutable.',
      question: 'What is a dictionary?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const q1: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 412,
      roundType: 'technical',
      subject: 'python',
      question: 'What is the difference between a list and a tuple?',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    });
    const q2 = await handleMockInterviewText(q1, user, 'Lists can change.');
    expect(q2.state.questionOrder).toBe(2);

    mocked.submitMockInterviewAnswer.mockClear();
    const repeated = await handleMockInterviewText(
      q2.state,
      user,
      'Can you repeat the explanation and my feedback for the above question?',
    );
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(repeated.state.questionOrder).toBe(2);
    expect(repeated.messages[0].text).toContain('You mentioned lists, but missed immutability.');
    expect(repeated.messages[0].text).toContain('Lists are mutable whereas tuples are immutable.');
    expect(repeated.messages[0].text).toContain('What is a dictionary?');
  });

  test('asking about Python features, repeating clarification, saying "You continue, continue, please.", and then answering preserves Q2 and evaluates only the real answer', async () => {
    mocked.clarifyMockInterviewQuestion.mockReset()
      .mockResolvedValueOnce({ reply: 'Python features include simple syntax, dynamic typing, and extensive libraries.' })
      .mockResolvedValueOnce({ reply: 'Python is interpreted, object-oriented, and cross-platform with rich standard libraries.' });
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Good example of an everyday use of Python.',
      question: 'What is a variable in Python?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);

    const q2: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 415,
      roundType: 'technical',
      subject: 'python',
      question: 'What is one everyday use of Python?',
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
    });

    const d1 = await handleMockInterviewText(q2, user, 'Tell me about the Python features, major features. Can you tell me?');
    expect(d1.state.questionOrder).toBe(2);
    expect(d1.state.awaitingClarificationConfirmation).toBe(true);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const d2 = await handleMockInterviewText(
      d1.state,
      user,
      'Can you fully read out the sentence and explain me about what are the major features in Python?',
    );
    expect(d2.state.questionOrder).toBe(2);
    expect(d2.state.awaitingClarificationConfirmation).toBe(true);
    expect(d2.state.clarificationHistory?.length).toBe(4);
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const resumed = await handleMockInterviewText(d2.state, user, 'You continue, continue, please.');
    expect(resumed.state.questionOrder).toBe(2);
    expect(resumed.state.awaitingClarificationConfirmation).toBe(false);
    expect(resumed.messages[0].text).toContain('What is one everyday use of Python?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    const answered = await handleMockInterviewText(
      resumed.state,
      user,
      'Python is used for web development and automation scripts.',
      { timeTakenSec: 0, timedOut: false },
    );
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith(
      'token',
      415,
      2,
      'Python is used for web development and automation scripts.',
      0,
      false,
    );
    expect(answered.state.questionOrder).toBe(3);
    expect(answered.state.clarificationHistory).toEqual([]);
  });

  test.each([
    'Show my score',
    'I want to see my score and feedback.',
    'I want to give my score and feedback.',
    'Give me my score.',
    'Show me my feedback.',
    'Show my interview report.',
    'I want to view my results.',
    'Can you evaluate my performance?',
    'Can you show my interview results?',
    'I want to know how I performed.',
    'Can I see my score?',
    'Display my interview feedback.',
    'Give me feedback on my performance.',
    'Review my score and feedback.',
  ])('post-interview report request "%s" opens stored report without calling closing Q&A', async (phrase) => {
    mocked.answerMockInterviewClosingQuestion.mockClear();
    mocked.endMockInterview.mockReset().mockResolvedValueOnce({
      interview_id: 420,
      overall_score: 8.6,
      total_marks: 4.5,
      max_marks: 5,
      scorecard: [],
    } as never);
    const closingState = withSession({
      step: 'awaiting_interview_close',
      interviewId: 420,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(closingState, user, phrase);
    expect(mocked.answerMockInterviewClosingQuestion).not.toHaveBeenCalled();
    expect(mocked.endMockInterview).toHaveBeenCalledWith('token', 420);
    expect(res.state.step).toBe('completed');
    expect(res.state.summary?.overall_score).toBe(8.6);
  });

  test('post-interview Python-related question still uses closing Q&A instead of opening report', async () => {
    mocked.endMockInterview.mockClear();
    mocked.answerMockInterviewClosingQuestion.mockReset().mockResolvedValueOnce({
      answer: 'A Python dictionary stores key-value pairs for fast lookup.',
    });
    const closingState = withSession({
      step: 'awaiting_interview_close',
      interviewId: 421,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(closingState, user, 'What is a Python dictionary?');
    expect(mocked.endMockInterview).not.toHaveBeenCalled();
    expect(mocked.answerMockInterviewClosingQuestion).toHaveBeenCalledTimes(1);
    expect(res.state.step).toBe('awaiting_interview_close');
  });

  test('requesting report before interview completion does not open report', async () => {
    mocked.endMockInterview.mockClear();
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'wrong',
      verdict_reason: 'No answer to the question was provided.',
      question: 'Next question',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const liveState = withSession({
      step: 'in_interview',
      interviewId: 422,
      question: 'What is a list?',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(liveState, user, 'Show my score');
    expect(mocked.endMockInterview).not.toHaveBeenCalled();
    expect(res.state.step).toBe('in_interview');
  });

  test('"I don\'t know. I want my feedback and results." exits cleanly without evaluating as an answer', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.exitMockInterview.mockResolvedValueOnce({
      total_marks: 2,
      max_marks: 4,
      scorecard: [],
    } as never);
    const liveState = withSession({
      step: 'in_interview',
      interviewId: 423,
      question: 'What is a Python term?',
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
      awaitingClarificationConfirmation: true,
    });
    const exited = await handleMockInterviewText(
      liveState,
      user,
      "I don't know. I want my feedback and results.",
    );
    expect(mocked.exitMockInterview).toHaveBeenCalledWith('token', 423, 5);
    expect(exited.state.step).toBe('completed');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
  });

  test('control phrase "Continue your explanation and feedback." is not submitted as an interview answer', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    const state: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 403,
      roundType: 'technical',
      subject: 'python',
      question: 'What is the difference between a list and a tuple in Python?',
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(state, user, 'Continue your explanation and feedback.');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(res.state.questionOrder).toBe(5);
    expect(res.messages[0].text).toContain('What is the difference between a list and a tuple in Python?');
  });

  test('"Can you please start the question?" during awaiting_introduction skips directly to Q1 without thanking for introduction', async () => {
    mocked.startMockInterview.mockClear().mockResolvedValueOnce({
      interview_id: 413,
      question: 'Why is python useful?',
      question_order: 1,
      total_questions: 5,
    } as never);
    const intro = withSession({
      step: 'awaiting_introduction',
      conversationalFlow: true,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
    });
    const res = await handleMockInterviewText(intro, user, 'Can you please start the question?');
    expect(res.state.step).toBe('in_interview');
    expect(res.state.introSkipped).toBe(true);
    expect(res.messages[0].text).not.toContain('Thank you for introducing yourself');
    expect(res.messages[0].text).toContain('Why is python useful?');
  });

  test('complete closing doubt counts as one turn and closing limit remains three submitted turns', async () => {
    mocked.answerMockInterviewClosingQuestion.mockClear().mockResolvedValue({
      answer: 'Python features include dynamic typing and readability.',
    } as never);
    let state: MockInterviewFlowState = withSession({
      step: 'awaiting_interview_close',
      conversationalFlow: true,
      interviewId: 414,
      subject: 'python',
      closingQuestionCount: 0,
    });
    const turn1 = await handleMockInterviewText(state, user, 'Tell me about the major Python features.');
    expect(turn1.state.closingQuestionCount).toBe(1);
    expect(turn1.state.step).toBe('awaiting_interview_close');

    const turn2 = await handleMockInterviewText(turn1.state, user, 'How are lists different from tuples?');
    expect(turn2.state.closingQuestionCount).toBe(2);

    const turn3 = await handleMockInterviewText(turn2.state, user, 'What is a decorator?');
    expect(turn3.state.closingQuestionCount).toBe(3);

    const turn4 = await handleMockInterviewText(turn3.state, user, 'One more question.');
    expect(turn4.state.closingQuestionCount).toBe(3);
    expect(turn4.state.step).toBe('awaiting_interview_close');
    expect(turn4.messages[0].text).toContain('three-question limit');
    expect(mocked.answerMockInterviewClosingQuestion).toHaveBeenCalledTimes(3);
  });

  test('answering question 5 sets conversationTransition to brief feedback and preserves closingPrompt for sequential speech', async () => {
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: true,
      verdict: 'partial',
      verdict_reason: 'You mentioned relevant concepts, but explain one core idea clearly.',
      question: null,
      question_order: 5,
      total_questions: 5,
    } as never);
    const q5: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 415,
      roundType: 'technical',
      subject: 'python',
      question: 'What is one core concept in python?',
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(q5, user, 'Class, object, and inheritance.');
    expect(res.state.step).toBe('awaiting_interview_close');
    expect(res.state.conversationTransition).toContain('Partially correct.');
    expect(res.state.conversationSpeech).toContain('That was my last question.');
    expect(res.messages[0].text).toContain('Partially correct.');
    expect(res.messages[1].text).toContain('That was my last question.');
  });

  test.each([
    'Can you repeat that?',
    'Please repeat.',
    'Could you say that again?',
    "I didn't hear that.",
    'Repeat the question, please.',
  ])('repeat request "%s" during awaiting_greeting repeats greeting locally without advancing or calling APIs', async (phrase) => {
    mocked.startMockInterview.mockClear();
    const greetingState: MockInterviewFlowState = withSession({
      step: 'awaiting_greeting',
      conversationalFlow: true,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      candidateName: 'Test',
    });
    const res = await handleMockInterviewText(greetingState, user, phrase);
    expect(res.state.step).toBe('awaiting_greeting');
    expect(res.state.agentTurnCount).toBe(1);
    expect(res.messages[0].text).toContain('Welcome to your python mock interview');
    expect(mocked.startMockInterview).not.toHaveBeenCalled();
  });

  test('repeat request during awaiting_introduction repeats instruction locally without starting interview or contaminating context', async () => {
    mocked.startMockInterview.mockClear();
    const introPrompt = 'That is great! Before we begin, could you briefly introduce yourself?';
    const introState: MockInterviewFlowState = withSession({
      step: 'awaiting_introduction',
      conversationalFlow: true,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      lastAgentMessage: introPrompt,
      conversationContext: ['Candidate: Good'],
    });
    const res = await handleMockInterviewText(introState, user, 'Could you say that again?');
    expect(res.state.step).toBe('awaiting_introduction');
    expect(res.state.agentTurnCount).toBe(1);
    expect(res.state.conversationContext).toEqual(['Candidate: Good']);
    expect(res.messages[0].text).toBe(introPrompt);
    expect(mocked.startMockInterview).not.toHaveBeenCalled();
  });

  test('repeat request during awaiting_interview_close repeats closing speech locally without calling OpenAI or consuming closing turns', async () => {
    mocked.answerMockInterviewClosingQuestion.mockClear();
    const closingSpeech = 'Python lists are mutable sequences. Would you like to ask another question?';
    const closingState: MockInterviewFlowState = withSession({
      step: 'awaiting_interview_close',
      conversationalFlow: true,
      interviewId: 420,
      subject: 'python',
      closingQuestionCount: 1,
      conversationSpeech: closingSpeech,
    });
    const res = await handleMockInterviewText(closingState, user, 'Can you repeat that?');
    expect(res.state.step).toBe('awaiting_interview_close');
    expect(res.state.closingQuestionCount).toBe(1);
    expect(res.state.agentTurnCount).toBe(1);
    expect(res.messages[0].text).toBe(closingSpeech);
    expect(mocked.answerMockInterviewClosingQuestion).not.toHaveBeenCalled();
  });

  test.each([
    "I don't want to introduce myself.",
    'Can we skip the introduction?',
    "Let's start the interview.",
    'I prefer to start directly.',
  ])('natural skip request "%s" during awaiting_introduction skips directly to Q1 without thanking for intro', async (phrase) => {
    mocked.startMockInterview.mockClear().mockResolvedValueOnce({
      interview_id: 421,
      question: 'What is a Python list?',
      question_order: 1,
      total_questions: 5,
    } as never);
    const intro: MockInterviewFlowState = withSession({
      step: 'awaiting_introduction',
      conversationalFlow: true,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
    });
    const res = await handleMockInterviewText(intro, user, phrase);
    expect(res.state.step).toBe('in_interview');
    expect(res.state.introSkipped).toBe(true);
    expect(res.messages[0].text).not.toContain('Thank you for introducing yourself');
    expect(res.messages[0].text).toContain('What is a Python list?');
  });

  test('normal introduction mentioning "repeat" is not misclassified as a repeat command', async () => {
    mocked.startMockInterview.mockClear().mockResolvedValueOnce({
      interview_id: 422,
      question: 'What is a Python tuple?',
      question_order: 1,
      total_questions: 5,
    } as never);
    const intro: MockInterviewFlowState = withSession({
      step: 'awaiting_introduction',
      conversationalFlow: true,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
    });
    const res = await handleMockInterviewText(intro, user, 'I built an automation script to repeat daily reports.');
    expect(res.state.step).toBe('in_interview');
    expect(res.state.introSkipped).toBe(false);
    expect(res.messages[0].text).toContain('Thank you for introducing yourself.');
  });

  it('Phase 3: routes standalone inability and explanation requests to clarification without grading as wrong answer', async () => {
    mocked.clarifyMockInterviewQuestion.mockResolvedValue({
      reply: 'A Python list is an ordered, mutable collection of items.',
    } as never);
    const baseState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 1,
      realQuestionIndex: 1,
      question: 'What is a list in Python?',
    });

    const inabilityPhrases = [
      'I am not sure.',
      'I have no idea.',
      "I don't understand this question.",
      'Can you explain this concept?',
      'Please explain how this works.',
      'I need a simple explanation.',
      'Can you teach me this topic?',
    ];

    for (const phrase of inabilityPhrases) {
      mocked.clarifyMockInterviewQuestion.mockClear();
      mocked.submitMockInterviewAnswer.mockClear();
      const res = await handleMockInterviewText(baseState, user, phrase);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalledTimes(1);
      expect(res.state.questionOrder).toBe(1);
      expect(res.state.clarificationHistory?.length).toBe(2);
      expect(res.state.conversationSpeech).toContain('Is your doubt clear? Shall we continue with the interview question?');
    }
  });

  it('Phase 3: supports explanation loop and reveal_and_advance on Q1 without double advancing', async () => {
    mocked.submitMockInterviewAnswer.mockReset();
    mocked.clarifyMockInterviewQuestion.mockReset();
    mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({
      reply: 'Lists store ordered items in square brackets and can be modified after creation.',
    } as never);
    mocked.submitMockInterviewAnswer
      .mockResolvedValueOnce({
        done: false,
        prepared: true,
        ideal_answer: 'A list in Python is an ordered, mutable sequence defined using square brackets [].',
        question_order: 1,
      } as never)
      .mockResolvedValueOnce({
        done: false,
        verdict: null,
        verdict_reason: 'Answer revealed by interviewer.',
        ideal_answer: 'A list in Python is an ordered, mutable sequence defined using square brackets [].',
        question: 'What is a tuple in Python?',
        question_order: 2,
        real_question_index: 2,
        total_questions: 5,
      } as never);

    const q1: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 1,
      realQuestionIndex: 1,
      question: 'What is a list in Python?',
    });

    const step1 = await handleMockInterviewText(q1, user, 'Can you explain what a list is in Python?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(step1.state.questionOrder).toBe(1);
    expect(step1.state.clarificationHistory).toHaveLength(2);

    const step2 = await handleMockInterviewText(step1.state, user, 'I still don\'t know. You tell me the answer.');
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith(
      'token',
      410,
      1,
      '',
      0,
      false,
      { prepareReveal: true },
    );
    expect(step2.state.step).toBe('in_interview');
    expect(step2.state.questionOrder).toBe(1);
    expect(step2.state.pendingReveal?.questionOrder).toBe(1);
    expect(step2.state.conversationSpeech).toContain('A list in Python is an ordered, mutable sequence defined using square brackets [].');

    const step3 = await handleMockInterviewText(step2.state, user, FINALIZE_REVEAL_ACTION);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(2);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 1, '', 0, false, { reveal: true });
    expect(step3.state.step).toBe('in_interview');
    expect(step3.state.questionOrder).toBe(2);
    expect(step3.state.realQuestionIndex).toBe(2);
    expect(step3.state.question).toBe('What is a tuple in Python?');
    expect(step3.state.pendingReveal).toBeUndefined();
    expect(step3.state.clarificationHistory).toEqual([]);
    expect(step3.state.conversationSpeech).toContain('Question 2 of 5: What is a tuple in Python?');
  });

  it('Phase 3: handles reveal_and_advance variations and final question closing transition', async () => {
    mocked.submitMockInterviewAnswer.mockReset();
    const revealPhrases = [
      'Just tell me the answer.',
      'You tell me the correct answer.',
      'I want to see the solution.',
      'Can you show me how to solve it?',
    ];

    const midState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 2,
      realQuestionIndex: 2,
      question: 'What is a tuple in Python?',
    });

    for (const phrase of revealPhrases) {
      mocked.submitMockInterviewAnswer
        .mockResolvedValueOnce({
          done: false,
          prepared: true,
          ideal_answer: 'A tuple is an immutable ordered sequence.',
          question_order: 2,
        } as never)
        .mockResolvedValueOnce({
          done: false,
          verdict: null,
          verdict_reason: 'Answer revealed by interviewer.',
          ideal_answer: 'A tuple is an immutable ordered sequence.',
          question: 'What is a set in Python?',
          question_order: 3,
          real_question_index: 3,
          total_questions: 5,
        } as never);
      const prepared = await handleMockInterviewText(midState, user, phrase);
      expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 2, '', 0, false, { prepareReveal: true });
      expect(prepared.state.questionOrder).toBe(2);
      expect(prepared.state.conversationSpeech).toContain('A tuple is an immutable ordered sequence.');

      const finalized = await handleMockInterviewText(prepared.state, user, FINALIZE_REVEAL_ACTION);
      expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 2, '', 0, false, { reveal: true });
      expect(finalized.state.questionOrder).toBe(3);
    }

    const q5State: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 5,
      realQuestionIndex: 5,
      question: 'What is a decorator in Python?',
    });

    mocked.submitMockInterviewAnswer
      .mockResolvedValueOnce({
        done: false,
        prepared: true,
        ideal_answer: 'A decorator wraps a function to extend its behavior.',
        question_order: 5,
      } as never)
      .mockResolvedValueOnce({
        done: true,
        verdict: null,
        verdict_reason: 'Answer revealed by interviewer.',
        ideal_answer: 'A decorator wraps a function to extend its behavior.',
        question_order: 5,
        real_question_index: 5,
        total_questions: 5,
      } as never);

    const preparedFinal = await handleMockInterviewText(q5State, user, 'Just tell me the answer.');
    expect(preparedFinal.state.step).toBe('in_interview');
    expect(preparedFinal.state.conversationSpeech).toContain('A decorator wraps a function to extend its behavior.');

    const finalRes = await handleMockInterviewText(preparedFinal.state, user, FINALIZE_REVEAL_ACTION);
    expect(finalRes.state.step).toBe('awaiting_interview_close');
    expect(finalRes.state.conversationSpeech).toContain('That was my last question.');
  });

  it('Phase 3: supports hint, repeat, skip, and still evaluates genuine technical answers containing know/not sure', async () => {
    const qState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 2,
      realQuestionIndex: 2,
      question: 'What is a list in Python?',
      lastEvaluationFeedback: {
        question: 'What is a tuple in Python?',
        feedback: 'Correct. Nice explanation of tuples!',
        idealAnswer: 'Tuples are immutable sequences.',
      },
    });

    // Hints
    for (const hintPhrase of ['Can you provide a clue?', 'Help me understand where to start.']) {
      mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({
        reply: 'Think about mutable sequences in square brackets.',
      } as never);
      const res = await handleMockInterviewText(qState, user, hintPhrase);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalled();
      expect(res.state.questionOrder).toBe(2);
    }

    // Repeat question & repeat previous feedback
    const repQ = await handleMockInterviewText(qState, user, 'Repeat the question.');
    expect(repQ.state.conversationSpeech).toContain('What is a list in Python?');
    const repFb = await handleMockInterviewText(qState, user, 'Repeat your previous feedback.');
    expect(repFb.state.conversationSpeech).toContain('Correct. Nice explanation of tuples!');

    // Skip
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'wrong',
      verdict_reason: 'Skipped.',
      question: 'What is a dictionary in Python?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const skipRes = await handleMockInterviewText(qState, user, 'I want to skip this question.');
    expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 2, '', 0, false, { skipped: true });
    expect(skipRes.state.questionOrder).toBe(3);

    // Real technical answer containing "not sure"
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Good explanation of mutability and ordering.',
      question: 'What is a dictionary in Python?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const answerText = 'I am not sure about the exact syntax, but a Python list is mutable and ordered.';
    const ansRes = await handleMockInterviewText(qState, user, answerText);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 2, answerText, undefined, undefined);
    expect(ansRes.state.questionOrder).toBe(3);
  });

  it('Phase 3 remediation: handles negation, because-inability, show-me-how, technical uncertainty answers, and reveal API failure safely', async () => {
    const qState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 410,
      roundType: 'technical',
      subject: 'python',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 2,
      realQuestionIndex: 2,
      question: 'What is a decorator in Python?',
    });

    const doubtUtterances = [
      "I don't know the answer because I haven't used this feature.",
      'I have no idea why this happens.',
      'Show me how to implement a decorator.',
      'Can you explain this concept?',
      'Give me a hint.',
      'Tell me about Python decorators.',
      "Don't tell me the answer yet.",
      "Don't reveal the solution.",
    ];
    for (const phrase of doubtUtterances) {
      mocked.clarifyMockInterviewQuestion.mockResolvedValueOnce({ reply: 'Here is a helpful explanation.' } as never);
      mocked.submitMockInterviewAnswer.mockClear();
      const res = await handleMockInterviewText(qState, user, phrase);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(res.state.questionOrder).toBe(2);
    }

    const answerUtterances = [
      'I am not sure, but a Python list is mutable.',
      "I don't know the exact syntax, but I understand the concept.",
    ];
    for (const ans of answerUtterances) {
      mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
        done: false,
        verdict: 'partial',
        verdict_reason: 'Good core idea.',
        question: 'What is a generator?',
        question_order: 3,
        real_question_index: 3,
        total_questions: 5,
      } as never);
      const res = await handleMockInterviewText(qState, user, ans);
      expect(mocked.submitMockInterviewAnswer).toHaveBeenLastCalledWith('token', 410, 2, ans, undefined, undefined);
      expect(res.state.questionOrder).toBe(3);
    }

    // Reveal preparation failure does not advance
    mocked.submitMockInterviewAnswer.mockReset();
    mocked.submitMockInterviewAnswer.mockRejectedValueOnce(new Error('503 Service Unavailable'));
    await expect(handleMockInterviewText(qState, user, 'Tell me the answer.')).rejects.toThrow('503 Service Unavailable');
    expect(qState.questionOrder).toBe(2);

    // Reveal finalization failure does not advance
    mocked.submitMockInterviewAnswer.mockRejectedValueOnce(new Error('503 Finalize Unavailable'));
    const preparedForFail: MockInterviewFlowState = { ...qState, pendingReveal: { questionOrder: 2, text: 'Here is the answer: Decorators wrap functions.' } };
    await expect(handleMockInterviewText(preparedForFail, user, FINALIZE_REVEAL_ACTION)).rejects.toThrow('503 Finalize Unavailable');
    expect(preparedForFail.questionOrder).toBe(2);

    // Reveal never speaks a timeout verdict_reason if ideal_answer is empty
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: null,
      verdict_reason: 'No answer was submitted before the time limit.',
      ideal_answer: null,
      question: 'What is a generator?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const noIdealRes = await handleMockInterviewText(qState, user, 'Tell me the answer.');
    expect(noIdealRes.state.conversationTransition).not.toContain('time limit');
  });

  it('SQL speech & intent handling: clarifies doubts, handles "Can you answer?", refuses fabricated rewrite of "backless", and submits real SQL answers', async () => {
    const sqlState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 420,
      roundType: 'technical',
      subject: 'sql',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 1,
      realQuestionIndex: 1,
      question: 'How does filtering work in SQL?',
    });

    // Doubts / help requests -> must NOT be submitted as technical answers or advance questionCount
    for (const doubtText of [
      'Can you explain the WHERE clause?',
      'Can you answer?',
      "I don't understand this question.",
      'What is the difference between DELETE and TRUNCATE?',
    ]) {
      mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({ reply: 'Here is a clear explanation.' } as never);
      mocked.submitMockInterviewAnswer.mockClear();
      const res = await handleMockInterviewText(sqlState, user, doubtText);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalledTimes(1);
      expect(res.state.questionOrder).toBe(1);
    }

    // Ambiguous/corrupted transcript "backless" -> asks to repeat/clarify, does NOT fabricate "WHERE clause" or submit
    mocked.submitMockInterviewAnswer.mockClear();
    const ambiguousRes = await handleMockInterviewText(sqlState, user, 'backless');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(ambiguousRes.state.questionOrder).toBe(1);
    expect(ambiguousRes.messages[0].text).toContain('repeat or clarify');
    expect(ambiguousRes.messages[0].text).not.toContain('WHERE clause');

    // Real SQL answer -> submitted normally
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Accurate explanation of WHERE.',
      question: 'What is a primary key?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const sqlAnswer = 'The WHERE clause filters rows based on a condition.';
    const ansRes = await handleMockInterviewText(sqlState, user, sqlAnswer);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 420, 1, sqlAnswer, undefined, undefined);
    expect(ansRes.state.questionOrder).toBe(2);
  });

  it('continue phrases after doubt confirmation re-ask the original question without submitting as an answer', async () => {
    const waitingState: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 421,
      roundType: 'technical',
      subject: 'sql',
      difficulty: 'beginner',
      questionCount: 5,
      totalQuestions: 5,
      questionOrder: 1,
      realQuestionIndex: 1,
      question: 'What is a subquery in SQL?',
      awaitingClarificationConfirmation: true,
      clarificationHistory: [
        { role: 'candidate', text: 'I have a doubt. Can you explain the UPDATE statement?' },
        { role: 'interviewer', text: 'UPDATE modifies existing rows.' },
      ],
    });

    for (const phrase of [
      'Continue.',
      'Continue the interview.',
      'Continue the interview, please.',
      "Let's continue.",
      'Yes, continue.',
      "My doubt is clear. Let's continue.",
      "I'm ready for the next question.",
      'You can continue.',
    ]) {
      mocked.submitMockInterviewAnswer.mockClear();
      const res = await handleMockInterviewText(waitingState, user, phrase);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(res.state.questionOrder).toBe(1);
      expect(res.state.awaitingClarificationConfirmation).toBe(false);
      expect(res.state.question).toBe('What is a subquery in SQL?');
      expect(res.messages[0].text).toContain('What is a subquery in SQL?');
    }
  });

  it('handles general Python learning doubt during a Django question without submitting an answer', async () => {
    mocked.submitMockInterviewAnswer.mockClear();
    mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({
      reply: 'Start with Python variables, loops, and functions, and practise small daily exercises.',
    });
    const djangoState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 430,
      roundType: 'technical',
      subject: 'django',
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
      question: 'What is a model in Django?',
    });
    const res = await handleMockInterviewText(
      djangoState,
      user,
      'I have it. Can you explain me the Python, how to learn Python easily?',
    );
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalledTimes(1);
    expect(res.state.questionOrder).toBe(5);
    expect(res.state.awaitingClarificationConfirmation).toBe(true);
    expect(res.messages[0].text).toContain('Is your doubt clear? Shall we continue with the interview question?');
  });

  it('asks candidate to repeat garbled post-interview transcripts instead of guessing CD/technical topics', async () => {
    mocked.answerMockInterviewClosingQuestion.mockClear();
    const garbled = 'Okay, one more CD and my post. Okay, one more CD may be for. Not get.';
    expect(isUnclearConversationTranscript(garbled)).toBe(true);
    expect(isUnclearConversationTranscript('What is a REST API?')).toBe(false);

    const closingState = withSession({
      step: 'awaiting_interview_close',
      interviewId: 431,
      totalQuestions: 5,
    });
    const res = await handleMockInterviewText(closingState, user, garbled);
    expect(mocked.answerMockInterviewClosingQuestion).not.toHaveBeenCalled();
    expect(res.state.step).toBe('awaiting_interview_close');
    expect(res.messages[0].text).toContain('Could you please repeat');
  });

  it('startWeakSkillsPracticeState resets stale completion speech and starts a fresh 5-question session', () => {
    const completedState = withSession({
      step: 'completed',
      interviewId: 400,
      roleName: 'Full Stack Developer',
      difficulty: 'intermediate',
      conversationSpeech: 'Interview complete. Your scores and answer feedback are ready.',
      conversationTransition: 'Old feedback',
      summary: { interview_id: 400, overall_score: 7.5 },
      clarificationHistory: [{ role: 'candidate', text: 'old doubt' }],
      pendingReveal: { questionOrder: 5, text: 'old reveal' },
      agentTurnCount: 9,
    });
    const practiceState = startWeakSkillsPracticeState(completedState, {
      interview_id: 401,
      question: 'What is an API request?',
      question_order: 1,
      real_question_index: 1,
      total_questions: 5,
    });
    expect(practiceState.step).toBe('in_interview');
    expect(practiceState.interviewMode).toBe('weak_topic_practice');
    expect(practiceState.interviewId).toBe(401);
    expect(practiceState.conversationSpeech).toBe('Question 1 of 5: What is an API request?');
    expect(practiceState.conversationTransition).toBeUndefined();
    expect(practiceState.summary).toBeUndefined();
    expect(practiceState.pendingReveal).toBeUndefined();
    expect(practiceState.clarificationHistory).toEqual([]);
    expect(practiceState.agentTurnCount).toBe(1);
  });

  it('reveals answer and advances on inability-to-answer phrases while keeping "explain what this question means" as doubt', async () => {
    const q3: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 440,
      roundType: 'technical',
      subject: 'backend',
      questionOrder: 3,
      realQuestionIndex: 3,
      totalQuestions: 5,
      question: 'What is one core concept in backend development?',
    });

    // "Can you explain what this question means?" stays a doubt (does not reveal/advance)
    mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({
      reply: 'It is asking about a foundational backend concept such as REST APIs or databases.',
    } as never);
    mocked.submitMockInterviewAnswer.mockClear();
    const doubtRes = await handleMockInterviewText(q3, user, 'Can you explain what this question means?');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(doubtRes.state.questionOrder).toBe(3);
    expect(doubtRes.state.awaitingClarificationConfirmation).toBe(true);

    const revealPhrases = [
      "I don't know the answer.",
      "I don't know. Can you tell me?",
      'I cannot answer this question.',
      'Please explain the answer.',
      "I don't have an answer. What is the answer?",
      "That's not my doubt. You asked this question, but I don't have the answer, so I would know the answer.",
    ];

    for (const phrase of revealPhrases) {
      mocked.submitMockInterviewAnswer.mockReset()
        .mockResolvedValueOnce({
          done: false,
          prepared: true,
          ideal_answer: 'RESTful APIs let frontend clients communicate with backend servers over HTTP.',
          question_order: 3,
        } as never)
        .mockResolvedValueOnce({
          done: false,
          verdict: null,
          verdict_reason: 'Answer revealed by interviewer.',
          ideal_answer: 'RESTful APIs let frontend clients communicate with backend servers over HTTP.',
          question: 'What is database indexing?',
          question_order: 4,
          real_question_index: 4,
          total_questions: 5,
        } as never);

      const prepared = await handleMockInterviewText(q3, user, phrase);
      expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 440, 3, '', 0, false, { prepareReveal: true });
      expect(prepared.state.pendingReveal?.questionOrder).toBe(3);
      expect(prepared.state.conversationSpeech).toContain('RESTful APIs');

      const advanced = await handleMockInterviewText(prepared.state, user, FINALIZE_REVEAL_ACTION);
      expect(advanced.state.questionOrder).toBe(4);
      expect(advanced.state.question).toBe('What is database indexing?');
    }
  });

  it('preserves full answer after "Wait a second" while keeping standalone "Wait a second" as thinking_time', async () => {
    const q1: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 450,
      roundType: 'technical',
      subject: 'sql',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
      question: 'What is one core concept in SQL and relational databases?',
    });

    // Standalone "Wait a second" -> thinking_time
    mocked.submitMockInterviewAnswer.mockClear();
    const waitRes = await handleMockInterviewText(q1, user, 'Wait a second');
    expect(waitRes.state.currentIntent).toBe('thinking_time');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();

    // Full answer after "Wait a second" -> evaluated as answer
    const fullAnswer = 'Wait, wait, I can answer it. Wait a second. One core concept in SQL and a relational database is ACID transactions. A set of four guarantees that ensure database operations stay reliable and accurate even during errors or system crashes.';
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Great explanation of ACID transactions.',
      question: 'What is a function in JavaScript?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const ansRes = await handleMockInterviewText(q1, user, fullAnswer);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 450, 1, fullAnswer, undefined, undefined);
    expect(ansRes.state.questionOrder).toBe(2);
  });

  it('treats imperative "Explain the Python inheritance concept" as doubt while evaluating real explanations as answers', async () => {
    const q4: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 451,
      roundType: 'technical',
      subject: 'html',
      questionOrder: 4,
      realQuestionIndex: 4,
      totalQuestions: 5,
      question: 'What is the purpose of an HTML element?',
    });

    mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({
      reply: 'Inheritance in Python lets a child class reuse methods and attributes from a parent class.',
    } as never);
    mocked.submitMockInterviewAnswer.mockClear();
    const doubtRes = await handleMockInterviewText(q4, user, 'Explain the Python inheritance concept.');
    expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
    expect(mocked.clarifyMockInterviewQuestion).toHaveBeenCalledTimes(1);
    expect(doubtRes.state.questionOrder).toBe(4);
    expect(doubtRes.state.awaitingClarificationConfirmation).toBe(true);

    // Genuine technical explanation is evaluated as an answer
    const realAnswer = 'Explain why it is useful: it means browsers can structure headings, paragraphs, and links semantically.';
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Good explanation.',
      question: 'What is state in React?',
      question_order: 5,
      real_question_index: 5,
      total_questions: 5,
    } as never);
    const ansRes = await handleMockInterviewText(q4, user, realAnswer);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 451, 4, realAnswer, undefined, undefined);
    expect(ansRes.state.questionOrder).toBe(5);
  });

  it('ignores stale "skip this" during awaiting_interview_close while preserving View score and feedback and in-interview skip', async () => {
    // In-interview genuine "skip this question" still skips
    const q3: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 452,
      questionOrder: 3,
      realQuestionIndex: 3,
      totalQuestions: 5,
      question: 'What does HTTP GET do?',
    });
    mocked.submitMockInterviewAnswer.mockResolvedValueOnce({
      done: false,
      question: 'What is an HTML element?',
      question_order: 4,
      real_question_index: 4,
      total_questions: 5,
    } as never);
    const skipRes = await handleMockInterviewText(q3, user, 'skip this question');
    expect(skipRes.state.questionOrder).toBe(4);

    // Post-interview stale "skip this" does not call closing Q&A
    const closing: MockInterviewFlowState = withSession({
      step: 'awaiting_interview_close',
      interviewId: 452,
      totalQuestions: 5,
    });
    mocked.answerMockInterviewClosingQuestion.mockClear();
    const staleSkip = await handleMockInterviewText(closing, user, 'skip this');
    expect(mocked.answerMockInterviewClosingQuestion).not.toHaveBeenCalled();
    expect(staleSkip.state.step).toBe('awaiting_interview_close');

    // View score and feedback still works
    mocked.endMockInterview.mockResolvedValueOnce({ interview_id: 452, overall_score: 7.5, scorecard: [] } as never);
    const feedbackRes = await handleMockInterviewText(closing, user, 'View score and feedback');
    expect(mocked.endMockInterview).toHaveBeenCalledWith('token', 452);
    expect(feedbackRes.state.step).toBe('completed');
  });

  it('produces exactly one skip message and one reveal explanation message per candidate turn', async () => {
    const q2: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 453,
      questionOrder: 2,
      realQuestionIndex: 2,
      totalQuestions: 5,
      question: 'What is a function in JavaScript?',
    });

    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      question: 'What is a REST API?',
      question_order: 3,
      real_question_index: 3,
      total_questions: 5,
    } as never);
    const skipRes = await handleMockInterviewText(q2, user, 'I want to skip this question.');
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(skipRes.messages).toHaveLength(1);
    expect(skipRes.messages[0].text).toContain("Okay, we'll skip this question and move on.");

    // Skipping the final question keeps skipFeedback in conversationTransition only (not duplicated in conversationSpeech)
    const q5: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 453,
      questionOrder: 5,
      realQuestionIndex: 5,
      totalQuestions: 5,
      question: 'What is a decorator?',
    });
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({ done: true } as never);
    const finalSkipRes = await handleMockInterviewText(q5, user, 'I want to skip this question.');
    expect(finalSkipRes.state.step).toBe('awaiting_interview_close');
    expect(finalSkipRes.state.conversationTransition).toBe("Okay, we'll skip this question and move on.");
    expect(finalSkipRes.state.conversationSpeech).not.toContain("Okay, we'll skip this question and move on.");

    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      prepared: true,
      ideal_answer: 'A REST API uses HTTP methods like GET and POST to exchange data.',
      question_order: 3,
    } as never);
    const revealRes = await handleMockInterviewText(skipRes.state, user, "I don't know the answer. Can you explain it?");
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(revealRes.messages).toHaveLength(1);
    expect(revealRes.messages[0].text).toContain('A REST API uses HTTP methods like GET and POST to exchange data.');
  });

  it('distinguishes reveal requests from genuine doubts and continues cleanly on post-reveal continuation', async () => {
    const q1: MockInterviewFlowState = withSession({
      step: 'in_interview',
      conversationalFlow: true,
      interviewId: 505,
      roundType: 'technical',
      subject: 'python',
      question: 'What is a route in Flask or Django?',
      questionOrder: 1,
      realQuestionIndex: 1,
      totalQuestions: 5,
    });

    // 1 & 2. "I don't know. Can you explain?" and "I don't know about Flask or Django. Can you explain me?" -> reveal_and_advance directly
    for (const revealPhrase of [
      "I don't know. Can you explain?",
      "I don't know about Flask or Django. Can you explain me?",
      'I am not familiar with this concept.',
    ]) {
      mocked.clarifyMockInterviewQuestion.mockReset();
      mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
        done: false,
        prepared: true,
        ideal_answer: 'A route maps a URL path to a view function that handles the request and returns a response.',
        question_order: 1,
      } as never);
      const res = await handleMockInterviewText(q1, user, revealPhrase);
      expect(mocked.clarifyMockInterviewQuestion).not.toHaveBeenCalled();
      expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 505, 1, '', 0, false, { prepareReveal: true });
      expect(res.state.pendingReveal?.questionOrder).toBe(1);
      expect(res.state.awaitingClarificationConfirmation).toBe(false);
      expect(res.messages[0].text).toContain('A route maps a URL path to a view function');
    }

    // 3 & 4. Genuine doubts -> clarify without revealing, then correct answer evaluates normally
    for (const doubtPhrase of [
      'Can you explain what the question means?',
      'What do you mean by middleware?',
      "I know the concept, but I don't understand what you are asking.",
    ]) {
      mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({ reply: 'A route connects a URL to a handler function.' });
      mocked.submitMockInterviewAnswer.mockReset();
      const doubtRes = await handleMockInterviewText(q1, user, doubtPhrase);
      expect(mocked.submitMockInterviewAnswer).not.toHaveBeenCalled();
      expect(doubtRes.state.awaitingClarificationConfirmation).toBe(true);
      expect(doubtRes.state.pendingReveal).toBeUndefined();
    }

    mocked.clarifyMockInterviewQuestion.mockReset().mockResolvedValueOnce({ reply: 'It asks how URLs map to handlers.' });
    const clarified = await handleMockInterviewText(q1, user, 'Can you explain what the question means?');
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: 'correct',
      verdict_reason: 'Accurate explanation of routing.',
      question: 'What is a template in Django?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const answered = await handleMockInterviewText(clarified.state, user, 'A route maps a URL path to a view function.');
    expect(answered.state.questionOrder).toBe(2);
    expect(answered.messages[0].text).toContain('Correct!');

    // 5. Post-reveal continuation ("Can you continue the interview? I don't have this explanation.")
    //    must finalize reveal and advance to Q2 without evaluating as an answer or repeating reveal.
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      prepared: true,
      ideal_answer: 'A route maps a URL path to a view function.',
      question_order: 1,
    } as never);
    const revealed = await handleMockInterviewText(q1, user, "I don't know about Flask or Django. Can you explain me?");
    mocked.submitMockInterviewAnswer.mockReset().mockResolvedValueOnce({
      done: false,
      verdict: null,
      verdict_reason: 'Answer revealed by interviewer.',
      processing_status: 'revealed',
      question: 'What is a template in Django?',
      question_order: 2,
      real_question_index: 2,
      total_questions: 5,
    } as never);
    const postReveal = await handleMockInterviewText(
      revealed.state,
      user,
      "Can you continue the interview? I don't have this explanation.",
    );
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledTimes(1);
    expect(mocked.submitMockInterviewAnswer).toHaveBeenCalledWith('token', 505, 1, '', 0, false, { reveal: true });
    expect(postReveal.state.questionOrder).toBe(2);
    expect(postReveal.state.pendingReveal).toBeUndefined();
    expect(postReveal.messages).toHaveLength(1);
    expect(postReveal.messages[0].text).toContain('Question 2 of 5:');
    expect(postReveal.messages[0].text).not.toContain('Not exactly');
    expect(postReveal.messages[0].text).not.toContain('Here is the answer');
  });
});
