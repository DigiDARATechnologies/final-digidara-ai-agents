jest.mock('../../src/lib/orgApi', () => ({ fetchCollegeSettings: jest.fn(), saveCollegeSettings: jest.fn() }));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccessibilitySettings from '../../src/components/org/AccessibilitySettings';
import { accessibilityStyle, applyAccessibility, contrastRatio } from '../../src/lib/accessibility';
import * as orgApi from '../../src/lib/orgApi';

const api = jest.mocked(orgApi);
const base = { slug: 'anna-univ', brand_color: null, welcome_text: null, email_domains: [], enabled_agents: null, all_agents: [], has_logo: false };

beforeEach(() => jest.resetAllMocks());

test('settings become classes and variables, and come off again', () => {
  const { classes, vars } = accessibilityStyle({ scale: '1.5', line_height: 'double', colors: 'custom',
    custom_colors: { text: '#ffffff', background: '#000000', accent: '#ffd60a' }, highlight_links: true, cursor: 'huge' });
  expect(classes).toEqual(expect.arrayContaining(['a11y-zoom', 'a11y-lh', 'a11y-colors', 'a11y-links', 'a11y-cursor']));
  expect(vars['--a11y-zoom']).toBe('1.5');
  expect(vars['--a11y-line-height']).toBe('2.2');
  expect(vars['--a11y-bg']).toBe('#000000');
  // Dark contrast is a colour scheme; defaults add nothing.
  expect(accessibilityStyle({ contrast: 'dark' }).vars['--a11y-text']).toBe('#ffffff');
  expect(accessibilityStyle({}).classes).toEqual([]);
  const box = document.createElement('div');
  const undo = applyAccessibility(box, { contrast: 'grayscale', hide_images: true });
  expect(box.classList.contains('a11y-filter') && box.classList.contains('a11y-no-images')).toBe(true);
  undo();
  expect(box.className).toBe('');
  expect(contrastRatio('#000000', '#ffffff')).toBe(21);
});

test('the admin picks a profile and a custom colour combination, previews and saves', async () => {
  const onToast = jest.fn();
  api.fetchCollegeSettings.mockResolvedValue({ ...base, accessibility: null } as never);
  api.saveCollegeSettings.mockImplementation(async (_id, body) => ({ ...base, accessibility: body.accessibility }) as never);
  render(<AccessibilitySettings orgId="o1" onToast={onToast} />);
  await screen.findByText('Accessibility for your students');
  fireEvent.click(screen.getByRole('radio', { name: '2x' }));
  expect(screen.getByTestId('a11y-preview').style.getPropertyValue('--a11y-zoom')).toBe('2');
  fireEvent.click(screen.getByRole('tab', { name: 'Contrast' }));
  fireEvent.click(screen.getByRole('button', { name: /Your own combination/ }));
  fireEvent.change(screen.getByLabelText('background colour'), { target: { value: '#000000' } });
  expect(screen.getByText(/Text contrast/).textContent).toContain('21:1');
  fireEvent.click(screen.getByRole('tab', { name: 'Profiles' }));
  fireEvent.click(screen.getByRole('button', { name: /ADHD focus companion/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.saveCollegeSettings).toHaveBeenCalledWith('o1', { accessibility: { reading_ruler: true, highlight_titles: true } }));
  expect(onToast).toHaveBeenLastCalledWith(expect.stringContaining('saved'));
});
