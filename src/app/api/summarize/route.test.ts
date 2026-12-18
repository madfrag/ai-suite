// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkRateLimit, create } = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  create: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  checkRateLimit,
  getClientIp: () => '1.2.3.4',
}));
vi.mock('openai', () => ({
  default: class {
    responses = { create };
  },
}));

import { POST } from './route';

function postRequest(body: unknown) {
  return new Request('http://localhost/api/summarize', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/summarize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimit.mockResolvedValue({ status: 'allowed', count: 1 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects missing text', async () => {
    const res = await POST(postRequest({ provider: 'openai' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Text is required.');
  });

  it('rejects blank text', async () => {
    const res = await POST(postRequest({ text: '   ', provider: 'openai' }));
    expect(res.status).toBe(400);
  });

  it('rejects an unknown provider', async () => {
    const res = await POST(postRequest({ text: 'hello world', provider: 'bogus' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Unknown provider.');
  });

  it('surfaces a clear message when HuggingFace rate-limits the request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) })
    );

    const res = await POST(postRequest({ text: 'hello world', provider: 'huggingface' }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/rate-limiting/i);
  });

  it('surfaces a clear message when HuggingFace cannot tokenize the input', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'index out of range in self' }),
      })
    );

    const res = await POST(postRequest({ text: 'hello world', provider: 'huggingface' }));
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/couldn't process this text/i);
  });

  it('answers 503 with reason "unavailable" for OpenAI when the counter is unavailable', async () => {
    checkRateLimit.mockResolvedValue({ status: 'unavailable' });
    const res = await POST(postRequest({ text: 'hello world', provider: 'openai' }));
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
    expect(create).not.toHaveBeenCalled();
  });

  it('limits the Hugging Face summarizer per IP', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    checkRateLimit.mockResolvedValue({ status: 'limited', count: 11 });
    const res = await POST(postRequest({ text: 'hello world', provider: 'huggingface' }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe(
      'Daily Hugging Face summary limit reached (10/day). Try again tomorrow.'
    );
    expect(checkRateLimit).toHaveBeenCalledWith({
      ipAddress: '1.2.3.4',
      endpoint: 'summarize-huggingface',
      limit: 10,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 503 for Hugging Face when the counter is unavailable', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    checkRateLimit.mockResolvedValue({ status: 'unavailable' });
    const res = await POST(postRequest({ text: 'hello world', provider: 'huggingface' }));
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 503 with reason "unavailable" when OpenAI is out of credit', async () => {
    create.mockRejectedValueOnce(
      Object.assign(new Error('no credit'), { status: 429, code: 'insufficient_quota' })
    );
    const res = await POST(postRequest({ text: 'hello world', provider: 'openai' }));

    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
  });

  it('answers 503 with reason "unavailable" when Hugging Face asks for payment', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 402, json: async () => ({}) })
    );
    const res = await POST(postRequest({ text: 'hello world', provider: 'huggingface' }));

    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
  });
});
