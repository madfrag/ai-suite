// The browser owns every conversation and sends it with each request; the
// server validates it here and stores nothing.
import { MAX_SENT_MESSAGES, type ChatTurn } from './context';

export const MAX_MESSAGES = MAX_SENT_MESSAGES;
export const MAX_CONTENT_LENGTH = 8000;
export const MAX_SUMMARY_LENGTH = 8000;

/** Validates a client-supplied conversation; keeps only the most recent messages. */
export function parseChatMessages(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const messages: ChatTurn[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const { role, content } = item as Record<string, unknown>;
    if (role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || content.length > MAX_CONTENT_LENGTH) return null;
    messages.push({ role, content });
  }

  if (messages[messages.length - 1].role !== 'user') return null;
  return messages.slice(-MAX_MESSAGES);
}

/** null when there is no summary, the summary when valid, undefined when invalid. */
export function parseSummary(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > MAX_SUMMARY_LENGTH) return undefined;
  return value;
}
