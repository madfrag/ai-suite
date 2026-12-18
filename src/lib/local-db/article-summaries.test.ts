import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveArticleSummary, useArticleSummaries } from './article-summaries';
import { localDb } from './db';

beforeEach(async () => {
  await Promise.all(localDb.tables.map((table) => table.clear()));
});

describe('saved article summaries', () => {
  it('keeps only the 50 newest', async () => {
    for (let i = 0; i < 52; i++) {
      await saveArticleSummary({ original: `o${i}`, summary: `s${i}`, provider: 'openai' });
    }
    const all = await localDb.articleSummaries.toArray();
    expect(all).toHaveLength(50);
    expect(all.map((a) => a.original)).not.toContain('o0');
    expect(all.map((a) => a.original)).not.toContain('o1');
  });

  it('lists saved summaries newest first', async () => {
    await saveArticleSummary({ original: 'a', summary: 'first', provider: 'openai' });
    await new Promise((r) => setTimeout(r, 2));
    await saveArticleSummary({ original: 'b', summary: 'second', provider: 'huggingface' });

    const { result } = renderHook(() => useArticleSummaries());
    await waitFor(() => expect(result.current?.map((s) => s.summary)).toEqual(['second', 'first']));
  });
});
