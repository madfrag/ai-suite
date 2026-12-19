import 'fake-indexeddb/auto';
import { ReadableStream } from 'node:stream/web';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addChatMessage, getChatMessages } from '@/lib/local-db/chat';
import { localDb } from '@/lib/local-db/db';
import { SERVICE_UNAVAILABLE_MESSAGE } from '@/lib/rate-limit-messages';
import ChatUI from './ChatUI';

const SESSION = '11111111-1111-4111-8111-111111111111';

// The real storage functions, wrapped so one test can make a save hang.
vi.mock('@/lib/local-db/chat', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/local-db/chat')>();
  return { ...real, addChatMessage: vi.fn(real.addChatMessage) };
});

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
  // The input stays disabled until the page knows whether it can save.
  await waitFor(() =>
    expect(screen.getByLabelText('Message', { selector: 'input' })).not.toBeDisabled()
  );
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

afterEach(async () => {
  // Answers are saved in the background; let this test's writes finish so
  // they can't land in the next test. An empty read-write transaction over
  // every table runs only after the ones already queued.
  await localDb.transaction('rw', localDb.tables, async () => {});
  // restoreAllMocks leaves vi.fn wrappers alone; put the real save back.
  vi.mocked(addChatMessage).mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ChatUI with the browser database', () => {
  it('keeps the input disabled until it knows whether it can save', async () => {
    render(<ChatUI dailyLimit={30} />);
    expect(screen.getByLabelText('Message', { selector: 'input' })).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByLabelText('Message', { selector: 'input' })).not.toBeDisabled()
    );
  });

  // Owner request 2026-12-19: the cursor waits in the message box on load,
  // but only with a mouse or trackpad: on touch screens focusing it would
  // open the on-screen keyboard before the visitor asked for it.
  const pointer = (fine: boolean) =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: fine)' ? fine : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

  it('puts the cursor in the message box once it is ready, with a mouse', async () => {
    pointer(true);
    render(<ChatUI dailyLimit={30} />);
    const input = screen.getByLabelText('Message', { selector: 'input' });
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('leaves focus alone on a touch screen', async () => {
    pointer(false);
    render(<ChatUI dailyLimit={30} />);
    const input = screen.getByLabelText('Message', { selector: 'input' });
    await waitFor(() => expect(input).not.toBeDisabled());
    expect(input).not.toHaveFocus();
  });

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

  it('ends streaming without waiting for the answer to be saved', async () => {
    const realAdd = (
      await vi.importActual<typeof import('@/lib/local-db/chat')>('@/lib/local-db/chat')
    ).addChatMessage;
    // The user's message saves normally; the answer's save never finishes.
    vi.mocked(addChatMessage).mockImplementation((sessionId, turn) =>
      turn.role === 'assistant' ? new Promise(() => {}) : realAdd(sessionId, turn)
    );
    fetchMock.mockResolvedValue(streamResponse(answer));
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    // The copy buttons appear only once streaming has ended.
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Copy message' })).toHaveLength(2)
    );
    expect(addChatMessage).toHaveBeenCalledWith(SESSION, {
      role: 'assistant',
      content: 'Hello there',
    });
  });

  it('shows the resting message when the server says the chat is unavailable', async () => {
    fetchMock.mockResolvedValue(
      streamResponse([{ type: 'service.unavailable', error: SERVICE_UNAVAILABLE_MESSAGE }])
    );
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    expect(await screen.findByRole('alert')).toHaveTextContent(SERVICE_UNAVAILABLE_MESSAGE);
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

    fireEvent.click(screen.getByRole('checkbox', { name: 'Private mode' }));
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

  it('Clear chat in private mode also forgets the summary', async () => {
    const many = Array.from({ length: 11 }, (_, i) => `q${i}`);
    render(<ChatUI dailyLimit={30} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Private mode' }));

    // Build a private conversation, the last reply carrying a refreshed summary.
    for (const [i, q] of many.entries()) {
      const events =
        i === many.length - 1
          ? [{ type: 'summary.completed', summary: 'old private summary', covered: 6 }, ...answer]
          : answer;
      fetchMock.mockResolvedValueOnce(streamResponse(events));
      await send(q);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(i + 1));
      await waitFor(() =>
        expect(screen.getAllByRole('button', { name: 'Copy message' })).toHaveLength(2 * (i + 1))
      );
    }

    fireEvent.click(screen.getByRole('button', { name: 'Clear chat' }));
    fetchMock.mockResolvedValueOnce(streamResponse(answer));
    await send('hi');

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(many.length + 1));
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({
      summary: null,
      messages: [{ role: 'user', content: 'hi' }],
    });
  });

  it('a storage failure before sending still sends, unsaved, and frees the input', async () => {
    vi.spyOn(localDb.chatMessages, 'add').mockRejectedValue(new Error('QuotaExceededError'));
    fetchMock.mockResolvedValue(streamResponse(answer));
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    expect(await screen.findByText('Hello there')).toBeInTheDocument();
    expect(screen.getByLabelText('Message', { selector: 'input' })).not.toBeDisabled();
    expect(screen.getByText("History can't be saved in this browser.")).toBeInTheDocument();
  });

  it('a network failure shows an error and frees the input', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<ChatUI dailyLimit={30} />);

    await send('Hi');

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to send message.');
    expect(screen.getByLabelText('Message', { selector: 'input' })).not.toBeDisabled();
  });
});
