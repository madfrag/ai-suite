import { NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/db/supabase.server-side';

export function getClientIp(req: Request): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) return forwardedFor.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

// A paused or failing database must not lift the spending caps, so every
// failure refuses the request (fail closed). Paused Supabase projects tend to
// hang rather than error, hence the timeout.
export const RATE_LIMIT_TIMEOUT_MS = 3000;

export const SERVICE_UNAVAILABLE_MESSAGE =
  'This part of the demo is resting right now. The in-browser captioner and your saved chats still work.';

export type RateLimitResult =
  | { status: 'allowed'; count: number }
  | { status: 'limited'; count: number }
  | { status: 'unavailable' };

export async function checkRateLimit({
  ipAddress,
  endpoint,
  limit,
}: {
  ipAddress: string;
  endpoint: string;
  limit: number;
}): Promise<RateLimitResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('timeout');
    }, RATE_LIMIT_TIMEOUT_MS);
  });

  try {
    const result = await Promise.race([
      supabaseDb.incrementRateLimit({ ipAddress, endpoint, signal: controller.signal }),
      timeout,
    ]);
    if (result === 'timeout') {
      console.error(`Rate limit check timed out for "${endpoint}"; refusing the request.`);
      return { status: 'unavailable' };
    }
    const { data: count, error } = result;
    if (error || typeof count !== 'number') {
      console.error(
        `Rate limit check failed for "${endpoint}"; refusing the request:`,
        error?.message
      );
      return { status: 'unavailable' };
    }
    return count <= limit ? { status: 'allowed', count } : { status: 'limited', count };
  } catch (err) {
    console.error(
      `Rate limit check failed for "${endpoint}"; refusing the request:`,
      err instanceof Error ? err.message : 'unknown error'
    );
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export function unavailableResponse(extra: Record<string, unknown> = {}) {
  return NextResponse.json(
    { error: SERVICE_UNAVAILABLE_MESSAGE, reason: 'unavailable', ...extra },
    { status: 503 }
  );
}
