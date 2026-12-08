/** The "Practise this" button: in Company Prep it sends what to practise; elsewhere it opens the agent as before. */
import { fireEvent, render, screen } from '@testing-library/react';
import LessonBody from '../../src/components/learn/LessonBody';

const body = ':::practice aptitude sets=numerical\nPractise these questions in the Aptitude Trainer.\n:::\n';
const tcs = { company: 'tcs', companyName: 'TCS', lesson: 'Numerical Ability in TCS NQT' };

test('a Company Prep box opens the agent on its section and says so', () => {
  const open = jest.fn();
  render(<LessonBody body={body} kind="tutorial" onOpenAgent={open} practiceSource={tcs} />);
  expect(screen.getByText('Starts on Numerical Ability, TCS topics')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open Aptitude Trainer Agent →' }));
  expect(open).toHaveBeenCalledWith('aptitude', { source: 'company-prep', kind: 'aptitude', ...tcs, sets: ['numerical'] });
});

test('outside Company Prep the same box opens the agent the usual way', () => {
  const open = jest.fn();
  render(<LessonBody body={body} kind="tutorial" onOpenAgent={open} />);
  expect(screen.queryByText(/Starts on/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open Aptitude Trainer Agent →' }));
  expect(open).toHaveBeenCalledWith('aptitude', undefined);
});

test('a box for another agent sends no context', () => {
  const open = jest.fn();
  render(<LessonBody body={':::practice mock-interview\nPractise.\n:::\n'} kind="tutorial" onOpenAgent={open} practiceSource={tcs} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open Mock Interview Agent →' }));
  expect(open).toHaveBeenCalledWith('mock-interview', undefined);
});
