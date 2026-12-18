import Dexie, { type EntityTable } from 'dexie';

// The only place that defines the browser database. Visitors' chats and saved
// summaries live here, on their device; the server never stores them.

export type ChatSessionRow = {
  id: string; // the UUID from the /chatbot/<id> URL
  title: string; // the first user message, cut to 80 characters
  createdAt: number;
  updatedAt: number;
  summary: string | null; // rolling summary of older messages
  summarizedCount: number; // how many of the session's messages the summary covers
};

export type ChatMessageRow = {
  id: number;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
};

export type ArticleSummaryRow = {
  id: number;
  original: string;
  summary: string;
  provider: 'openai' | 'huggingface';
  createdAt: number;
};

export const localDb = new Dexie('ai-suite') as Dexie & {
  chatSessions: EntityTable<ChatSessionRow, 'id'>;
  chatMessages: EntityTable<ChatMessageRow, 'id'>;
  articleSummaries: EntityTable<ArticleSummaryRow, 'id'>;
};

localDb.version(1).stores({
  chatSessions: 'id, updatedAt',
  // Equal [sessionId+createdAt] keys come back in primary-key order, so the
  // auto-increment id breaks ties between writes in the same millisecond.
  chatMessages: '++id, [sessionId+createdAt]',
  articleSummaries: '++id, createdAt',
});

/** False when the browser refuses IndexedDB (some private windows, storage turned off). */
export function isLocalDbAvailable(): Promise<boolean> {
  return localDb.open().then(
    () => true,
    () => false
  );
}
