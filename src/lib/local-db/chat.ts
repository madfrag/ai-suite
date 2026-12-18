import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { buildChatContext, type ChatTurn } from '@/lib/chatbot/context';
import { localDb } from './db';

const TITLE_LENGTH = 80;

export async function addChatMessage(sessionId: string, turn: ChatTurn): Promise<void> {
  await localDb.transaction('rw', localDb.chatSessions, localDb.chatMessages, async () => {
    const now = Date.now();
    const session = await localDb.chatSessions.get(sessionId);
    if (session) {
      await localDb.chatSessions.update(sessionId, { updatedAt: now });
    } else {
      await localDb.chatSessions.add({
        id: sessionId,
        title: turn.content.slice(0, TITLE_LENGTH),
        createdAt: now,
        updatedAt: now,
        summary: null,
        summarizedCount: 0,
      });
    }
    await localDb.chatMessages.add({ sessionId, ...turn, createdAt: now });
  });
}

export async function getChatMessages(sessionId: string): Promise<ChatTurn[]> {
  const rows = await localDb.chatMessages
    .where('[sessionId+createdAt]')
    .between([sessionId, Dexie.minKey], [sessionId, Dexie.maxKey])
    .toArray();
  return rows.map(({ role, content }) => ({ role, content }));
}

export async function getChatContext(sessionId: string) {
  const [session, all] = await Promise.all([
    localDb.chatSessions.get(sessionId),
    getChatMessages(sessionId),
  ]);
  return buildChatContext(all, session?.summary ?? null, session?.summarizedCount ?? 0);
}

/** `summarizedCount` is absolute: pass the context's firstIndex + the server's `covered`. */
export async function applySummary(
  sessionId: string,
  summary: string,
  summarizedCount: number
): Promise<void> {
  await localDb.chatSessions.update(sessionId, { summary, summarizedCount });
}

export function useChatSessions() {
  return useLiveQuery(() =>
    localDb.chatSessions
      .orderBy('updatedAt')
      .reverse()
      .toArray()
      .then((rows) => rows.map(({ id, title, updatedAt }) => ({ id, title, updatedAt })))
  );
}
