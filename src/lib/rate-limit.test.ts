import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit, getClientIp, RATE_LIMIT_TIMEOUT_MS } from './rate-limit';

function requestWithHeaders(headers: Record<string, string>) {
  return new Request('http://localhost/api/chat/send', { headers });
}

describe('getClientIp', () => {
  it('reads the first address out of x-forwarded-for', () => {
    const req = requestWithHeaders({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' });
    expect(getClientIp(req)).toBe('203.0.113.5');
  });

  it('falls back to x-real-ip when x-forwarded-for is missing', () => {
    const req = requestWithHeaders({ 'x-real-ip': '203.0.113.9' });
    expect(getClientIp(req)).toBe('203.0.113.9');
  });

  it('falls back to "unknown" when neither header is present', () => {
    const req = requestWithHeaders({});
    expect(getClientIp(req)).toBe('unknown');
  });
});

const { incrementRateLimit } = vi.hoisted(() => ({ incrementRateLimit: vi.fn() }));
vi.mock('@/lib/db/supabase.server-side', () => ({ supabaseDb: { incrementRateLimit } }));

describe('checkRateLimit', () => {
  const args = { ipAddress: '203.0.113.5', endpoint: 'chat', limit: 3 };

  beforeEach(() => {
    incrementRateLimit.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('refuses the request when the counter call errors', async () => {
    incrementRateLimit.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await checkRateLimit(args)).toEqual({ status: 'unavailable' });
  });

  it('refuses the request when the counter call rejects', async () => {
    incrementRateLimit.mockRejectedValue(new Error('fetch failed'));
    expect(await checkRateLimit(args)).toEqual({ status: 'unavailable' });
  });

  it('refuses the request when the counter takes longer than 3 seconds', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    incrementRateLimit.mockImplementation((input: { signal: AbortSignal }) => {
      signal = input.signal;
      return new Promise(() => {});
    });

    const pending = checkRateLimit(args);
    await vi.advanceTimersByTimeAsync(RATE_LIMIT_TIMEOUT_MS);

    expect(await pending).toEqual({ status: 'unavailable' });
    expect(signal?.aborted).toBe(true);
  });

  it('allows under the limit and limits over it', async () => {
    incrementRateLimit.mockResolvedValue({ data: 3, error: null });
    expect(await checkRateLimit(args)).toEqual({ status: 'allowed', count: 3 });
    incrementRateLimit.mockResolvedValue({ data: 4, error: null });
    expect(await checkRateLimit(args)).toEqual({ status: 'limited', count: 4 });
  });

  it('never logs the visitor IP address', async () => {
    incrementRateLimit.mockRejectedValue(new Error('fetch failed'));
    await checkRateLimit(args);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('203.0.113.5');
  });
});
