import { describe, expect, it } from 'vitest';
import { buildChatContext, type ChatTurn } from './context';

const turns = (n: number): ChatTurn[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `m${i}`,
  }));

describe('buildChatContext', () => {
  it('sends everything when nothing is summarized', () => {
    const all = turns(4);
    expect(buildChatContext(all, null, 0)).toEqual({ summary: null, messages: all, firstIndex: 0 });
  });

  it('skips summarized messages', () => {
    const ctx = buildChatContext(turns(12), 's', 7);
    expect(ctx.summary).toBe('s');
    expect(ctx.messages.map((m) => m.content)).toEqual(['m7', 'm8', 'm9', 'm10', 'm11']);
    expect(ctx.firstIndex).toBe(7);
  });

  it('keeps only the last 20 uncovered', () => {
    const ctx = buildChatContext(turns(30), null, 0);
    expect(ctx.messages).toHaveLength(20);
    expect(ctx.messages[0].content).toBe('m10');
    expect(ctx.firstIndex).toBe(10);
  });
});
