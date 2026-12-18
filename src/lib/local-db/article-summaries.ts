import { useLiveQuery } from 'dexie-react-hooks';
import { localDb, type ArticleSummaryRow } from './db';

export type SavedArticleSummary = ArticleSummaryRow;

const KEEP_NEWEST = 50;

export async function saveArticleSummary(
  input: Omit<SavedArticleSummary, 'id' | 'createdAt'>
): Promise<void> {
  await localDb.transaction('rw', localDb.articleSummaries, async () => {
    await localDb.articleSummaries.add({ ...input, createdAt: Date.now() });
    const oldKeys = await localDb.articleSummaries
      .orderBy('createdAt')
      .reverse()
      .offset(KEEP_NEWEST)
      .primaryKeys();
    await localDb.articleSummaries.bulkDelete(oldKeys);
  });
}

export function useArticleSummaries() {
  return useLiveQuery(() => localDb.articleSummaries.orderBy('createdAt').reverse().toArray());
}
