jest.mock('../../src/lib/proctorApi', () => ({
  fetchProctorDetail: jest.fn(), fetchSnapshotUrl: jest.fn(), fetchInterviewResult: jest.fn(), downloadInterviewPdf: jest.fn(),
}));
jest.mock('../../src/lib/knowledgeApi', () => ({ downloadKnowledgeReport: jest.fn(), fetchAdminKnowledgeReport: jest.fn() }));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProctorReport, ProctorTable } from '../../src/components/org/ProctorReview';
import * as proctorApi from '../../src/lib/proctorApi';

const api = jest.mocked(proctorApi);
const row = { session_id: 's1', user_id: 'u1', name: 'Haritha K', email: 'h@example.test', agent_name: 'mock_interview_agent', ref: '77',
  status: 'completed', integrity: 100, warnings: 0, result: { score: 9, max: 10 }, started_at: '2026-12-02T06:52:00', ended_at: null, assessment_id: 'a1' };

test('every row has a visible "View results" button, and the row itself opens too', () => {
  const onOpen = jest.fn();
  render(<ProctorTable rows={[row] as never} showPerson onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: 'View results' }));
  fireEvent.click(screen.getByText('Haritha K'));
  expect(onOpen).toHaveBeenCalledTimes(2);
});

test('a mock interview shows every answer with its verdict and ideal answer, and downloads as PDF', async () => {
  api.fetchProctorDetail.mockResolvedValue({ ...row, settings: { max_warnings: 3, webcam: false }, events: [], snapshots: [], retention_days: 30 } as never);
  api.fetchInterviewResult.mockResolvedValue({ learner: 'Haritha K', email: 'h@example.test', status: 'completed', round_type: 'hr', role: 'Data Analyst',
    overall_score: 9, feedback: 'Strong answers.', strengths: ['SQL'], weaknesses: ['Python'], total_marks: 9, max_marks: 10,
    questions: [{ number: 1, question: 'What is a JOIN?', answer: 'Combines tables.', verdict: 'correct', reason: 'Right idea.',
      ideal_answer: 'A JOIN combines rows from tables.', timed_out: false, followup: false, time_taken: 30 }] });
  api.downloadInterviewPdf.mockResolvedValue(undefined);
  render(<ProctorReport orgId="o1" sessionId="s1" onClose={jest.fn()} />);
  expect(await screen.findByText('What is a JOIN?')).toBeTruthy();
  expect(screen.getByText('A JOIN combines rows from tables.')).toBeTruthy();
  expect(screen.getByText('Correct')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await waitFor(() => expect(api.downloadInterviewPdf).toHaveBeenCalledWith('o1', 's1', 'Haritha K'));
});
