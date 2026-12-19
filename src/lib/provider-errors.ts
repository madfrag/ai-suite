import 'server-only';

// An AI provider answer that means "this feature can't run at all right now",
// as opposed to one failed request. Like a paused database, it turns the
// feature off, so visitors get the same resting message instead of a generic
// failure (or, in the streaming chat, a broken stream).
//   Out of credit: OpenAI 429 with code or type `insufficient_quota` (or
//                  `credit_balance_exhausted`); Hugging Face 402.
//   Model retired: OpenAI 404 with code `model_not_found` (gpt-5-nano was
//                  retired on 2026-12-11 and broke the live chat). Fixed by
//                  setting a current model, e.g. OPENAI_CHAT_MODEL.
// Checked by shape, not `instanceof`: the OpenAI SDK's APIError and a plain
// fetch status both carry a numeric `status`.
const OUT_OF_CREDIT_CODES = new Set(['insufficient_quota', 'credit_balance_exhausted']);

export function isProviderUnavailable(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { status, code, type } = err as { status?: unknown; code?: unknown; type?: unknown };
  if (status === 402) return true;
  if (status === 404 && code === 'model_not_found') return true;
  return (
    status === 429 &&
    (OUT_OF_CREDIT_CODES.has(code as string) || OUT_OF_CREDIT_CODES.has(type as string))
  );
}
