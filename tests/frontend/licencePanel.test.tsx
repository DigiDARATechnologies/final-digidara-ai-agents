jest.mock('../../src/lib/orgApi', () => ({
  fetchLicence: jest.fn(), quoteLicence: jest.fn(), orderLicence: jest.fn(),
  fetchPlatformLicence: jest.fn(), platformRecordLicence: jest.fn(), platformLicencePrices: jest.fn(),
}));
jest.mock('../../src/lib/billingApi', () => ({ downloadInvoice: jest.fn(), loadRazorpay: jest.fn(), verifyBillingPayment: jest.fn() }));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LicencePanel from '../../src/components/org/LicencePanel';
import PlatformLicenceForm from '../../src/components/admin/PlatformLicenceForm';
import * as orgApi from '../../src/lib/orgApi';
import * as billingApi from '../../src/lib/billingApi';

const api = jest.mocked(orgApi);
const billing = jest.mocked(billingApi);
const prices = { seat_price: { '6': 30000, '12': 50000 }, coins_per_seat: 100, gst_percent: 18, min_seats: 10, negotiated: false };
const none = { state: 'none' as const, current: null, valid_until: null, grace_until: null, students: 42, seats: null, prices, history: [] };
const paidRow = {
  id: 'l1', seats: 50, months: 12, coins_per_seat: 100, seat_price: 50000, subtotal: 2500000, gst: 450000, total: 2950000,
  status: 'paid' as const, paid_online: true, payment_id: 'p1', reference: null,
  starts_at: '2026-12-01T00:00:00', ends_at: '2027-12-01T00:00:00', created_at: '2026-12-01T00:00:00',
};
const active = { ...none, state: 'active' as const, current: paidRow, valid_until: paidRow.ends_at, seats: 50, history: [paidRow] };

beforeEach(() => {
  jest.resetAllMocks();
  api.quoteLicence.mockImplementation(async (_org, seats, months) => {
    const seatPrice = months === 6 ? 30000 : 50000;
    return { seats, months, seat_price: seatPrice, subtotal: seats * seatPrice, gst: Math.round(seats * seatPrice * 0.18),
      total: Math.round(seats * seatPrice * 1.18), coins_per_seat: 100, currency: 'INR' };
  });
});

test('a college with no licence sees the price for its students and pays in the checkout', async () => {
  api.fetchLicence.mockResolvedValue(none);
  api.orderLicence.mockResolvedValue({ key_id: 'k', order_id: 'order_1', amount: 2478000, currency: 'INR', name: 'Seat licence' });
  const open = jest.fn();
  (window as unknown as { Razorpay: unknown }).Razorpay = jest.fn(() => ({ open, on: jest.fn() }));
  render(<LicencePanel orgId="o1" canBuy onToast={jest.fn()} />);
  expect(await screen.findByText(/no seat licence yet/)).toBeInTheDocument();
  // Starts at the number of students already in the college.
  expect(await screen.findByText('Total ₹24,780')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/6 months/));
  expect(await screen.findByText('Total ₹14,868')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pay ₹14,868' }));
  await waitFor(() => expect(api.orderLicence).toHaveBeenCalledWith('o1', 42, 6, undefined));
  await waitFor(() => expect(open).toHaveBeenCalled());
});

test('fewer seats than the minimum cannot be bought', async () => {
  api.fetchLicence.mockResolvedValue(none);
  render(<LicencePanel orgId="o1" canBuy onToast={jest.fn()} />);
  const seats = await screen.findByLabelText('Seats (students)');
  fireEvent.change(seats, { target: { value: '5' } });
  expect(await screen.findByText('Choose at least 10 seats.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pay' })).toBeDisabled();
});

test('an active licence shows seats used and its history, with the invoice of an online payment', async () => {
  api.fetchLicence.mockResolvedValue(active);
  billing.downloadInvoice.mockResolvedValue('invoice.pdf');
  render(<LicencePanel orgId="o1" canBuy onToast={jest.fn()} />);
  expect(await screen.findByText('42 of 50')).toBeInTheDocument();
  expect(screen.getByText('Renew or add seats')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));
  await waitFor(() => expect(billing.downloadInvoice).toHaveBeenCalledWith('p1'));
});

test('staff see the licence but cannot buy', async () => {
  api.fetchLicence.mockResolvedValue(active);
  render(<LicencePanel orgId="o1" canBuy={false} onToast={jest.fn()} />);
  expect(await screen.findByText(/owner or an admin can buy/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument();
});

test('the platform admin records a bank transfer and a negotiated price', async () => {
  api.fetchPlatformLicence.mockResolvedValue(none);
  api.platformRecordLicence.mockResolvedValue(paidRow);
  api.platformLicencePrices.mockResolvedValue({ ...none, prices: { ...prices, negotiated: true } });
  const onDone = jest.fn();
  render(<PlatformLicenceForm orgId="o1" orgName="ABC College" onDone={onDone} onToast={jest.fn()} />);
  expect(await screen.findByText(/Licence: none yet/)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('e.g. NEFT UTR 123456'), { target: { value: 'NEFT UTR 99' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record licence' }));
  await waitFor(() => expect(api.platformRecordLicence).toHaveBeenCalledWith('o1', { seats: 50, months: 12, reference: 'NEFT UTR 99' }));
  expect(onDone).toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('12 months, ₹ per seat'), { target: { value: '400' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save prices' }));
  await waitFor(() => expect(api.platformLicencePrices).toHaveBeenCalledWith('o1', { price_6m: null, price_12m: 40000, coins_per_seat: null }));
});
