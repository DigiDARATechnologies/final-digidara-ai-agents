jest.mock('../../src/lib/collegeEnv', () => ({ COLLEGE_BASE_DOMAIN: 'skilldara.com', MAIN_ORIGIN: 'https://www.skilldara.com' }));
jest.mock('../../src/lib/authApi', () => ({ googleAuthUrl: jest.fn() }));
jest.mock('../../src/lib/orgApi', () => ({
  collegeLogoUrl: (slug: string) => `/organizations/public/${slug}/logo`,
  joinCollegeByEmail: jest.fn(), fetchCollegeSettings: jest.fn(), saveCollegeSettings: jest.fn(),
}));

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import CollegeJoinPrompt from '../../src/components/CollegeJoinPrompt';
import CollegeSettings from '../../src/components/org/CollegeSettings';
import LoginOverlay from '../../src/components/LoginOverlay';
import { collegeSlugFromHost, collegeSlugFromPath } from '../../src/lib/college';
import { setCollegeAgents, useVisibleAgents } from '../../src/lib/collegeAgents';
import { LIVE_AGENTS } from '../../src/data/agents';
import * as orgApi from '../../src/lib/orgApi';

const api = jest.mocked(orgApi);
const page = { slug: 'anna-univ', name: 'Anna University', kind: 'college', brand_color: '#1d4ed8',
  welcome_text: 'Welcome, Anna students!', has_logo: true, email_join: true };

beforeEach(() => jest.resetAllMocks());

test('a college address is read from its subdomain or its /c/ path, never from www', () => {
  expect(collegeSlugFromHost('anna-univ.skilldara.com')).toBe('anna-univ');
  expect(collegeSlugFromHost('www.skilldara.com')).toBeNull();
  expect(collegeSlugFromHost('staging.skilldara.com')).toBeNull();
  expect(collegeSlugFromHost('skilldara.com')).toBeNull();
  expect(collegeSlugFromHost('anna-univ.example.com')).toBeNull();
  expect(collegeSlugFromPath('/c/Anna-Univ')).toBe('anna-univ');
  expect(collegeSlugFromPath('/c/a')).toBeNull();
  expect(collegeSlugFromPath('/login')).toBeNull();
});

test("a college's login page shows its name, welcome line, logo and what joining shares", () => {
  render(<LoginOverlay college={page} onAuthenticate={jest.fn()} />);
  expect(screen.getByRole('heading', { name: 'Anna University' })).toBeInTheDocument();
  expect(screen.getByText('Welcome, Anna students!')).toBeInTheDocument();
  expect(screen.getByAltText('Anna University logo')).toHaveAttribute('src', '/organizations/public/anna-univ/logo');
  expect(screen.getByText(/in one click with the college email your staff added/)).toBeInTheDocument();
  expect(screen.getByText(/admins and staff see your readiness, levels, activity and chats/)).toBeInTheDocument();
});

test('a college email joins in one click, after the student sees what the college will see', async () => {
  api.joinCollegeByEmail.mockResolvedValue({});
  const onJoined = jest.fn();
  render(<CollegeJoinPrompt offer={{ organization_id: 'o1', name: 'Anna University', slug: 'anna-univ', state: 'email' }}
    onJoined={onJoined} onUseCode={jest.fn()} onClose={jest.fn()} onToast={jest.fn()} />);
  expect(screen.getByText(/see your readiness, levels, activity and chats/)).toBeInTheDocument();
  expect(api.joinCollegeByEmail).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Join Anna University' }));
  await waitFor(() => expect(onJoined).toHaveBeenCalled());
  expect(api.joinCollegeByEmail).toHaveBeenCalledWith('anna-univ');
});

