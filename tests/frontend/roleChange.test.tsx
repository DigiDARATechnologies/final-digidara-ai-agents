jest.mock('../../src/lib/learnerApi', () => ({
  LEVEL_IDS: ['beginner', 'medium', 'hard', 'professional'],
  LEVEL_LABELS: { beginner: 'Beginner', medium: 'Medium', hard: 'Hard', professional: 'Professional' },
  BAND_TONE: { not_started: 'muted', not_ready: 'low', developing: 'mid', almost_ready: 'good', job_ready: 'great' },
  fetchReadiness: jest.fn(),
  fetchReadinessHistory: jest.fn(),
  saveLearnerProfile: jest.fn(),
  setMyLevel: jest.fn(),
  setProgressSharing: jest.fn(),
  suggestRoleSkills: jest.fn(),
}));
jest.mock('../../src/lib/jobFetchFlow', () => ({ syncJobProfileWithGoal: jest.fn() }));
jest.mock('../../src/components/CareerPlanPanel', () => () => null);
jest.mock('../../src/components/Leaderboard', () => () => null);
jest.mock('../../src/components/hire/HiringVisibility', () => () => null);
jest.mock('../../src/components/MemoryPanel', () => () => null);

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReadinessView from '../../src/components/ReadinessView';
import * as api from '../../src/lib/learnerApi';
import * as jobs from '../../src/lib/jobFetchFlow';
import type { LearnerSummary, Readiness } from '../../src/lib/learnerApi';

const mocked = jest.mocked(api);

function summary(role: string, history: LearnerSummary['role_history'] = []): LearnerSummary {
  return {
    profile: { target_role: role, degree: 'm.sc', skills: ['python'], experience: 'fresher', onboarding_completed: true, onboarding_completed_at: null },
    levels: [], level_choices: [], consent_required: false, membership: null, role_history: history,
  };
}

const readiness = {
  overall: null, band: 'not_started', band_label: 'Not started', coverage: { assessed: 0, total: 7 },
  areas: [], next_steps: [], profile: summary('ai engineer').profile, computed_at: '2026-10-12T10:00:00',
} as unknown as Readiness;

beforeEach(() => {
  jest.clearAllMocks();
  mocked.fetchReadiness.mockResolvedValue(readiness);
  mocked.fetchReadinessHistory.mockResolvedValue([]);
});

