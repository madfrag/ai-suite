// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isProviderUnavailable } from './provider-errors';

// Shaped like the OpenAI SDK's APIError: a status, plus the body's code and type.
const apiError = (status: number, fields: { code?: string; type?: string } = {}) =>
  Object.assign(new Error('upstream'), { status, ...fields });

describe('isProviderUnavailable', () => {
  it("recognises OpenAI's empty balance", () => {
    expect(
      isProviderUnavailable(
        apiError(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' })
      )
    ).toBe(true);
    expect(isProviderUnavailable(apiError(429, { code: 'insufficient_quota' }))).toBe(true);
  });

  it('recognises a 402 Payment Required, as Hugging Face sends', () => {
    expect(isProviderUnavailable(apiError(402))).toBe(true);
  });

  it('recognises a retired model (OpenAI 404 model_not_found)', () => {
    expect(
      isProviderUnavailable(
        apiError(404, { code: 'model_not_found', type: 'invalid_request_error' })
      )
    ).toBe(true);
  });

  it('leaves a plain 404 alone', () => {
    expect(isProviderUnavailable(apiError(404))).toBe(false);
  });

  it('leaves an ordinary rate limit and other failures alone', () => {
    expect(isProviderUnavailable(apiError(429, { code: 'rate_limit_exceeded' }))).toBe(false);
    expect(isProviderUnavailable(apiError(500))).toBe(false);
    expect(isProviderUnavailable(new Error('boom'))).toBe(false);
    expect(isProviderUnavailable(null)).toBe(false);
  });
});
