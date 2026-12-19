'use client';

import { useState } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@radix-ui/react-accordion';
import { Button } from '@/components/term/Button';
import { Checkbox } from '@/components/term/Checkbox';
import { Window } from '@/components/term/Window';
import SummarizeButton from './SummarizeButton';
import SummaryCard from './SummaryCard';
import {
  saveArticleSummary,
  useArticleSummaries,
  type SavedArticleSummary,
} from '@/lib/local-db/article-summaries';

type Provider = 'huggingface' | 'openai';

type SavedSummary = SavedArticleSummary;

const PROVIDER_LABEL: Record<Provider, string> = {
  huggingface: 'HuggingFace',
  openai: 'OpenAI',
};

export default function SummaryTabs({
  openaiDailyLimit,
  huggingfaceDailyLimit,
}: {
  openaiDailyLimit: number;
  huggingfaceDailyLimit: number;
}) {
  const [text, setText] = useState('');
  const [provider, setProvider] = useState<Provider>('huggingface');
  const [results, setResults] = useState<{ [key in Provider]?: string }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedMap, setSavedMap] = useState<{ [key in Provider]?: boolean }>({});

  const [isOpen, setIsOpen] = useState(false);
  // Saved summaries live in this browser (IndexedDB) and update live.
  const savedSummaries = useArticleSummaries();
  const [viewingSaved, setViewingSaved] = useState<SavedSummary | null>(null);
  const [copiedOriginal, setCopiedOriginal] = useState(false);

  const summarize = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, provider }),
      });

      const data = await res.json();

      if (res.ok) {
        setResults((prev) => ({ ...prev, [provider]: data.summaryText }));
      } else {
        setError(data.error || 'Something went wrong.');
      }
    } catch {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  };

  const save = async (targetProvider: Provider) => {
    const summary = results[targetProvider];
    if (!summary) return;

    setError('');

    try {
      await saveArticleSummary({ original: text, summary, provider: targetProvider });
    } catch {
      setError("Couldn't save in this browser. Storage may be turned off.");
      return;
    }

    setSavedMap((prev) => ({ ...prev, [targetProvider]: true }));
    setTimeout(() => setSavedMap((prev) => ({ ...prev, [targetProvider]: false })), 2000);
  };

  const viewSavedSummary = (item: SavedSummary) => {
    setViewingSaved(item);
    setIsOpen(false);
  };

  const copyOriginal = () => {
    if (!viewingSaved) return;
    navigator.clipboard.writeText(viewingSaved.original);
    setCopiedOriginal(true);
    setTimeout(() => setCopiedOriginal(false), 2000);
  };

  const startNewSummary = () => {
    setViewingSaved(null);
    setText('');
    setResults({});
    setSavedMap({});
    setError('');
  };

  return (
    <div className="space-y-8">
      <Accordion
        type="single"
        collapsible
        className="w-full"
        value={isOpen ? 'saved-summaries' : ''}
        onValueChange={(value) => setIsOpen(!!value)}
      >
        <AccordionItem value="saved-summaries">
          <AccordionTrigger className="w-full min-h-10 px-3 flex items-center justify-between text-sm border border-frame cursor-pointer hover:bg-muted data-[state=open]:bg-sel data-[state=open]:text-sel-foreground">
            <span>Previous Summaries</span>
            <span aria-hidden="true">{isOpen ? '[-]' : '[+]'}</span>
          </AccordionTrigger>
          <AccordionContent className="border border-t-0 border-frame bg-card p-2 max-h-75 overflow-y-auto">
            {savedSummaries === undefined && (
              <p className="text-sm text-muted-foreground p-2">Loading…</p>
            )}
            {savedSummaries?.length === 0 && (
              <p className="text-sm text-muted-foreground p-2">No saved summaries found.</p>
            )}
            {!!savedSummaries?.length && (
              <table className="t-panel">
                <thead>
                  <tr>
                    <th>Text</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {savedSummaries.map((item) => (
                    <tr
                      key={item.id}
                      aria-current={viewingSaved?.id === item.id ? 'true' : undefined}
                    >
                      <td className="max-w-0 w-full">
                        <button onClick={() => viewSavedSummary(item)} className="truncate">
                          {item.original.length > 100
                            ? `${item.original.slice(0, 100)}…`
                            : item.original}
                        </button>
                      </td>
                      <td className="whitespace-nowrap">
                        {item.provider ? PROVIDER_LABEL[item.provider] : 'Unknown'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {viewingSaved ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="t-badge">Viewing a saved summary</span>
            <Button onClick={startNewSummary}>+ New Summary</Button>
          </div>

          <Window title="Original Text" labelFor="saved-original-text">
            <textarea
              id="saved-original-text"
              value={viewingSaved.original}
              readOnly
              className="t-input cursor-default"
            />
            <div className="mt-3">
              <Button size="sm" onClick={copyOriginal} aria-label="Copy original text">
                {copiedOriginal ? 'copied' : 'copy'}
                <span role="status" className="sr-only">
                  {copiedOriginal ? 'Copied to clipboard' : ''}
                </span>
              </Button>
            </div>
          </Window>

          <SummaryCard
            title={`${viewingSaved.provider ? PROVIDER_LABEL[viewingSaved.provider] : 'Unknown'} — Summary`}
            content={viewingSaved.summary}
          />
        </>
      ) : (
        <>
          <Window title="Input Text" labelFor="summarizer-input" className="space-y-4">
            <textarea
              id="summarizer-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste or write your content here..."
              className="t-input"
            />

            <fieldset className="flex flex-wrap items-center gap-x-6">
              <legend className="sr-only">Summary type</legend>
              <Checkbox
                type="radio"
                name="summary-provider"
                label="HuggingFace (Short Summary)"
                checked={provider === 'huggingface'}
                onChange={() => setProvider('huggingface')}
              />
              <Checkbox
                type="radio"
                name="summary-provider"
                label="OpenAI (Bullet Points)"
                checked={provider === 'openai'}
                onChange={() => setProvider('openai')}
              />
            </fieldset>

            <div className="flex flex-wrap items-center gap-4">
              <SummarizeButton onClick={summarize} loading={loading} />
              <p className="text-xs text-muted-foreground">
                OpenAI summaries are limited to {openaiDailyLimit}/day per visitor, Hugging Face
                summaries to {huggingfaceDailyLimit}/day.
              </p>
            </div>
          </Window>

          {/* Error Message */}
          {error && (
            <p role="alert" className="t-win t-win-error t-win-flat p-3!">
              {error}
            </p>
          )}

          {/* Summary Output — both stay visible once generated, so switching providers */}
          {/* to compare outputs doesn't hide one you already have. */}
          {results.huggingface && (
            <SummaryCard
              title="HuggingFace — Short Summary"
              content={results.huggingface}
              onSave={() => save('huggingface')}
              saved={!!savedMap.huggingface}
            />
          )}
          {results.openai && (
            <SummaryCard
              title="OpenAI — Bullet Point Summary"
              content={results.openai}
              onSave={() => save('openai')}
              saved={!!savedMap.openai}
            />
          )}
        </>
      )}
    </div>
  );
}
