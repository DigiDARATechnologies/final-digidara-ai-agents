import { fireEvent, render, screen } from '@testing-library/react';
import LegalPage from '../../src/components/LegalPage';
import LandingPage from '../../src/components/LandingPage';
import { legalPageFromPath } from '../../src/lib/legalPaths';

test('only /privacy, /terms and /data-deletion (with or without a slash) are legal pages', () => {
  expect(legalPageFromPath('/privacy')).toBe('privacy');
  expect(legalPageFromPath('/terms/')).toBe('terms');
  expect(legalPageFromPath('/data-deletion')).toBe('data-deletion');
  expect(legalPageFromPath('/')).toBeNull();
  expect(legalPageFromPath('/login')).toBeNull();
  expect(legalPageFromPath('/privacy/extra')).toBeNull();
});

test('/privacy shows the same Privacy Policy as the popup, including microphone and camera use', () => {
  render(<LegalPage page="privacy" />);
  expect(screen.getByRole('heading', { name: 'SkillDARA Privacy Policy' })).toBeInTheDocument();
  expect(screen.getByText(/Voice recordings:/)).toBeInTheDocument();
  expect(screen.getByText(/Camera images \(proctored tests\):/)).toBeInTheDocument();
  expect(document.title).toBe('Privacy Policy | SkillDARA');
});

test('/terms lists every agent, including Job, Mock Interview and AI Certification', () => {
  render(<LegalPage page="terms" />);
  expect(screen.getByRole('heading', { name: 'SkillDARA Terms of Service' })).toBeInTheDocument();
  const acceptance = screen.getByText(/By creating an account or using any SkillDARA agent/);
  for (const name of ['Job Agent', 'Mock Interview Agent', 'AI Certification Agent']) {
    expect(acceptance.textContent?.replace(/\s+/g, ' ')).toContain(name);
  }
});

test('/data-deletion explains the Settings steps and the email route', () => {
  render(<LegalPage page="data-deletion" />);
  expect(screen.getByRole('heading', { name: 'Delete your SkillDARA account and data' })).toBeInTheDocument();
  expect(screen.getAllByText('Settings → Privacy & data').length).toBeGreaterThan(0);
  expect(screen.getByRole('link', { name: 'support@digidaratechnologies.com' })).toHaveAttribute('href', 'mailto:support@digidaratechnologies.com');
});

test('the home page footer links to the pages but still opens the popup when clicked', () => {
  render(<LandingPage onLogin={jest.fn()} />);
  const terms = screen.getByRole('link', { name: 'Terms of Service' });
  expect(terms).toHaveAttribute('href', '/terms');
  expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  fireEvent.click(terms);
  expect(screen.getByRole('tablist')).toBeInTheDocument();
});
