jest.mock('../../src/lib/jobFetchApi', () => ({ adminCreateJob: jest.fn() }));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AddJobForm from '../../src/components/admin/AddJobForm';
import * as api from '../../src/lib/jobFetchApi';

const mocked = jest.mocked(api);

test('an admin publishes a job by hand; empty optional fields are left for the server', async () => {
  mocked.adminCreateJob.mockResolvedValue({ message: 'Job published', id: 7 });
  const onAdded = jest.fn();
  render(<AddJobForm categories={[{ id: 'data', label: 'Data & Analytics' }]} onAdded={onAdded} onCancel={jest.fn()} />);
  fireEvent.change(screen.getByPlaceholderText('Junior Data Analyst'), { target: { value: 'Junior Data Analyst' } });
  fireEvent.change(screen.getByPlaceholderText('Acme Analytics'), { target: { value: 'Acme' } });
  fireEvent.change(screen.getByPlaceholderText('https://company.com/careers/123'), { target: { value: 'https://acme.com/jobs/1' } });
  fireEvent.change(screen.getByPlaceholderText('Chennai, Tamil Nadu'), { target: { value: 'Chennai' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish job' }));
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith('Junior Data Analyst'));
  expect(mocked.adminCreateJob).toHaveBeenCalledWith({ title: 'Junior Data Analyst', company: 'Acme', apply_url: 'https://acme.com/jobs/1',
    location: 'Chennai', work_mode: 'onsite', employment_type: 'Full-time' });
});

test('a refused job shows why', async () => {
  mocked.adminCreateJob.mockRejectedValue(new Error('This job already exists'));
  render(<AddJobForm categories={[]} onAdded={jest.fn()} onCancel={jest.fn()} />);
  fireEvent.change(screen.getByPlaceholderText('Junior Data Analyst'), { target: { value: 'Analyst' } });
  fireEvent.change(screen.getByPlaceholderText('Acme Analytics'), { target: { value: 'Acme' } });
  fireEvent.change(screen.getByPlaceholderText('https://company.com/careers/123'), { target: { value: 'https://acme.com/jobs/1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish job' }));
  expect(await screen.findByText('This job already exists')).toBeTruthy();
});
