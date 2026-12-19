// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { create, checkRateLimit } = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  create: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  checkRateLimit,
  getClientIp: () => '127.0.0.1',
}));
vi.mock('openai', () => ({
  default: class {
    responses = { create };
  },
}));

import { POST } from './route';
import { SERVICE_UNAVAILABLE_MESSAGE } from '@/lib/rate-limit-messages';

type Turn = { role: 'user' | 'assistant'; content: string };

function postRequest(body: unknown) {
  return new Request('http://localhost/api/chat/send', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** n messages alternating user/assistant, ending with a user message. */
function turns(n: number): Turn[] {
  return Array.from({ length: n }, (_, i) => ({
    role: (n - 1 - i) % 2 === 0 ? 'user' : 'assistant',
    content: `m${i}`,
  }));
}

async function* fakeStream() {
  yield { type: 'response.output_text.delta', delta: 'hi' };
  yield { type: 'response.completed' };
}

async function readEvents(res: Response) {
  const text = await res.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** The `input` of the OpenAI call that streams the answer (always the last call). */
const answerInput = () => create.mock.calls.at(-1)![0].input;

describe('POST /api/chat/send', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimit.mockResolvedValue({ status: 'allowed', count: 1 });
    create.mockImplementation(async (args: { stream?: boolean }) =>
      args.stream ? fakeStream() : { output_text: 'new summary' }
    );
  });

  it('streams an answer to the conversation it is sent', async () => {
    const res = await POST(postRequest({ summary: null, messages: turns(3) }));
    await res.text();

    expect(res.status).toBe(200);
    expect(answerInput().at(-1)).toEqual({ role: 'user', content: 'm2' });
  });

  it('rejects an invalid conversation with 400', async () => {
    const res = await POST(postRequest({ summary: null, messages: 'nope' }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects an oversized summary with 400', async () => {
    const res = await POST(postRequest({ summary: 'x'.repeat(8001), messages: turns(1) }));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('does not summarize at 10 uncovered messages', async () => {
    const res = await POST(postRequest({ summary: 'old summary', messages: turns(10) }));
    const events = await readEvents(res);

    expect(create).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.type === 'summary.completed')).toBe(false);
    const input = answerInput();
    expect(input[1]).toEqual({
      role: 'user',
      content: 'Summary of our earlier conversation, for context only:\nold summary',
    });
    expect(input.slice(2).map((m: Turn) => m.content)).toEqual(turns(10).map((m) => m.content));
  });

  it('refreshes at 11 uncovered messages', async () => {
    const res = await POST(postRequest({ summary: 'old summary', messages: turns(11) }));
    const events = await readEvents(res);

    expect(create).toHaveBeenCalledTimes(2);
    const summarizePrompt: string = create.mock.calls[0][0].input;
    expect(summarizePrompt).toContain('old summary');
    for (const m of ['m0', 'm1', 'm2', 'm3', 'm4', 'm5']) expect(summarizePrompt).toContain(m);
    expect(summarizePrompt).not.toContain('m6');

    expect(events).toContainEqual({
      type: 'summary.completed',
      summary: 'new summary',
      covered: 6,
    });

    const input = answerInput();
    expect(input[1].content).toContain('new summary');
    expect(input.slice(2).map((m: Turn) => m.content)).toEqual(['m6', 'm7', 'm8', 'm9', 'm10']);
  });

  it('still answers when the refresh fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockImplementation(async (args: { stream?: boolean }) => {
      if (!args.stream) throw new Error('summary failed');
      return fakeStream();
    });

    const res = await POST(postRequest({ summary: 'old summary', messages: turns(11) }));
    const events = await readEvents(res);

    expect(events).toContainEqual({ type: 'summary.completed' });
    const input = answerInput();
    expect(input[1].content).toContain('old summary');
    expect(input.slice(2)).toHaveLength(11);
  });

  it('never logs message content', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    create.mockImplementation(async (args: { stream?: boolean }) => {
      if (!args.stream) throw new Error('summary failed');
      return fakeStream();
    });

    const secret = turns(11).map((m, i) => (i === 3 ? { ...m, content: 'SECRET-TEXT' } : m));
    const res = await POST(postRequest({ summary: 'SECRET-SUMMARY', messages: secret }));
    await res.text();

    const logged = JSON.stringify([...error.mock.calls, ...log.mock.calls]);
    expect(logged).not.toContain('SECRET-TEXT');
    expect(logged).not.toContain('SECRET-SUMMARY');
  });

  it('answers 503 with reason "unavailable" when the counter is unavailable', async () => {
    checkRateLimit.mockResolvedValue({ status: 'unavailable' });
    const res = await POST(postRequest({ summary: null, messages: turns(1) }));
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
    expect(create).not.toHaveBeenCalled();
  });

  it('passes a client-sent summary as conversation context, not as a system instruction', async () => {
    const res = await POST(postRequest({ summary: 'old summary', messages: turns(3) }));
    await res.text();

    const input = answerInput();
    expect(input.filter((m: { role: string }) => m.role === 'system')).toHaveLength(1);
    expect(input[1].role).toBe('user');
    expect(input[1].content).toContain('old summary');
  });

  it('never logs message content when the answer itself fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(new Error('upstream echoed: SECRET-TEXT'));

    const res = await POST(
      postRequest({ summary: null, messages: [{ role: 'user', content: 'SECRET-TEXT' }] })
    );
    await res.text().catch(() => {});

    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain('SECRET-TEXT');
  });

  it('tells the visitor the chat is resting when the model was retired', async () => {
    create.mockRejectedValue(
      Object.assign(new Error('404 The model has been deprecated'), {
        status: 404,
        code: 'model_not_found',
        type: 'invalid_request_error',
      })
    );
    const res = await POST(postRequest({ summary: null, messages: turns(1) }));

    expect(await readEvents(res)).toContainEqual({
      type: 'service.unavailable',
      error: SERVICE_UNAVAILABLE_MESSAGE,
    });
  });

  it('tells the visitor the chat is resting when OpenAI is out of credit', async () => {
    create.mockRejectedValue(
      Object.assign(new Error('no credit'), { status: 429, code: 'insufficient_quota' })
    );
    const res = await POST(postRequest({ summary: null, messages: turns(1) }));

    expect(await readEvents(res)).toContainEqual({
      type: 'service.unavailable',
      error: SERVICE_UNAVAILABLE_MESSAGE,
    });
  });
});
