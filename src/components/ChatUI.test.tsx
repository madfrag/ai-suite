import 'fake-indexeddb/auto';
import { ReadableStream } from 'node:stream/web';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addChatMessage, getChatMessages } from '@/lib/local-db/chat';
import { localDb } from '@/lib/local-db/db';
import { SERVICE_UNAVAILABLE_MESSAGE } from '@/lib/rate-limit-messages';
import ChatUI from './ChatUI';

const SESSION = '11111111-1111-4111-8111-111111111111';

vi.mock('next/navigation', () => ({
  useParams: () => ({ chatSessionId: [SESSION] }),
  useRouter: () => ({ push: vi.fn() }),
}));

const encoder = new TextEncoder();
const line = (event: unknown) => encoder.encode(JSON.stringify(event) + '\n');

function streamResponse(events: unknown[], { breakAfter }: { breakAfter?: number } = {}) {
  const body = new ReadableStream({
    start(controller) {
      events.forEach((event, i) => {
        if (breakAfter !== undefined && i >= breakAfter) return;
        controller.enqueue(line(event));
      });
      if (breakAfter !== undefined) controller.error(new Error('network dropped'));
      else controller.close();
    },
  });
  return new Response(body as unknown as BodyInit, { status: 200 });
}

const answer = [
  { type: 'response.output_text.delta', delta: 'Hello ' },
  { type: 'response.output_text.delta', delta: 'there' },
  { type: 'response.completed' },
];

async function send(text: string) {
  fireEvent.change(screen.getByLabelText('Message', { selector: 'input' }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

const fetchMock = vi.fn();

beforeEach(async () => {
  await Promise.all(localDb.tables.map((table) => table.clear()));
  Element.prototype.scrollIntoView = vi.fn();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ChatUI with the browser database', () => {
  it('saves the user message before sending', async () => {
    let storedWhenSent: unknown[] = [];
    fetchMock.mockImplementation(async () => {
      storedWhenSent = await getChatMessages(SESSION);
      return streamResponse(answer);
    });
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(storedWhenSent).toEqual([{ role: 'user', content: 'Hi' }]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ summary: null, messages: [{ role: 'user', content: 'Hi' }] });
  });

  it('saves the assistant answer when the stream completes', async () => {
    fetchMock.mockResolvedValue(streamResponse(answer));
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    await waitFor(async () =>
      expect(await getChatMessages(SESSION)).toEqual([
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello there' },
      ])
    );
  });

  it('saves no partial answer when the stream breaks', async () => {
    fetchMock.mockResolvedValue(streamResponse(answer, { breakAfter: 1 }));
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    expect(await screen.findByRole('alert')).toHaveTextContent(/interrupted/i);
    expect(await getChatMessages(SESSION)).toEqual([{ role: 'user', content: 'Hi' }]);
  });

  it('stores a refreshed summary at the absolute index', async () => {
    for (let i = 0; i < 29; i++) {
      await addChatMessage(SESSION, { role: i % 2 ? 'assistant' : 'user', content: `m${i}` });
    }
    fetchMock.mockResolvedValue(
      streamResponse([{ type: 'summary.completed', summary: 'rolled', covered: 15 }, ...answer])
    );
    render(<ChatUI dailyLimit={30} />);
    await screen.findByText('m28');

    await send('m29');

    // 30 messages, 20 sent: the first sent message is index 10.
    await waitFor(async () => {
      const session = await localDb.chatSessions.get(SESSION);
      expect(session?.summary).toBe('rolled');
      expect(session?.summarizedCount).toBe(10 + 15);
    });
  });

  it('private mode writes nothing', async () => {
    fetchMock.mockResolvedValue(streamResponse(answer));
    render(<ChatUI dailyLimit={30} />);

    fireEvent.click(screen.getByRole('switch', { name: 'Private mode' }));
    await send('Hi');

    expect(await screen.findByText('Hello there')).toBeInTheDocument();
    expect(await localDb.chatMessages.count()).toBe(0);
    expect(await localDb.chatSessions.count()).toBe(0);
  });

  it('falls back to unsaved chat when IndexedDB cannot open', async () => {
    vi.spyOn(localDb, 'open').mockRejectedValue(new Error('blocked'));
    fetchMock.mockResolvedValue(streamResponse(answer));
    render(<ChatUI dailyLimit={30} />);

    expect(await screen.findByText("History can't be saved in this browser.")).toBeInTheDocument();
    await send('Hi');
    expect(await screen.findByText('Hello there')).toBeInTheDocument();
  });

  it('shows the resting message on 503', async () => {
    await addChatMessage(SESSION, { role: 'user', content: 'earlier question' });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: SERVICE_UNAVAILABLE_MESSAGE, reason: 'unavailable' }), {
        status: 503,
      })
    );
    render(<ChatUI dailyLimit={30} />);
    await screen.findByText('earlier question');

    await send('Hi');

    expect(await screen.findByRole('alert')).toHaveTextContent(SERVICE_UNAVAILABLE_MESSAGE);
    expect(screen.getByText('earlier question')).toBeInTheDocument();
  });
});
