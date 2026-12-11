/** Company Prep "Practise this" boxes open Aptitude, Communication and CodeForge on the lesson's topics,
 * while opening those agents the usual way stays exactly as it was. */
jest.mock('../../src/lib/aptitudeApi', () => ({
  abandonAptitudeTest: jest.fn(), createAptitudeTest: jest.fn(), ensureAptitudeSession: jest.fn(), getAptitudeQuestion: jest.fn(),
  getAptitudeResults: jest.fn(), requestAptitudeHint: jest.fn(), submitAptitudeAnswer: jest.fn(), downloadAptitudeReport: jest.fn(),
  skipAptitudeQuestion: jest.fn(), getMixedTestConfig: jest.fn(), saveMixedTestConfig: jest.fn(),
}));
jest.mock('../../src/lib/communicationApi', () => ({
  bridgeIdentity: jest.fn(), getGdTopics: jest.fn(), startGd: jest.fn(), respondGd: jest.fn(), endGd: jest.fn(),
  downloadGdReportPdf: jest.fn(), downloadSpeakingReportPdf: jest.fn(), downloadWritingReportPdf: jest.fn(), finishWritingChat: jest.fn(),
  endPronunciationSession: jest.fn(), endSpeaking: jest.fn(), endWriting: jest.fn(), getDailyChallengeToday: jest.fn(), getDashboard: jest.fn(),
  getHistory: jest.fn(), respondSpeaking: jest.fn(), respondWriting: jest.fn(), startPronunciationAttempt: jest.fn(),
  startPronunciationSession: jest.fn(), startSpeaking: jest.fn(), startWriting: jest.fn(), writingChat: jest.fn(), submitPronunciation: jest.fn(),
}));
jest.mock('../../src/lib/codeforgeApi', () => ({
  ensureSession: jest.fn(), listCourses: jest.fn(), listTechnologies: jest.fn(), listLevelProblems: jest.fn(), getProblem: jest.fn(),
  runProblem: jest.fn(), submitProblem: jest.fn(), submitMcqAnswer: jest.fn(), tutorChat: jest.fn(), finishAssessment: jest.fn(),
  getAssessmentProblem: jest.fn(), ASSESSMENT_KIND_LABELS: {},
}));

import fs from 'node:fs';
import path from 'node:path';
import * as aptitudeApi from '../../src/lib/aptitudeApi';
import * as communicationApi from '../../src/lib/communicationApi';
import * as codeforgeApi from '../../src/lib/codeforgeApi';
import { handleAptitudeText, initialAptitudeMessage, openAptitudeChat } from '../../src/lib/aptitudeFlow';
import { MENU_OPTIONS, handleCommunicationText, openCommunicationChat } from '../../src/lib/communicationFlow';
import { handleCodeForgeText, openCodeForgeChat } from '../../src/lib/codeforgeFlow';
import {
  APTITUDE_SETS, CODING_PRESETS, COMMUNICATION_PRESETS, PRACTICE_MENU, PRACTICE_START, companyOfCourse, parsePracticeArg,
  practiceContextFor, practiceLabel, type PracticeContext,
} from '../../src/lib/companyPractice';
import { setLearnerContext } from '../../src/lib/learnerContext';

const user = { id: 'u1', name: 'Prem Kumar', email: 'prem@example.com', mobile: '', initial: 'P' };
const tcs = { company: 'tcs', companyName: 'TCS', lesson: 'Numerical Ability in TCS NQT' };
const ctx = (kind: PracticeContext['kind'], extra: Partial<PracticeContext> = {}): PracticeContext =>
  ({ source: 'company-prep', kind, ...tcs, ...extra });
const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf-8').replace(/\r\n/g, '\n');

beforeEach(() => jest.clearAllMocks());
afterEach(() => setLearnerContext(null));

