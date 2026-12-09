jest.mock('../../src/lib/orchestratorApi', () => ({ transcribeGeneralAudio: jest.fn() }));
jest.mock('../../src/lib/voiceEngine', () => ({
  isSpeaking: jest.fn(() => false),
  previewVoice: jest.fn(() => Promise.resolve(false)),
  speakNatural: jest.fn(() => Promise.resolve(false)),
  stopSpeaking: jest.fn(),
}));
import { fireEvent, render, screen } from '@testing-library/react';
import ChatView from '../../src/components/ChatView';
import type { Agent, Chat, User } from '../../src/types';

const agent: Agent = { id: 'job-fetch', name: 'Job Agent', icon: 'J', color: '#000', greeting: 'Hi', kind: 'job-fetch' } as Agent;
const chat: Chat = {
  id: 'chat', agentId: 'job-fetch', title: 'Jobs', updatedAt: 0,
  messages: [{ role: 'agent', text: '1. **Data Analyst** @ **Acme**\n   • 🔗 [Open application page](https://acme.example/jobs/7)\n\nSee the [help page](/help).' }],
} as Chat;
const user: User = { id: 'u', name: 'Learner', email: 'l@example.test', mobile: '', initial: 'L' };

function renderChat(onOpenLink?: (url: string) => void) {
  render(
    <ChatView
      chat={chat} agent={agent} user={user} typing={false}
      onBack={jest.fn()} onSend={jest.fn()} onChooseOption={jest.fn()} onOpenLink={onOpenLink}
      attachEnabled={false} pendingFiles={[]} onAttachFiles={jest.fn()} onAttachDisabled={jest.fn()}
      transcribeAudio={jest.fn()}
    />,
  );
}

test('opening a web link in a message reports its URL and still opens it', () => {
  const onOpenLink = jest.fn();
  renderChat(onOpenLink);
  const link = screen.getByRole('link', { name: 'Open application page' });
  expect(link).toHaveAttribute('target', '_blank');
  fireEvent.click(link);
  expect(onOpenLink).toHaveBeenCalledWith('https://acme.example/jobs/7');
});

test('clicking message text or a non-web link reports nothing', () => {
  const onOpenLink = jest.fn();
  renderChat(onOpenLink);
  fireEvent.click(screen.getByText('Data Analyst'));
  const help = screen.queryByRole('link', { name: 'help page' });
  if (help) fireEvent.click(help);
  expect(onOpenLink).not.toHaveBeenCalled();
});

test('without a handler a link click is just a link', () => {
  renderChat();
  expect(() => fireEvent.click(screen.getByRole('link', { name: 'Open application page' }))).not.toThrow();
});
