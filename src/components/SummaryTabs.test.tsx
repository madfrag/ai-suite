import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { saveArticleSummary } from '@/lib/local-db/article-summaries';
import { localDb } from '@/lib/local-db/db';
import SummaryTabs from './SummaryTabs';

function mockFetchOnce(response: { ok: boolean; body: unknown }) {
  return vi.fn().mockResolvedValueOnce({
    ok: response.ok,
    json: async () => response.body,
  });
}

function renderWithText(text: string) {
  render(<SummaryTabs openaiDailyLimit={20} huggingfaceDailyLimit={10} />);
  if (text) {
    fireEvent.change(screen.getByPlaceholderText('Paste or write your content here...'), {
      target: { value: text },
    });
  }
}

beforeEach(async () => {
  await Promise.all(localDb.tables.map((table) => table.clear()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SummaryTabs', () => {
  it('does nothing when the text is empty', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderWithText('  ');

    fireEvent.click(screen.getByRole('button', { name: /summarize/i }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the summary on success', async () => {
    vi.stubGlobal('fetch', mockFetchOnce({ ok: true, body: { summaryText: 'a short summary' } }));
    renderWithText('some article text');

    fireEvent.click(screen.getByRole('button', { name: /summarize/i }));
    expect(await screen.findByText('a short summary')).toBeInTheDocument();
  });

  it('shows an error message when the request fails', async () => {
    vi.stubGlobal('fetch', mockFetchOnce({ ok: false, body: { error: 'Text is required.' } }));
    renderWithText('some article text');

    fireEvent.click(screen.getByRole('button', { name: /summarize/i }));
    expect(await screen.findByText('Text is required.')).toBeInTheDocument();
  });

  it('saves to this browser', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ summaryText: 'a short summary' }) });
    vi.stubGlobal('fetch', fetchMock);
    renderWithText('some article text');

    fireEvent.click(screen.getByRole('button', { name: /summarize/i }));
    await screen.findByText('a short summary');

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByRole('button', { name: /^saved$/i })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await waitFor(async () =>
      expect(await localDb.articleSummaries.toArray()).toEqual([
        expect.objectContaining({
          original: 'some article text',
          summary: 'a short summary',
          provider: 'huggingface',
        }),
      ])
    );
  });

  it('shows the OpenAI daily limit', () => {
    renderWithText('');
    expect(screen.getByText(/limited to 20\/day/i)).toBeInTheDocument();
  });

  it('lists saved summaries newest first', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await saveArticleSummary({ original: 'an old article', summary: 'old', provider: 'openai' });
    await new Promise((r) => setTimeout(r, 2));
    await saveArticleSummary({ original: 'a new article', summary: 'new', provider: 'openai' });
    renderWithText('');

    fireEvent.click(screen.getByText('Previous Summaries'));
    await screen.findByText(/an old article/);
    const items = screen.getAllByText(/article/).map((el) => el.textContent);
    expect(items.findIndex((t) => t?.includes('a new article'))).toBeLessThan(
      items.findIndex((t) => t?.includes('an old article'))
    );
    expect(screen.getAllByText('OpenAI').length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads a previous summary into a read-only view with no summarize/save controls', async () => {
    await saveArticleSummary({
      original: 'an old article',
      summary: 'an old summary',
      provider: 'openai',
    });
    renderWithText('');

    fireEvent.click(screen.getByText('Previous Summaries'));
    fireEvent.click(await screen.findByText(/an old article/));

    const originalBox = await screen.findByDisplayValue('an old article');
    expect(originalBox).toHaveAttribute('readonly');
    expect(screen.getByText('an old summary')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /summarize/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy summary/i })).toBeInTheDocument();

    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: /copy original text/i }));
    expect(writeText).toHaveBeenCalledWith('an old article');

    fireEvent.click(screen.getByRole('button', { name: /new summary/i }));
    expect(await screen.findByRole('button', { name: /summarize/i })).toBeInTheDocument();
  });
});