async function openEditor(current: LearnerSummary) {
  const onToast = jest.fn();
  render(<ReadinessView summary={current} onSummaryChange={jest.fn()} onBack={jest.fn()} onToast={onToast} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
  return onToast;
}

test('a new target role asks first, then starts every level from zero', async () => {
  mocked.saveLearnerProfile.mockResolvedValue(summary('data scientist'));
  const onToast = await openEditor(summary('ai engineer'));
  fireEvent.change(screen.getByPlaceholderText('e.g. data analyst'), { target: { value: 'Data Scientist' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Every agent\'s level goes back to Beginner');
  expect(dialog).toHaveTextContent('Your progress for ai engineer is kept');
  expect(mocked.saveLearnerProfile).not.toHaveBeenCalled();
  // The new role's skills are asked for, starting from the usual ones for it.
  expect(dialog).toHaveTextContent('Skills for data scientist');
  expect(dialog).toHaveTextContent('statistics');
  fireEvent.click(screen.getByRole('button', { name: 'Remove statistics' }));
  // A current skill removed from the list can be kept again with one tap.
  fireEvent.click(screen.getByRole('button', { name: 'Remove python' }));
  fireEvent.click(screen.getByRole('button', { name: '+ python' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change role' }));
  await waitFor(() => expect(mocked.saveLearnerProfile).toHaveBeenCalled());
  const saved = mocked.saveLearnerProfile.mock.calls[0][0];
  expect(saved.target_role).toBe('data scientist');
  expect(saved.skills).toContain('pandas');
  expect(saved.skills).toContain('python');
  expect(saved.skills).not.toContain('statistics');
  expect(mocked.suggestRoleSkills).not.toHaveBeenCalled();
  expect(jobs.syncJobProfileWithGoal).toHaveBeenCalled();
  await waitFor(() => expect(onToast).toHaveBeenCalledWith(expect.stringContaining('starts from zero')));
});

test('a role worked on before says its levels come back, with its own skills', async () => {
  await openEditor(summary('ai engineer', [{ role: 'data scientist', skills: ['r', 'tableau'], levels: { aptitude_agent: 'medium' } }]));
  fireEvent.change(screen.getByPlaceholderText('e.g. data analyst'), { target: { value: 'data scientist' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('its levels and points come back');
  expect(dialog).toHaveTextContent('Your skills from last time');
  expect(screen.getByRole('button', { name: 'Remove tableau' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  expect(mocked.saveLearnerProfile).not.toHaveBeenCalled();
});

test('the same role in other letters saves without asking', async () => {
  mocked.saveLearnerProfile.mockResolvedValue(summary('ai engineer'));
  await openEditor(summary('AI Engineer'));
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  await waitFor(() => expect(mocked.saveLearnerProfile).toHaveBeenCalled());
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

test('any other role gets suggested skills, and saving needs at least one', async () => {
  mocked.suggestRoleSkills.mockResolvedValue(['Solidity', 'smart contracts']);
  mocked.saveLearnerProfile.mockResolvedValue(summary('blockchain developer'));
  await openEditor(summary('ai engineer'));
  fireEvent.change(screen.getByPlaceholderText('e.g. data analyst'), { target: { value: 'blockchain developer' } });
  expect(screen.getByText(/you'll choose the skills for it/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  expect(await screen.findByRole('button', { name: 'Remove solidity' })).toBeInTheDocument();
  expect(mocked.suggestRoleSkills).toHaveBeenCalledWith('blockchain developer');
  fireEvent.click(screen.getByRole('button', { name: 'Remove solidity' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove smart contracts' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change role' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Add at least one skill for blockchain developer');
  expect(mocked.saveLearnerProfile).not.toHaveBeenCalled();
});

test('a learner with two roles can switch between them from the readiness page', async () => {
  const history = [
    { role: 'ai engineer', skills: ['python'], levels: {} },
    { role: 'data analyst', skills: ['sql', 'excel'], levels: { mock_interview: 'medium' as const } },
  ];
  mocked.saveLearnerProfile.mockResolvedValue(summary('data analyst', history));
  render(<ReadinessView summary={summary('ai engineer', history)} onSummaryChange={jest.fn()} onBack={jest.fn()} onToast={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Switch role (2)' }));
  const picker = screen.getByRole('dialog', { name: 'Switch role' });
  expect(picker).toHaveTextContent('Current role');
  expect(picker).toHaveTextContent('sql, excel · 1 level above Beginner');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('its levels and points come back');
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change role' }));
  await waitFor(() => expect(mocked.saveLearnerProfile).toHaveBeenCalledWith(
    { target_role: 'data analyst', degree: 'm.sc', skills: ['sql', 'excel'], experience: 'fresher' }));
});

test('no switch button with only one role', async () => {
  render(<ReadinessView summary={summary('ai engineer', [{ role: 'ai engineer', levels: {} }])} onSummaryChange={jest.fn()} onBack={jest.fn()} onToast={jest.fn()} />);
  await screen.findByRole('button', { name: 'Edit profile' });
  expect(screen.queryByRole('button', { name: /Switch role/ })).toBeNull();
});

test('a level with progress is not locked, even above the current level', async () => {
  const area = (extra: object) => ({
    status: 'assessed', weight: 10, activity_count: 3, last_activity_at: null, strengths: [], gaps: [], metrics: {},
    suggested_level: null, leveled: true, level: 'beginner', level_progress_basis: 'level', next_level: 'medium', can_level_up: false, unlock_at: 100, ...extra,
  });
  mocked.fetchReadiness.mockResolvedValue({
    ...readiness, overall: 20, band: 'not_ready', coverage: { assessed: 2, total: 7 },
    areas: [
      area({ agent_name: 'codeforge_agent', label: 'Coding', score: 84.2, levels_completed: ['professional'], level_progress: 80,
        level_scores: { beginner: 80, medium: 79, hard: 78, professional: 100 }, open_levels: ['beginner', 'medium', 'hard', 'professional'] }),
      area({ agent_name: 'aptitude_agent', label: 'Aptitude', score: 5, levels_completed: [], level_progress: 20,
        level_scores: { beginner: 20, medium: 0, hard: 0, professional: 0 }, open_levels: ['beginner'] }),
    ],
  } as unknown as Readiness);
  render(<ReadinessView summary={summary('ai engineer')} onSummaryChange={jest.fn()} onBack={jest.fn()} onToast={jest.fn()} />);
  const coding = (await screen.findByRole('heading', { name: 'Coding' })).closest('.rd-area') as HTMLElement;
  expect(coding.querySelectorAll('.rd-level.locked')).toHaveLength(0);
  expect(coding).toHaveTextContent('Medium is unlocked');
  expect(coding.querySelector('.rd-area-score')).toHaveTextContent('84/100 · Beginner');
  const aptitude = screen.getByRole('heading', { name: 'Aptitude' }).closest('.rd-area') as HTMLElement;
  expect(aptitude.querySelectorAll('.rd-level.locked')).toHaveLength(3);
});

test('the Resume card has no levels and shows its own ATS score', async () => {
  const area = (extra: object) => ({
    status: 'assessed', weight: 10, activity_count: 3, last_activity_at: null, strengths: [], gaps: [], metrics: {},
    suggested_level: null, levels_completed: [], ...extra,
  });
  mocked.fetchReadiness.mockResolvedValue({
    ...readiness, overall: 20, band: 'not_ready', coverage: { assessed: 2, total: 7 },
    areas: [
      area({ agent_name: 'resume_builder_agent', label: 'Resume', level: null, leveled: false, score: 86, quality_score: 86, level_progress: null }),
      area({ agent_name: 'capstone_project_agent', label: 'Projects', level: 'beginner', score: 25, levels_completed: ['beginner'],
        level_progress: 50, level_progress_basis: 'level', level_scores: { beginner: 100, medium: 50 } }),
    ],
  } as unknown as Readiness);
  render(<ReadinessView summary={summary('ai engineer')} onSummaryChange={jest.fn()} onBack={jest.fn()} onToast={jest.fn()} />);
  const resume = (await screen.findByRole('heading', { name: 'Resume' })).closest('.rd-area') as HTMLElement;
  expect(resume).toHaveTextContent('No levels');
  expect(resume).toHaveTextContent('86/100');
  expect(resume).not.toHaveTextContent('Beginner');
  const projects = screen.getByRole('heading', { name: 'Projects' }).closest('.rd-area') as HTMLElement;
  expect(projects).toHaveTextContent('1 of 4 levels completed');
  expect(projects).toHaveTextContent('Area score 25/100');
  // The card's headline is the area score that counts toward readiness, with the level beside it.
  expect(projects.querySelector('.rd-area-score')).toHaveTextContent('25/100 · Beginner');
});
