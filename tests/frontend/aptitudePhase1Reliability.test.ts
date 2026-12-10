jest.mock('../../src/lib/aptitudeApi', () => ({
  abandonAptitudeTest: jest.fn(),
  createAptitudeTest: jest.fn(),
  ensureAptitudeSession: jest.fn(),
  getAptitudeQuestion: jest.fn(),
  getAptitudeResults: jest.fn(),
  requestAptitudeHint: jest.fn(),
  submitAptitudeAnswer: jest.fn(),
  downloadAptitudeReport: jest.fn(),
  skipAptitudeQuestion: jest.fn(),
  getMixedTestConfig: jest.fn(),
  saveMixedTestConfig: jest.fn(),
}));

import {
  handleAptitudeText,
  openAptitudeChat,
  RETRY_CONNECT_APTITUDE,
  RETRY_START_TEST,
  START_CONTEXTUAL_CHAPTER,
  START_CONTEXTUAL_LESSON,
  type AptitudeFlowState,
} from '../../src/lib/aptitudeFlow';
import * as api from '../../src/lib/aptitudeApi';

const user = { id: 'u1', name: 'Learner One', email: 'l@example.test', mobile: '', initial: 'L' };
const sampleQuestion: api.AptitudeQuestion = {
  test_id: 'test-1',
  sequence: 1,
  total_questions: 10,
  category: 'Quantitative Aptitude',
  topic: 'Percentages',
  difficulty: 'Easy',
  question: 'What is 10% of 200?',
  options: { A: '10', B: '20', C: '30', D: '40' },
  allowed_time_seconds: 60,
  hints_remaining: 2,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Phase 1 reliability fixes', () => {
  test('direct practice connection retry uses explicit action and restores direct practice', async () => {
    jest.mocked(api.ensureAptitudeSession).mockRejectedValueOnce(new Error('network timeout'));
    const failed = await openAptitudeChat(user);
    expect(failed.state.connectError).toBe('network timeout');
    expect(failed.state.sessionToken).toBeUndefined();
    expect(failed.messages[0].options).toEqual([{ label: 'Try again', value: RETRY_CONNECT_APTITUDE }]);

    jest.mocked(api.ensureAptitudeSession).mockResolvedValueOnce({
      sessionToken: 'session-direct',
      student: { id: 'u1', name: 'Learner One', email: 'l@example.test', mobile: '' },
    } as Awaited<ReturnType<typeof api.ensureAptitudeSession>>);

    const retried = await handleAptitudeText(failed.state, RETRY_CONNECT_APTITUDE, user);
    expect(retried.state.sessionToken).toBe('session-direct');
    expect(retried.state.connectError).toBeUndefined();
    expect(retried.messages[0].options).toEqual(
      expect.arrayContaining([
        { label: 'Mixed Test', value: 'mixed' },
        { label: 'Category Practice', value: 'category_practice' },
      ])
    );
  });

  test('lesson contextual practice connection retry preserves lesson identifiers and source context', async () => {
    const lessonContext = {
      course: 'aptitude-quant',
      lesson: 'percentages',
      title: 'Percentages',
      category: 'Quantitative Aptitude',
      topic: 'Percentages',
    };
    jest.mocked(api.ensureAptitudeSession).mockRejectedValueOnce(new Error('gateway down'));
    const failed = await openAptitudeChat(user, lessonContext);
    expect(failed.state.contextualLesson).toEqual(lessonContext);
    expect(failed.messages[0].options).toEqual([{ label: 'Try again', value: RETRY_CONNECT_APTITUDE }]);

    jest.mocked(api.ensureAptitudeSession).mockResolvedValue({
      sessionToken: 'session-lesson',
      student: { id: 'u1', name: 'Learner One', email: 'l@example.test', mobile: '' },
    } as Awaited<ReturnType<typeof api.ensureAptitudeSession>>);

    const retried = await handleAptitudeText(failed.state, RETRY_CONNECT_APTITUDE, user);
    expect(retried.state.sessionToken).toBe('session-lesson');
    expect(retried.state.contextualLesson).toEqual(lessonContext);
    expect(retried.messages[0].text).toContain('Percentages practice is ready');

    jest.mocked(api.createAptitudeTest).mockResolvedValueOnce({ test_id: 'lesson-test', status: 'ready' });
    jest.mocked(api.getAptitudeQuestion).mockResolvedValueOnce({ ...sampleQuestion, test_id: 'lesson-test' });
    const started = await handleAptitudeText(retried.state, START_CONTEXTUAL_LESSON, user);
    expect(api.createAptitudeTest).toHaveBeenCalledWith(
      'session-lesson',
      expect.objectContaining({ mode: 'category_practice', contextual_lesson: lessonContext })
    );
    expect(started.state.step).toBe('awaiting_question');
  });

  test('chapter contextual practice connection retry preserves chapter identifiers and returnLesson', async () => {
    const chapterContext = {
      course: 'aptitude-quant',
      chapter: 'numbers',
      title: 'Numbers',
      category: 'Quantitative Aptitude',
      topics: ['Percentages', 'Averages'],
      returnLesson: 'percentages',
    };
    jest.mocked(api.ensureAptitudeSession).mockRejectedValueOnce(new Error('gateway down'));
    const failed = await openAptitudeChat(user, chapterContext);
    expect(failed.state.contextualChapter).toEqual(chapterContext);
    expect(failed.messages[0].options).toEqual([{ label: 'Try again', value: RETRY_CONNECT_APTITUDE }]);

    jest.mocked(api.ensureAptitudeSession).mockResolvedValue({
      sessionToken: 'session-chapter',
      student: { id: 'u1', name: 'Learner One', email: 'l@example.test', mobile: '' },
    } as Awaited<ReturnType<typeof api.ensureAptitudeSession>>);

    const retried = await handleAptitudeText(failed.state, RETRY_CONNECT_APTITUDE, user);
    expect(retried.state.sessionToken).toBe('session-chapter');
    expect(retried.state.contextualChapter).toEqual(chapterContext);
    expect(retried.messages[0].text).toContain('Numbers');

    jest.mocked(api.createAptitudeTest).mockResolvedValueOnce({ test_id: 'chapter-test', status: 'ready' });
    jest.mocked(api.getAptitudeQuestion).mockResolvedValueOnce({ ...sampleQuestion, test_id: 'chapter-test' });
    const started = await handleAptitudeText(retried.state, START_CONTEXTUAL_CHAPTER, user);
    expect(api.createAptitudeTest).toHaveBeenCalledWith(
      'session-chapter',
      expect.objectContaining({ mode: 'category_practice', contextual_chapter: chapterContext })
    );
    expect(started.state.step).toBe('awaiting_question');
  });

  test('repeated retry does not create duplicate tests once a test is already started', async () => {
    const failedStartState: AptitudeFlowState = {
      step: 'awaiting_mode',
      mode: 'category_practice',
      sessionToken: 'session-1',
      contextualLesson: {
        course: 'aptitude-quant',
        lesson: 'percentages',
        title: 'Percentages',
        category: 'Quantitative Aptitude',
        topic: 'Percentages',
      },
      startError: 'temporary failure',
    };

    jest.mocked(api.ensureAptitudeSession).mockResolvedValue({
      sessionToken: 'session-1',
      student: { id: 'u1', name: 'Learner One', email: 'l@example.test', mobile: '' },
    } as Awaited<ReturnType<typeof api.ensureAptitudeSession>>);
    jest.mocked(api.createAptitudeTest).mockResolvedValueOnce({ test_id: 'test-once', status: 'ready' });
    jest.mocked(api.getAptitudeQuestion).mockResolvedValueOnce({ ...sampleQuestion, test_id: 'test-once' });

    const first = await handleAptitudeText(failedStartState, RETRY_START_TEST, user);
    expect(api.createAptitudeTest).toHaveBeenCalledTimes(1);
    expect(first.state.testId).toBe('test-once');

    const second = await handleAptitudeText(first.state, RETRY_START_TEST, user);
    expect(api.createAptitudeTest).toHaveBeenCalledTimes(1);
    expect(second.state.testId).toBe('test-once');
  });

  test('early exit preserves contextual lesson return destination and Back to lesson option', async () => {
    const contextualLesson = {
      course: 'aptitude-quant',
      lesson: 'percentages',
      title: 'Percentages',
      category: 'Quantitative Aptitude',
      topic: 'Percentages',
    };
    const activeLessonState: AptitudeFlowState = {
      step: 'awaiting_question',
      mode: 'category_practice',
      sessionToken: 'session-1',
      testId: 'test-1',
      question: sampleQuestion,
      contextualLesson,
    };

    jest.mocked(api.abandonAptitudeTest).mockResolvedValueOnce({
      test_id: 'test-1',
      status: 'abandoned',
      abandoned: true,
      answered_count: 1,
      correct_count: 1,
      total_questions: 10,
    });

    const exited = await handleAptitudeText(activeLessonState, 'exit test');
    expect(exited.state.step).toBe('awaiting_mode');
    expect(exited.state.contextualLesson).toEqual(contextualLesson);
    expect(exited.messages[0].options).toContainEqual({
      label: 'Back to lesson',
      value: 'revise_lesson:aptitude-quant:percentages',
    });
  });

  test('early exit preserves contextual chapter return destination and Back to lesson option', async () => {
    const contextualChapter = {
      course: 'aptitude-quant',
      chapter: 'numbers',
      title: 'Numbers',
      category: 'Quantitative Aptitude',
      topics: ['Percentages', 'Averages'],
      returnLesson: 'averages',
    };
    const activeChapterState: AptitudeFlowState = {
      step: 'awaiting_question',
      mode: 'category_practice',
      sessionToken: 'session-1',
      testId: 'test-2',
      question: sampleQuestion,
      contextualChapter,
    };

    jest.mocked(api.abandonAptitudeTest).mockResolvedValueOnce({
      test_id: 'test-2',
      status: 'abandoned',
      abandoned: true,
      answered_count: 0,
      correct_count: 0,
      total_questions: 10,
    });

    const exited = await handleAptitudeText(activeChapterState, 'exit test');
    expect(exited.state.step).toBe('awaiting_mode');
    expect(exited.state.contextualChapter).toEqual(contextualChapter);
    expect(exited.messages[0].options).toContainEqual({
      label: 'Back to lesson',
      value: 'revise_lesson:aptitude-quant:averages',
    });
  });

  test('downloading PDF report after completion preserves Back to lesson option', async () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = jest.fn();

    try {
      jest.mocked(api.downloadAptitudeReport).mockResolvedValueOnce({
        filename: 'aptitude-report.pdf',
        content_type: 'application/pdf',
        data: btoa('%PDF-1.4'),
      });

      const completedChapterState: AptitudeFlowState = {
        step: 'completed',
        mode: 'category_practice',
        sessionToken: 'session-1',
        testId: 'test-2',
        contextualChapter: {
          course: 'aptitude-logical',
          chapter: 'patterns',
          title: 'Patterns and codes',
          category: 'Logical Reasoning',
          topics: ['Number Series', 'Coding-Decoding'],
          returnLesson: 'number-series',
        },
      };

      const result = await handleAptitudeText(completedChapterState, 'download report');
      expect(result.messages[0].text).toBe('Your Aptitude test report has been downloaded.');
      expect(result.messages[0].options).toContainEqual({
        label: 'Back to lesson',
        value: 'revise_lesson:aptitude-logical:number-series',
      });
    } finally {
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });
});
