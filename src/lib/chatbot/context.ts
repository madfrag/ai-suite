// What the browser sends to /api/chat/send: the stored summary plus the
// messages it does not cover yet. Shared by saved chats and private mode.
export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export const MAX_SENT_MESSAGES = 20;

export function buildChatContext(all: ChatTurn[], summary: string | null, summarizedCount: number) {
  const uncovered = all.slice(summarizedCount);
  const messages = uncovered.slice(-MAX_SENT_MESSAGES);
  // Where messages[0] sits in the whole session. The server reports how many
  // of the *sent* messages a new summary covers, so the caller stores
  // firstIndex + covered, never summarizedCount + covered.
  const firstIndex = all.length - messages.length;
  return { summary, messages, firstIndex };
}