test('without a college email the student is sent to the join-code screen', () => {
  const onUseCode = jest.fn();
  render(<CollegeJoinPrompt offer={{ organization_id: 'o1', name: 'Anna University', slug: 'anna-univ', state: 'code' }}
    onJoined={jest.fn()} onUseCode={onUseCode} onClose={jest.fn()} onToast={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Enter join code' }));
  expect(onUseCode).toHaveBeenCalled();
});

test('an email on no staff list is told to ask staff, not sent to a code that cannot work', () => {
  const onUseCode = jest.fn();
  render(<CollegeJoinPrompt offer={{ organization_id: 'o1', name: 'Anna University', slug: 'anna-univ', state: 'not_listed',
    email: 'ravi@gmail.com', email_verified: true }} onJoined={jest.fn()} onUseCode={onUseCode} onClose={jest.fn()} onToast={jest.fn()} />);
  expect(screen.getByText('ravi@gmail.com')).toBeTruthy();
  expect(screen.getByText(/Ask your staff to add this email/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Enter join code' })).toBeNull();
});

test("the college's admin sets its address, email domains and agents", async () => {
  const settings = { slug: null, brand_color: null, welcome_text: null, email_domains: [], enabled_agents: null, has_logo: false,
    all_agents: [{ id: 'aptitude_agent', name: 'Aptitude Trainer' }, { id: 'job_agent', name: 'Job Agent' }] };
  api.fetchCollegeSettings.mockResolvedValue(settings);
  api.saveCollegeSettings.mockResolvedValue({ ...settings, slug: 'anna-univ', email_domains: ['anna.edu.in'], enabled_agents: ['aptitude_agent'] });
  render(<CollegeSettings orgId="o1" onToast={jest.fn()} />);
  fireEvent.change(await screen.findByPlaceholderText('abc-college'), { target: { value: 'Anna Univ!' } });
  fireEvent.change(screen.getByPlaceholderText('abccollege.edu.in'), { target: { value: 'anna.edu.in, ' } });
  fireEvent.click(screen.getByLabelText('Job Agent'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.saveCollegeSettings).toHaveBeenCalledWith('o1', expect.objectContaining({
    slug: 'annauniv', email_domains: ['anna.edu.in'], enabled_agents: ['aptitude_agent'] })));
  expect(await screen.findByText(/anna-univ\.skilldara\.com/)).toBeInTheDocument();
});

test("agents the student's college turned off are hidden", () => {
  const { result } = renderHook(() => useVisibleAgents());
  expect(result.current).toHaveLength(LIVE_AGENTS.length);
  const first = LIVE_AGENTS.find((a) => a.backendAgentName)!.backendAgentName!;
  act(() => setCollegeAgents([first]));
  expect(result.current.every((a) => !a.backendAgentName || a.backendAgentName === first)).toBe(true);
  act(() => setCollegeAgents(null));
  expect(result.current).toHaveLength(LIVE_AGENTS.length);
});

test('text on a college colour stays readable, and the app keeps its own look off the college subdomain', async () => {
  const { inkOn } = await import('../../src/lib/collegeFonts');
  expect(inkOn('#1d4ed8')).toBe('#fff');
  expect(inkOn('#fde047')).toBe('#14142b');
  const { useCollegeTheme } = await import('../../src/hooks/useCollegeTheme');
  const { result } = renderHook(() => useCollegeTheme({ ...page, font_family: 'poppins' }));
  expect(result.current).toBeNull();
  expect(document.documentElement.style.getPropertyValue('--accent1')).toBe('');
});

test("a college's login page shows its name in the top bar instead of SkillDARA's links", () => {
  render(<LoginOverlay college={page} onAuthenticate={jest.fn()} />);
  expect(screen.getByText('on SkillDARA')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pricing' })).toBeNull();
});


test('a very light college colour gets a readable shade for text, on white and on the dark sidebar', async () => {
  const { readableOnWhite, readableOnDark } = await import('../../src/lib/collegeFonts');
  const { contrastRatio } = await import('../../src/lib/accessibility');
  expect(contrastRatio(readableOnWhite('#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(readableOnWhite('#fde047'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(readableOnWhite('#1d4ed8')).toBe('#1d4ed8');            // already readable: unchanged
  expect(contrastRatio(readableOnDark('#1e1b4b'), '#111827')).toBeGreaterThanOrEqual(4.5);
  expect(readableOnDark('#ffffff')).toBe('#ffffff');
});

test('an address no college uses shows only "not found", with a way to SkillDARA', async () => {
  const { default: CollegeNotFound } = await import('../../src/components/CollegeNotFound');
  const onRetry = jest.fn();
  render(<CollegeNotFound name="you" onRetry={onRetry} />);
  expect(screen.getByText('you.skilldara.com')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Go to SkillDARA' }).getAttribute('href')).toBe('https://www.skilldara.com');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalled();
});

test('the college page resets its look to the defaults, keeping address and logo', async () => {
  const settings = { slug: 'anna-univ', brand_color: '#ffffff', font_family: 'lora', welcome_text: 'Hi', email_domains: ['anna.edu.in'],
    enabled_agents: ['aptitude_agent'], has_logo: true,
    all_agents: [{ id: 'aptitude_agent', name: 'Aptitude Trainer' }, { id: 'job_agent', name: 'Job Agent' }] };
  api.fetchCollegeSettings.mockResolvedValue(settings);
  api.saveCollegeSettings.mockResolvedValue({ ...settings, brand_color: null, font_family: null, welcome_text: null, enabled_agents: null });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  const onToast = jest.fn();
  render(<CollegeSettings orgId="o1" onToast={onToast} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Reset to default' }));
  await waitFor(() => expect(api.saveCollegeSettings).toHaveBeenCalledWith('o1', {
    brand_color: null, font_family: null, welcome_text: '', enabled_agents: ['aptitude_agent', 'job_agent'] }));
  expect(onToast).toHaveBeenCalledWith('College page reset to the defaults.');
});
