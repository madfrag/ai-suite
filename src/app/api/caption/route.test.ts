// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { checkRateLimit, providers, consts, state } = vi.hoisted(() => {
  const state = { paused: false };
  return {
    checkRateLimit: vi.fn(),
    providers: { openai: vi.fn(), huggingface: vi.fn() },
    state,
    consts: {
      CAPTION_OPENAI_DAILY_LIMIT: 15,
      CAPTION_HUGGINGFACE_DAILY_LIMIT: 10,
      CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT: 100,
      // A getter, so tests can flip the kill switch after the route module has loaded.
      get CAPTION_HUGGINGFACE_PAUSED() {
        return state.paused;
      },
    },
  };
});

vi.mock('@/lib/consts', () => consts);
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  checkRateLimit,
  getClientIp: () => '1.2.3.4',
}));
vi.mock('@/lib/caption/providers.server', () => {
  class UpstreamRateLimitError extends Error {}
  class UpstreamUnavailableError extends Error {}
  return {
    UpstreamRateLimitError,
    UpstreamUnavailableError,
    captionWithOpenAI: providers.openai,
    captionWithHuggingFace: providers.huggingface,
  };
});

import { UpstreamRateLimitError, UpstreamUnavailableError } from '@/lib/caption/providers.server';
import { POST } from './route';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function postRequest(fields: Record<string, string | Blob | undefined>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(key, value);
  }
  return new Request('http://localhost/api/caption', { method: 'POST', body: form });
}

const jpeg = () => new File([JPEG], 'a.jpg', { type: 'image/jpeg' });

describe('POST /api/caption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.paused = false;
    checkRateLimit.mockResolvedValue({ status: 'allowed', count: 3 });
    providers.openai.mockResolvedValue('An openai caption.');
    providers.huggingface.mockResolvedValue('A hugging face caption.');
  });

  it('rejects an unknown provider without touching the limiter', async () => {
    const res = await POST(postRequest({ provider: 'bogus', image: jpeg() }));
    expect(res.status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('rejects a body that is not a form upload', async () => {
    const res = await POST(
      new Request('http://localhost/api/caption', { method: 'POST', body: '{"provider":"openai"}' })
    );
    expect(res.status).toBe(400);
  });

  it('rejects an unknown style', async () => {
    const res = await POST(postRequest({ provider: 'openai', style: 'rude', image: jpeg() }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Unknown style.');
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('validates the image before spending any quota', async () => {
    const spoofed = new File([new TextEncoder().encode('<html>')], 'x.jpg', { type: 'image/jpeg' });
    const res = await POST(postRequest({ provider: 'openai', image: spoofed }));
    expect(res.status).toBe(415);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it('captions with OpenAI, counting against the openai key, and reports what is left', async () => {
    const res = await POST(postRequest({ provider: 'openai', style: 'social', image: jpeg() }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ caption: 'An openai caption.', remaining: 12, limit: 15 });
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith({
      ipAddress: '1.2.3.4',
      endpoint: 'caption-openai',
      limit: 15,
    });
    expect(providers.openai).toHaveBeenCalledWith(
      expect.objectContaining({ mime: 'image/jpeg' }),
      'social'
    );
  });

  it('defaults the style when none is sent', async () => {
    await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(providers.openai).toHaveBeenCalledWith(expect.anything(), 'descriptive');
  });

  it('counts Hugging Face against the per-IP key and the global key', async () => {
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      caption: 'A hugging face caption.',
      remaining: 7,
      limit: 10,
    });
    expect(checkRateLimit).toHaveBeenNthCalledWith(1, {
      ipAddress: '1.2.3.4',
      endpoint: 'caption-huggingface',
      limit: 10,
    });
    expect(checkRateLimit).toHaveBeenNthCalledWith(2, {
      ipAddress: 'global',
      endpoint: 'caption-huggingface-global',
      limit: 100,
    });
  });

  it('returns 429 with remaining 0 when the per-IP limit is hit, and calls no provider', async () => {
    checkRateLimit.mockResolvedValue({ status: 'limited', count: 16 });
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ remaining: 0, limit: 15 });
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it('returns 429 when the shared Hugging Face budget is spent, and calls no provider', async () => {
    checkRateLimit
      .mockResolvedValueOnce({ status: 'allowed', count: 1 })
      .mockResolvedValueOnce({ status: 'limited', count: 101 });
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toMatch(/shared/i);
    // Not the visitor's own limit: claiming remaining 0 would make the panel say "Daily limit
    // reached" and lock the button, so the real count is left for the client to keep.
    expect(body).not.toHaveProperty('remaining');
    expect(providers.huggingface).not.toHaveBeenCalled();
  });

  it('does not touch the global counter for OpenAI', async () => {
    await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(checkRateLimit).not.toHaveBeenCalledWith(
      expect.objectContaining({ ipAddress: 'global' })
    );
  });

  it('answers 503 and spends nothing when Hugging Face is paused', async () => {
    state.paused = true;
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toMatch(/paused/i);
    expect(body).not.toHaveProperty('remaining');
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(providers.huggingface).not.toHaveBeenCalled();
  });

  it('keeps OpenAI available while Hugging Face is paused', async () => {
    state.paused = true;
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(200);
  });

  it('maps an upstream rate limit to 429 and an unavailable upstream to 503', async () => {
    providers.huggingface.mockRejectedValueOnce(new UpstreamRateLimitError('slow down'));
    let res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe('slow down');

    providers.huggingface.mockRejectedValueOnce(new UpstreamUnavailableError('down'));
    res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));
    expect(res.status).toBe(503);
  });

  it('answers 502 for unexpected provider errors and for an empty caption', async () => {
    providers.openai.mockRejectedValueOnce(new Error('boom'));
    let res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(502);

    providers.openai.mockResolvedValueOnce('');
    res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(502);
  });

  it('answers 503 with reason "unavailable" when the per-visitor counter is unavailable', async () => {
    checkRateLimit.mockResolvedValue({ status: 'unavailable' });
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.reason).toBe('unavailable');
    expect(body.limit).toBe(15);
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it('answers 503 with reason "unavailable" when the shared Hugging Face counter is unavailable', async () => {
    checkRateLimit
      .mockResolvedValueOnce({ status: 'allowed', count: 1 })
      .mockResolvedValueOnce({ status: 'unavailable' });
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));
    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
    expect(providers.huggingface).not.toHaveBeenCalled();
  });

  it('answers 503 with reason "unavailable" when OpenAI is out of credit', async () => {
    providers.openai.mockRejectedValueOnce(
      Object.assign(new Error('no credit'), { status: 429, code: 'insufficient_quota' })
    );
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));

    expect(res.status).toBe(503);
    expect((await res.json()).reason).toBe('unavailable');
  });
});
