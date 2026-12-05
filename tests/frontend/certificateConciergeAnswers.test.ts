jest.mock('../../src/lib/certificateAgentApi', () => ({
  getMyCertificates: jest.fn(),
  interpretCertificateRequest: jest.fn(),
  sendCertificateChatMessage: jest.fn(),
  startCertificateChat: jest.fn(),
}));

import { handleCertificateText, type CertificateFlowState } from '../../src/lib/certificateAgentFlow';
import * as api from '../../src/lib/certificateAgentApi';
import type { User } from '../../src/types';

const user = { id: 'u1', name: 'Sanjay M', email: 'sanjay@example.com' } as User;
const certificates = [
  { id: 3, topic: 'Python Full Stack Development', score_percentage: 76.67, issued_at: '2026-09-29 06:11:58' },
  { id: 2, topic: 'Python Full Stack Development', score_percentage: 93.33, issued_at: '2026-09-28 06:39:23' },
];
const base: CertificateFlowState = { step: 'awaiting_topic', token: 't', mode: 'chat', sessionId: 's', certificates };
// The learner picked the 93.33% certificate and was asked for an email address.
const emailStep: CertificateFlowState = { ...base, step: 'awaiting_certificate_email', selectedCertificateId: 2 };

beforeEach(() => jest.resetAllMocks());

test('a question while an email address is asked for is answered, and the address is asked for again', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({
    intent: 'question',
    reply: 'The name printed on this certificate is SANJAY M. Which email address should I send it to?',
  });
  const result = await handleCertificateText(emailStep, 'before sending to my email can you tell me in that certificate what name i am having', user);
  expect(api.interpretCertificateRequest).toHaveBeenCalledWith('t', expect.any(String), 'email_step', 2);
  expect(result.messages[0].text).toContain('SANJAY M');
  expect(result.state.step).toBe('awaiting_certificate_email');
});

test('an email address goes straight on, without asking the assistant', async () => {
  const result = await handleCertificateText(emailStep, 'send it to sanjay@example.com', user);
  expect(api.interpretCertificateRequest).not.toHaveBeenCalled();
  expect(result.state.step).toBe('confirming_certificate_email');
  expect(result.state.pendingCertificateEmail).toBe('sanjay@example.com');
});

test('saying stop in the email step cancels', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'cancel' });
  const result = await handleCertificateText(emailStep, 'no leave it', user);
  expect(result.state.step).toBe('awaiting_topic');
  expect(result.messages[0].text).toContain('No changes were made');
});

test('asking for another certificate offers the choice again', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'change_certificate' });
  const result = await handleCertificateText(emailStep, 'actually send the other one', user);
  expect(result.messages[0].options?.map((option) => option.value)).toEqual(['email_certificate:3', 'email_certificate:2', 'cancel_certificate_management']);
});

test('asking to fix the name first moves to the name step for the same certificate', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'rename_certificate' });
  const result = await handleCertificateText(emailStep, 'first correct the name on it', user);
  expect(result.state.step).toBe('awaiting_certificate_name');
  expect(result.state.selectedCertificateId).toBe(2);
});

test('when the assistant cannot be reached, the step asks for the address as before', async () => {
  jest.mocked(api.interpretCertificateRequest).mockRejectedValue(new Error('down'));
  const result = await handleCertificateText(emailStep, 'hmm what', user);
  expect(result.messages[0].text).toBe('Please enter a valid email address for the certificate delivery.');
  expect(result.state.step).toBe('awaiting_certificate_email');
});

test('in the name step, the verified name needs no check; a question is answered', async () => {
  const nameStep: CertificateFlowState = { ...base, step: 'awaiting_certificate_name', selectedCertificateId: 2 };
  const named = await handleCertificateText(nameStep, 'sanjay m', user);
  expect(api.interpretCertificateRequest).not.toHaveBeenCalled();
  expect(named.state.step).toBe('confirming_certificate_name');

  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'question', reply: 'It currently shows SANJAY M. What name should it show?' });
  const asked = await handleCertificateText(nameStep, 'what name does it show now?', user);
  expect(asked.messages[0].text).toContain('currently shows SANJAY M');
  expect(asked.state.step).toBe('awaiting_certificate_name');
});

test('in the name step, a different name the assistant reads as a name still gets the verified-name rule', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'provide_value' });
  const result = await handleCertificateText({ ...base, step: 'awaiting_certificate_name', selectedCertificateId: 2 }, 'Rahul Kumar', user);
  expect(result.state.step).toBe('awaiting_certificate_name');
  expect(result.messages[0].text).toContain('Sanjay M');
});

test('a question in the code step is answered and keeps the resend button', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'question', reply: 'The code was sent to sanjay@example.com. Please enter it here.' });
  const result = await handleCertificateText(
    { ...emailStep, step: 'awaiting_certificate_email_code', pendingCertificateEmail: 'sanjay@example.com' }, 'where did you send the code?', user);
  expect(result.messages[0].text).toContain('sent to sanjay@example.com');
  expect(result.messages[0].options?.map((option) => option.value)).toContain('resend_certificate_email_verification');
});

test('a question before confirming the email is answered with the send button', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'question', reply: 'It shows SANJAY M. Shall I send it?' });
  const result = await handleCertificateText(
    { ...emailStep, step: 'confirming_certificate_email', pendingCertificateEmail: 'sanjay@example.com' }, 'which name is on it?', user);
  expect(result.messages[0].text).toBe('It shows SANJAY M. Shall I send it?');
  expect(result.messages[0].options?.map((option) => option.value)).toEqual(['confirm_certificate_email', 'cancel_certificate_management']);
});

test('"Use a different email" during the task does not ask which certificate again', async () => {
  const result = await handleCertificateText(
    { ...emailStep, step: 'confirming_certificate_email', pendingCertificateEmail: 'sanjay@example.com' }, 'email_certificate', user);
  expect(result.state.step).toBe('awaiting_certificate_email');
  expect(result.state.selectedCertificateId).toBe(2);
});

test('"what name is on my certificate" in the normal chat is answered from the records', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'question', reply: 'All three of your certificates show SANJAY M.' });
  const result = await handleCertificateText(base, 'what name is on my certificate?', user);
  expect(api.sendCertificateChatMessage).not.toHaveBeenCalled();
  expect(result.messages[0].text).toBe('All three of your certificates show SANJAY M.');
});