describe('names match the agents', () => {
  test('every aptitude topic exists in the Aptitude agent', () => {
    const config = read('agents/aptitude_agent/backend/app/topic_config.py');
    const block = config.slice(config.indexOf('_TOPIC_NAMES_BY_LEVEL = {'), config.indexOf('\n}\n', config.indexOf('_TOPIC_NAMES_BY_LEVEL = {')));
    const byCategory: Record<string, Set<string>> = {};
    for (const part of block.split(/\n    "(?=[A-Z])/).slice(1)) {
      const name = part.slice(0, part.indexOf('"'));
      byCategory[name] = new Set([...part.slice(part.indexOf('{')).matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((n) => !['Beginner', 'Intermediate', 'Advanced'].includes(n)));
    }
    for (const [company, sets] of Object.entries(APTITUDE_SETS)) {
      for (const set of sets) {
        expect(byCategory[set.category]).toBeDefined();
        for (const topic of set.topics) expect([company, set.id, topic, byCategory[set.category].has(topic)]).toEqual([company, set.id, topic, true]);
      }
    }
  });

  test('every coding topic exists in CodeForge for its technology', () => {
    const catalog = read('agents/codeforge_agent/services/lms-api/lms_api/catalog.py');
    for (const preset of Object.values(CODING_PRESETS)) {
      const list = new RegExp(`"${preset.technology}": \\[([\\s\\S]*?)\\]`).exec(catalog.slice(catalog.indexOf('TOPICS = {')))?.[1] ?? '';
      const names = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
      for (const topic of preset.topics) expect([preset.id, topic, names.has(topic)]).toEqual([preset.id, topic, true]);
    }
  });

  test('every Company Prep box names a section or focus that exists', () => {
    const root = path.resolve(process.cwd(), 'agents/orchestrator/app/learn/content');
    let boxes = 0;
    for (const dir of fs.readdirSync(root).filter((d) => d.startsWith('company-'))) {
      const company = dir.slice('company-'.length);
      const files = fs.readdirSync(path.join(root, dir), { recursive: true }).map(String).filter((f) => f.endsWith('.md'));
      for (const file of files) {
        for (const [, arg] of fs.readFileSync(path.join(root, dir, file), 'utf-8').matchAll(/^:::practice (.*)$/gm)) {
          const { agentId, settings } = parsePracticeArg(arg);
          if (settings.sets) for (const id of settings.sets.split(',')) expect([file, id, APTITUDE_SETS[company].some((s) => s.id === id)]).toEqual([file, id, true]);
          if (settings.focus) {
            const presets = agentId === 'leetcode' ? CODING_PRESETS : COMMUNICATION_PRESETS;
            expect([file, settings.focus, settings.focus in presets]).toEqual([file, settings.focus, true]);
          }
          boxes += 1;
        }
      }
    }
    expect(boxes).toBeGreaterThan(200);
    for (const company of fs.readdirSync(root).filter((d) => d.startsWith('company-'))) expect(companyOfCourse(company)).toBeDefined();
  });
});

describe('a lesson box', () => {
  test('reads the agent and its settings', () => {
    expect(parsePracticeArg('aptitude sets=numerical,verbal')).toEqual({ agentId: 'aptitude', settings: { sets: 'numerical,verbal' } });
    expect(parsePracticeArg('leetcode')).toEqual({ agentId: 'leetcode', settings: {} });
  });

  test('sends a context only in a Company Prep course, and only for the three agents', () => {
    expect(practiceContextFor('aptitude', { sets: 'numerical' }, undefined)).toBeUndefined();
    expect(practiceContextFor('mock-interview', {}, tcs)).toBeUndefined();
    expect(practiceContextFor('aptitude', { sets: 'numerical' }, tcs)).toEqual(ctx('aptitude', { sets: ['numerical'] }));
    expect(practiceContextFor('codeforge', { focus: 'strings' }, tcs)).toEqual(ctx('coding', { focus: 'strings' }));
    expect(companyOfCourse('python-basics')).toBeUndefined();
    expect(companyOfCourse('company-tech-mahindra')).toEqual({ company: 'tech-mahindra', companyName: 'Tech Mahindra' });
  });

  test('says what the agent opens on', () => {
    expect(practiceLabel(ctx('aptitude', { sets: ['numerical'] }))).toBe('Numerical Ability, TCS topics');
    expect(practiceLabel(ctx('aptitude'))).toBe('TCS aptitude sections');
    expect(practiceLabel(ctx('communication', { focus: 'hr' }))).toBe('HR interview answers for TCS');
  });
});

describe('Aptitude', () => {
  const question = { test_id: 't1', sequence: 1, total_questions: 10, category: 'Quantitative Aptitude', topic: 'Percentages',
    difficulty: 'Easy', question: 'Q?', options: { A: 'a', B: 'b' }, allowed_time_seconds: 60, hints_remaining: 2 };
  beforeEach(() => {
    jest.mocked(aptitudeApi.ensureAptitudeSession).mockResolvedValue({ sessionToken: 's' } as never);
    jest.mocked(aptitudeApi.createAptitudeTest).mockResolvedValue({ test_id: 't1' } as never);
    jest.mocked(aptitudeApi.getAptitudeQuestion).mockResolvedValue(question as never);
  });

  test('opening it the usual way is unchanged', async () => {
    const opened = await openAptitudeChat(user);
    expect(opened.state).toEqual({ step: 'awaiting_mode', sessionToken: 's' });
    expect(opened.messages).toEqual([initialAptitudeMessage(user)]);
  });

  test('a usual Category Practice test sends no topics', async () => {
    await handleAptitudeText({ step: 'awaiting_category', mode: 'category_practice', sessionToken: 's' }, 'Quantitative Aptitude', user);
    expect(jest.mocked(aptitudeApi.createAptitudeTest).mock.calls[0][1]).not.toHaveProperty('topics');
  });

  test('a Company Prep box offers its section, then starts it on the lesson topics', async () => {
    const opened = await openAptitudeChat(user, ctx('aptitude', { sets: ['numerical'] }));
    expect(opened.state.practice?.company).toBe('tcs');
    expect(opened.messages[0].text).toContain('**TCS prep · Numerical Ability in TCS NQT**');
    expect(opened.messages[0].options?.map((o) => o.value)).toEqual([`${PRACTICE_START}:numerical`, PRACTICE_MENU]);

    const started = await handleAptitudeText(opened.state, `${PRACTICE_START}:numerical`, user);
    expect(aptitudeApi.createAptitudeTest).toHaveBeenCalledWith('s', expect.objectContaining({
      mode: 'category_practice', category: 'Quantitative Aptitude', topics: APTITUDE_SETS.tcs[0].topics,
    }));
    expect(started.state.step).toBe('awaiting_question');
    expect(started.state.practice).toBeUndefined();
  });

  test('a general box offers every section of the company', async () => {
    const opened = await openAptitudeChat(user, ctx('aptitude'));
    expect(opened.messages[0].options).toHaveLength(APTITUDE_SETS.tcs.length + 1);
  });

  test('"Choose something else" gives the usual menu and an ordinary chat', async () => {
    const opened = await openAptitudeChat(user, ctx('aptitude'));
    const menu = await handleAptitudeText(opened.state, PRACTICE_MENU, user);
    expect(menu.messages).toEqual([initialAptitudeMessage(user)]);
    expect(menu.state).toEqual({ step: 'awaiting_mode', sessionToken: 's' });
  });
});

describe('Communication', () => {
  beforeEach(() => {
    jest.mocked(communicationApi.bridgeIdentity).mockResolvedValue({ authToken: 'a', user: { name: 'Prem Kumar' } } as never);
    jest.mocked(communicationApi.startSpeaking).mockResolvedValue({ session_id: 5, question: 'Tell me more.' } as never);
    jest.mocked(communicationApi.getGdTopics).mockResolvedValue({ topics: [{ title: 'AI and jobs', description: 'd' }] } as never);
  });

  test('opening it the usual way is unchanged', async () => {
    const opened = await openCommunicationChat(user);
    expect(opened.state.practice).toBeUndefined();
    expect(opened.messages[0].options).toEqual(MENU_OPTIONS);
  });

  test('an HR box starts speaking practice on the HR question for the company', async () => {
    const opened = await openCommunicationChat(user, ctx('communication', { focus: 'hr' }));
    expect(opened.messages[0].options?.map((o) => o.value)).toEqual([PRACTICE_START, PRACTICE_MENU]);
    const started = await handleCommunicationText(opened.state, PRACTICE_START);
    expect(communicationApi.startSpeaking).toHaveBeenCalledWith('a', expect.objectContaining({
      mode: 'topic', topicTitle: 'Tell me about yourself and why you want to join TCS',
    }));
    expect(started.state.step).toBe('speaking_turn');
    expect(started.state.practice).toBeUndefined();
  });

  test('a group discussion box goes straight to the topic list at the learner difficulty', async () => {
    const opened = await openCommunicationChat(user, ctx('communication', { focus: 'gd' }));
    const started = await handleCommunicationText(opened.state, PRACTICE_START);
    expect(communicationApi.getGdTopics).toHaveBeenCalledWith('a', opened.state.difficulty);
    expect(started.state.step).toBe('awaiting_gd_topic');
  });

  test('a writing box asks how to practise the topic', async () => {
    const opened = await openCommunicationChat(user, ctx('communication', { focus: 'essay' }));
    const started = await handleCommunicationText(opened.state, PRACTICE_START);
    expect(started.state).toMatchObject({ step: 'awaiting_writing_mode', writingTopic: COMMUNICATION_PRESETS.essay.topic });
  });

  test('"Choose something else" gives the usual menu', async () => {
    const opened = await openCommunicationChat(user, ctx('communication', { focus: 'hr' }));
    const menu = await handleCommunicationText(opened.state, PRACTICE_MENU);
    expect(menu.state.step).toBe('main_menu');
    expect(menu.messages[0].options).toEqual(MENU_OPTIONS);
  });
});

describe('CodeForge', () => {
  const course = (slug: string) => ({ id: slug.length, name: slug, slug, description: '', icon: '', technology_count: 1 });
  const tech = (slug: string, name: string) => ({ id: slug.length, name, slug, description: '', icon: '', topic_count: 1 });
  const problem = (slug: string, topic: string, progress = 'Not started') => ({ id: slug.length, name: slug, slug, description: '',
    difficulty: 'Easy' as const, language: 'python', question_type: 'code' as const, max_score: 100, progress, best_score: 0, attempts: 0,
    sequence: 1, topic_name: topic, topic_slug: topic.toLowerCase() });
  beforeEach(() => {
    jest.mocked(codeforgeApi.ensureSession).mockResolvedValue({ sessionToken: 't', student: { display_name: 'Prem Kumar' } } as never);
    jest.mocked(codeforgeApi.listCourses).mockResolvedValue({ courses: [course('data-analytics')] } as never);
    jest.mocked(codeforgeApi.listTechnologies).mockResolvedValue({ technologies: [tech('python', 'Python'), tech('mysql', 'MySQL')] } as never);
    jest.mocked(codeforgeApi.listLevelProblems).mockResolvedValue({ problems: [
      problem('sum-one-to-n', 'Loops'), problem('reverse-a-string', 'Strings'), problem('palindrome', 'Strings', 'Solved'),
    ] } as never);
  });

  test('opening it the usual way is unchanged', async () => {
    const opened = await openCodeForgeChat(user);
    expect(opened.state.practice).toBeUndefined();
    expect(opened.state.step).toBe('awaiting_course');
    expect(opened.messages[0].options?.[0].value).toBe('__problemset__');
  });

  test('a strings box shows the level\'s string problems first, unsolved ones as buttons', async () => {
    const opened = await openCodeForgeChat(user, ctx('coding', { focus: 'strings' }));
    expect(opened.messages[0].options?.map((o) => o.value)).toEqual([PRACTICE_START, PRACTICE_MENU]);
    const started = await handleCodeForgeText(opened.state, PRACTICE_START);
    expect(started.state).toMatchObject({ step: 'awaiting_problem', courseSlug: 'data-analytics', technologySlug: 'python' });
    expect(started.state.problems.map((p) => p.slug)).toEqual(['reverse-a-string', 'palindrome', 'sum-one-to-n']);
    expect(started.messages[0].text).toContain('2 Easy problems on Strings, 1 solved');
    expect(started.messages[0].options?.map((o) => o.value)).toEqual(['reverse-a-string', '__problemset__']);
    expect(started.openProblemSet).toBeUndefined();
  });

  test('without problems on the topic it shows the usual level view', async () => {
    const opened = await openCodeForgeChat(user, ctx('coding', { focus: 'oop' }));
    const started = await handleCodeForgeText(opened.state, PRACTICE_START);
    expect(started.openProblemSet).toEqual({ courseSlug: 'data-analytics', technologySlug: 'python' });
  });

  test('"Choose something else" gives the usual course list', async () => {
    const opened = await openCodeForgeChat(user, ctx('coding'));
    const menu = await handleCodeForgeText(opened.state, PRACTICE_MENU);
    expect(menu.state.step).toBe('awaiting_course');
    expect(menu.state.practice).toBeUndefined();
  });
});
