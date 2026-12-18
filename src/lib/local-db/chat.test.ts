import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addChatMessage,
  applySummary,
  getChatContext,
  getChatMessages,
  useChatSessions,
} from './chat';
import { localDb } from './db';

beforeEach(async () => {
  await Promise.all(localDb.tables.map((table) => table.clear()));
});

describe('local chat storage', () => {
  it('creates the session with a title on the first message', async () => {
    await addChatMessage('s1', { role: 'user', content: 'x'.repeat(100) });
    const session = await localDb.chatSessions.get('s1');
    expect(session?.title).toBe('x'.repeat(80));
    expect(session?.summary).toBeNull();
    expect(session?.summarizedCount).toBe(0);
  });

  it('returns messages in the order they were written', async () => {
    await Promise.all([
      addChatMessage('s1', { role: 'user', content: 'first' }),
      addChatMessage('s1', { role: 'assistant', content: 'second' }),
      addChatMessage('s1', { role: 'user', content: 'third' }),
    ]);
    expect((await getChatMessages('s1')).map((m) => m.content)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });

  it('applySummary stores the absolute count', async () => {
    for (let i = 0; i < 30; i++) {
      await addChatMessage('s1', { role: i % 2 ? 'assistant' : 'user', content: `m${i}` });
    }
    const before = await getChatContext('s1');
    expect(before.firstIndex).toBe(10);

    await applySummary('s1', 's', before.firstIndex + 15);

    const after = await getChatContext('s1');
    expect(after.summary).toBe('s');
    expect(after.messages.map((m) => m.content)).toEqual(['m25', 'm26', 'm27', 'm28', 'm29']);
  });

  it('lists sessions newest first', async () => {
    await addChatMessage('old', { role: 'user', content: 'old chat' });
    await new Promise((r) => setTimeout(r, 2));
    await addChatMessage('new', { role: 'user', content: 'new chat' });

    const { result } = renderHook(() => useChatSessions());
    await waitFor(() => expect(result.current?.map((s) => s.id)).toEqual(['new', 'old']));
    expect(result.current?.[0].title).toBe('new chat');
  });
});
