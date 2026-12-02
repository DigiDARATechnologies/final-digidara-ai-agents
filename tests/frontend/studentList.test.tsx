jest.mock('../../src/lib/orgApi', () => ({
  addRosterEntry: jest.fn(), editRosterEntry: jest.fn(), decideJoinRequest: jest.fn(), downloadRosterTemplate: jest.fn(),
  fetchJoinRequests: jest.fn(), fetchRoster: jest.fn(), removeRosterEntry: jest.fn(), uploadRoster: jest.fn(),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StudentListPanel from '../../src/components/org/StudentListPanel';
import * as orgApi from '../../src/lib/orgApi';

const api = jest.mocked(orgApi);

beforeEach(() => {
  jest.resetAllMocks();
  api.fetchRoster.mockResolvedValue([]);
  api.fetchJoinRequests.mockResolvedValue([]);
});

test('staff add one student by email, and a duplicate is explained', async () => {
  const onToast = jest.fn();
  api.addRosterEntry.mockResolvedValueOnce({ id: 'e1', name: 'Asha', email: 'asha@college.edu', mobile: '', status: 'not_signed_up', added_at: null })
    .mockRejectedValueOnce(new Error('Duplicate: already on the student list (added by Priya).'));
  render(<StudentListPanel orgId="o1" orgName="ABC" onChanged={jest.fn()} onToast={onToast} />);
  fireEvent.change(screen.getByPlaceholderText('Student name'), { target: { value: 'Asha' } });
  fireEvent.change(screen.getByPlaceholderText('student@college.edu'), { target: { value: 'asha@college.edu' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add student' }));
  await waitFor(() => expect(onToast).toHaveBeenCalledWith('Asha is on your student list.'));
  expect(api.addRosterEntry).toHaveBeenCalledWith('o1', { name: 'Asha', email: 'asha@college.edu', mobile: '' });
  fireEvent.change(screen.getByPlaceholderText('student@college.edu'), { target: { value: 'asha@college.edu' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add student' }));
  expect(await screen.findByText(/already on the student list/)).toBeTruthy();
});

test('an upload shows every skipped row and why', async () => {
  const onToast = jest.fn();
  api.uploadRoster.mockResolvedValue({ added: 0, updated: 0, joined: 0, approved: 0, invalid_count: 1,
    invalid: [{ row: 2, email: 'digidaratechnologies.com', reason: 'not a valid email: it needs an @, like name@college.edu' }] });
  const { container } = render(<StudentListPanel orgId="o1" orgName="ABC" onChanged={jest.fn()} onToast={onToast} />);
  const file = new File(['x'], 'students.xlsx');
  fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
  expect(await screen.findByText('digidaratechnologies.com')).toBeTruthy();
  expect(screen.getByText(/it needs an @/)).toBeTruthy();
  expect(onToast).toHaveBeenCalledWith('No student was added: see the skipped rows below.');
});


test('staff edit a student in place and delete one', async () => {
  const onToast = jest.fn();
  const entry = { id: 'e1', name: 'Asha', email: 'asha@college.edu', mobile: '', status: 'not_signed_up' as const, added_at: null };
  api.fetchRoster.mockResolvedValue([entry]);
  api.editRosterEntry.mockResolvedValue({ ...entry, name: 'Asha K' });
  api.removeRosterEntry.mockResolvedValue(undefined);
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<StudentListPanel orgId="o1" orgName="ABC" onChanged={jest.fn()} onToast={onToast} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Asha K' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.editRosterEntry).toHaveBeenCalledWith('o1', 'e1', { name: 'Asha K', email: 'asha@college.edu', mobile: '' }));
  expect(onToast).toHaveBeenCalledWith('Student updated.');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(api.removeRosterEntry).toHaveBeenCalledWith('o1', 'e1'));
});
