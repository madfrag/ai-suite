import 'server-only';

// An AI provider's "you have no credit left" answer. Like a paused database,
// it turns the paid features off, so visitors get the same resting message
// instead of a generic failure.
//   OpenAI:       429 with code or type `insufficient_quota` (or
//                 `credit_balance_exhausted`).
//   Hugging Face: 402 Payment Required.
// Checked by shape, not `instanceof`: the OpenAI SDK's APIError and a plain
// fetch status both carry a numeric `status`.
const OUT_OF_CREDIT_CODES = new Set(['insufficient_quota', 'credit_balance_exhausted']);

export function isOutOfCredit(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { status, code, type } = err as { status?: unknown; code?: unknown; type?: unknown };
  if (status === 402) return true;
  return (
    status === 429 &&
    (OUT_OF_CREDIT_CODES.has(code as string) || OUT_OF_CREDIT_CODES.has(type as string))
  );
}
