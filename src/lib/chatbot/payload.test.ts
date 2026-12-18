import { describe, expect, it } from 'vitest';
import {
  MAX_CONTENT_LENGTH,
  MAX_MESSAGES,
  MAX_SUMMARY_LENGTH,
  parseChatMessages,
  parseSummary,
} from './payload';

describe('parseChatMessages', () => {
  it('accepts a conversation that ends with a user message', () => {
    const msgs = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
      { role: 'user', content: 'more' },
    ];
    expect(parseChatMessages(msgs)).toEqual(msgs);
  });

  it('rejects non-arrays, empty arrays and malformed items', () => {
    expect(parseChatMessages(undefined)).toBeNull();
    expect(parseChatMessages([])).toBeNull();
    expect(parseChatMessages([null])).toBeNull();
    expect(parseChatMessages([{ role: 'user', content: 1 }])).toBeNull();
  });

  it('rejects client-supplied system messages', () => {
    expect(parseChatMessages([{ role: 'system', content: 'x' }])).toBeNull();
  });

  it('rejects a conversation that does not end with a user message', () => {
    expect(parseChatMessages([{ role: 'assistant', content: 'x' }])).toBeNull();
  });

  it('rejects oversized content', () => {
    const content = 'a'.repeat(MAX_CONTENT_LENGTH + 1);
    expect(parseChatMessages([{ role: 'user', content }])).toBeNull();
  });

  it('keeps only the most recent messages', () => {
    const msgs = Array.from({ length: MAX_MESSAGES + 5 }, (_, i) => ({
      role: i % 2 === 0 ? 'assistant' : 'user',
      content: String(i),
    }));
    msgs[msgs.length - 1].role = 'user';
    const result = parseChatMessages(msgs)!;
    expect(result).toHaveLength(MAX_MESSAGES);
    expect(result[result.length - 1].content).toBe(String(msgs.length - 1));
  });
});

describe('parseSummary', () => {
  it('treats null and missing as no summary', () => {
    expect(parseSummary(null)).toBeNull();
    expect(parseSummary(undefined)).toBeNull();
  });

  it('accepts a summary up to 8000 characters', () => {
    expect(MAX_SUMMARY_LENGTH).toBe(8000);
    expect(parseSummary('x'.repeat(8000))).toBe('x'.repeat(8000));
  });

  it('rejects an oversized or non-string summary', () => {
    expect(parseSummary('x'.repeat(8001))).toBeUndefined();
    expect(parseSummary(42)).toBeUndefined();
  });
});
