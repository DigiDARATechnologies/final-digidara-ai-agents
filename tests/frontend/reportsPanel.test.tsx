jest.mock('../../src/lib/orgApi', () => ({
  fetchCollegeReport: jest.fn(), fetchUniversityColleges: jest.fn(), downloadCollegeReport: jest.fn(), downloadCollegeExport: jest.fn(),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportsPanel, { UniversityPanel } from '../../src/components/org/ReportsPanel';
import * as orgApi from '../../src/lib/orgApi';

const api = jest.mocked(orgApi);
const totals = { learners: 120, sharing: 110, signed_in: 115, active_7d: 80, inactive_14d: 12, average_readiness: 61.5 };
const report = {
  organization: { id: 'o1', name: 'ABC College', kind: 'college' }, generated_at: '2026-12-01T00:00:00',
  totals, bands: { ready: 30 }, band_labels: { ready: 'Ready' },
  by_department: [{ name: 'CSE', learners: 70, average_readiness: 66, bands: {} }], by_year: [],
  weakest_areas: [{ agent: 'communication_agent', label: 'Communication Coach', learners: 90, average: 42.5 }],
  top_gaps: [{ gap: 'Dynamic programming', learners: 37 }],
  usage_month: { since: '2026-12-01', calls: 950, coins: 410, by_agent: [] },
  licence: { state: 'active' as const, seats: 150, students: 120, valid_until: '2027-12-01T00:00:00' },
};

beforeEach(() => jest.resetAllMocks());

test('the report shows readiness, needs and use, and downloads as a PDF', async () => {
  api.fetchCollegeReport.mockResolvedValue(report);
  api.downloadCollegeReport.mockResolvedValue('ABC-College-skilldara-report.pdf');
  const onToast = jest.fn();
  render(<ReportsPanel orgId="o1" canExport={false} onToast={onToast} />);
  expect(await screen.findByText('61.5')).toBeInTheDocument();
  expect(screen.getByText('CSE')).toBeInTheDocument();
  expect(screen.getByText('Communication Coach')).toBeInTheDocument();
  expect(screen.getByText('Dynamic programming')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Download all data' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await waitFor(() => expect(onToast).toHaveBeenCalledWith('ABC-College-skilldara-report.pdf downloaded.'));
});

test('owners and admins can download all the college data', async () => {
  api.fetchCollegeReport.mockResolvedValue(report);
  api.downloadCollegeExport.mockResolvedValue('export.zip');
  render(<ReportsPanel orgId="o1" canExport onToast={jest.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Download all data' }));
  await waitFor(() => expect(api.downloadCollegeExport).toHaveBeenCalledWith('o1'));
});

test("a university sees its colleges' totals", async () => {
  api.fetchUniversityColleges.mockResolvedValue({
    organization: { id: 'u1', name: 'State University' }, band_labels: {},
    colleges: [{ id: 'o1', name: 'ABC College', status: 'active', totals, bands: {}, weakest_areas: [], usage_month: { calls: 950, coins: 410 }, licence: report.licence }],
  });
  render(<UniversityPanel orgId="u1" />);
  expect(await screen.findByText('ABC College')).toBeInTheDocument();
  expect(screen.getByText('120 / 150 seats')).toBeInTheDocument();
  expect(screen.getByText(/Totals only/)).toBeInTheDocument();
});
