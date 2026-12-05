jest.mock('../../src/lib/certificateAgentApi', () => ({
  getMyCertificates: jest.fn(),
  interpretCertificateRequest: jest.fn(),
  sendCertificateChatMessage: jest.fn(),
  startCertificateChat: jest.fn(),
}));

import { handleCertificateText, type CertificateFlowState } from '../../src/lib/certificateAgentFlow';
import * as api from '../../src/lib/certificateAgentApi';

const certificates = [
  { id: 3, topic: 'Python Full Stack Development', score_percentage: 76.67, issued_at: '2026-09-29 06:11:58' },
  { id: 2, topic: 'Python Full Stack Development', score_percentage: 93.33, issued_at: '2026-09-28 06:39:23' },
];
// The chat after Main Menu → My Certificates: normal chat, no exam in it.
const afterMyCertificates: CertificateFlowState = {
  step: 'awaiting_topic', token: 't', mode: 'chat', sessionId: 's', certificates, selectedCertificateId: 3,
};

beforeEach(() => jest.resetAllMocks());

test('"send the certificate to my email" in the normal chat asks which certificate, not the exam assistant', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'email_certificate' });
  const result = await handleCertificateText(afterMyCertificates, 'i am saying send the certificate to my email');
  expect(api.sendCertificateChatMessage).not.toHaveBeenCalled();
  expect(result.messages[0].text).toBe('Which certificate should I email?');
  expect(result.messages[0].options?.map((option) => option.value)).toEqual(['email_certificate:3', 'email_certificate:2', 'menu']);
  expect(result.messages[0].options?.[1].label).toBe('Python Full Stack Development · 93.33% · 2026-09-28');
});

test('choosing a certificate asks for the email address for that certificate', async () => {
  const result = await handleCertificateText(afterMyCertificates, 'email_certificate:2');
  expect(result.state.step).toBe('awaiting_certificate_email');
  expect(result.state.selectedCertificateId).toBe(2);
});

test('the Email a Certificate button also asks which certificate when there are several', async () => {
  const result = await handleCertificateText(afterMyCertificates, 'email_certificate');
  expect(result.messages[0].options?.map((option) => option.value)).toEqual(['email_certificate:3', 'email_certificate:2', 'menu']);
});

test('with one certificate, a typed email request goes straight to asking for the address', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'email_certificate' });
  jest.mocked(api.getMyCertificates).mockResolvedValue([certificates[1]] as never);
  const result = await handleCertificateText({ step: 'awaiting_topic', token: 't', mode: 'chat', sessionId: 's' }, 'can you send it in email');
  expect(result.state.step).toBe('awaiting_certificate_email');
  expect(result.state.selectedCertificateId).toBe(2);
});

test('a typed email request without any certificate says so', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'email_certificate' });
  jest.mocked(api.getMyCertificates).mockResolvedValue([] as never);
  const result = await handleCertificateText({ step: 'awaiting_topic', token: 't', mode: 'chat', sessionId: 's' }, 'email my certificate');
  expect(result.messages[0].text).toContain("You don't have a certificate yet");
  expect(api.sendCertificateChatMessage).not.toHaveBeenCalled();
});

test('an exam topic is not checked as a certificate request and still reaches the exam assistant', async () => {
  jest.mocked(api.sendCertificateChatMessage).mockResolvedValue({ messages: [{ role: 'assistant', content: 'Start Python?' }], status: {} } as never);
  await handleCertificateText(afterMyCertificates, 'Python full stack');
  expect(api.interpretCertificateRequest).not.toHaveBeenCalled();
  expect(api.sendCertificateChatMessage).toHaveBeenCalledWith('t', 's', 'Python full stack');
});

test('"email marketing" that is not about a certificate still reaches the exam assistant', async () => {
  jest.mocked(api.interpretCertificateRequest).mockResolvedValue({ intent: 'unknown' });
  jest.mocked(api.sendCertificateChatMessage).mockResolvedValue({ messages: [{ role: 'assistant', content: 'Start?' }], status: {} } as never);
  await handleCertificateText(afterMyCertificates, 'test me on email marketing');
  expect(api.sendCertificateChatMessage).toHaveBeenCalledWith('t', 's', 'test me on email marketing');
});

test('if the certificate check fails, the message still reaches the exam assistant', async () => {
  jest.mocked(api.interpretCertificateRequest).mockRejectedValue(new Error('down'));
  jest.mocked(api.sendCertificateChatMessage).mockResolvedValue({ messages: [{ role: 'assistant', content: 'Hi' }], status: {} } as never);
  await handleCertificateText(afterMyCertificates, 'send my certificate by email');
  expect(api.sendCertificateChatMessage).toHaveBeenCalled();
});

test('cancelling an email in a chat without an exam returns to the normal chat', async () => {
  const result = await handleCertificateText(
    { ...afterMyCertificates, step: 'awaiting_certificate_email', selectedCertificateId: 2 }, 'cancel_certificate_management');
  expect(result.state.step).toBe('awaiting_topic');
});

test('after a finished exam, a certificate earned in that chat is used without asking', async () => {
  const result = await handleCertificateText(
    { step: 'completed', token: 't', passed: true, certificateId: 42, hasCompletedExam: true, certificates }, 'email_certificate');
  expect(result.state.step).toBe('awaiting_certificate_email');
  expect(result.state.selectedCertificateId).toBe(42);
});
