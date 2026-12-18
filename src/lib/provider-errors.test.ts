// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isOutOfCredit } from './provider-errors';

// Shaped like the OpenAI SDK's APIError: a status, plus the body's code and type.
const apiError = (status: number, fields: { code?: string; type?: string } = {}) =>
  Object.assign(new Error('upstream'), { status, ...fields });

describe('isOutOfCredit', () => {
  it("recognises OpenAI's empty balance", () => {
    expect(
      isOutOfCredit(apiError(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' }))
    ).toBe(true);
    expect(isOutOfCredit(apiError(429, { code: 'insufficient_quota' }))).toBe(true);
  });

  it('recognises a 402 Payment Required, as Hugging Face sends', () => {
    expect(isOutOfCredit(apiError(402))).toBe(true);
  });

  it('leaves an ordinary rate limit and other failures alone', () => {
    expect(isOutOfCredit(apiError(429, { code: 'rate_limit_exceeded' }))).toBe(false);
    expect(isOutOfCredit(apiError(500))).toBe(false);
    expect(isOutOfCredit(new Error('boom'))).toBe(false);
    expect(isOutOfCredit(null)).toBe(false);
  });
});
