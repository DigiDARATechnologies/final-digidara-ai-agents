import { fireEvent, render, screen } from '@testing-library/react';
import OrgNav, { groupTabs } from '../../src/components/org/OrgNav';

const tabs = ['Overview', 'Students', 'Leaderboard', 'Student list', 'Assessments', 'Proctoring', 'Knowledge tests', 'Join codes',
  'Staff', 'Assistant', 'Licence', 'Reports', 'College page', 'Accessibility', 'Access log'];

test('related pages are grouped, and staff without some pages see only theirs', () => {
  expect(groupTabs(tabs).map((g) => g.label)).toEqual(['Overview', 'Students', 'Assessments', 'Assistant', 'Reports', 'Settings']);
  expect(groupTabs(tabs).find((g) => g.label === 'Reports')?.items).toEqual(['Reports', 'Licence', 'Access log']);
  // A page in no group still shows; a group with one page is a plain button.
  expect(groupTabs(['Overview', 'Students', 'Colleges', 'New page']).map((g) => g.label)).toEqual(['Overview', 'Students', 'Settings', 'New page']);
});

test('hovering a group shows its pages, and choosing one opens it', () => {
  const onTab = jest.fn();
  render(<OrgNav tabs={tabs} tab="Overview" onTab={onTab} />);
  expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.mouseEnter(screen.getByRole('button', { name: /^Students/ }).parentElement as HTMLElement);
  expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['Students', 'Student list', 'Join codes', 'Leaderboard']);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Student list' }));
  expect(onTab).toHaveBeenCalledWith('Student list');
  expect(screen.queryByRole('menu')).toBeNull();
  // Click (touch screens) and keyboard work too; Escape closes.
  fireEvent.click(screen.getByRole('button', { name: /^Assessments/ }));
  expect(screen.getByRole('menuitem', { name: 'Knowledge tests' })).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
});
