import type { ReactNode } from 'react';
import type { RunStatus } from '@/lib/use-provider-run';

export type ProviderLimit = { remaining: number | null; total: number };

type ProviderPanelProps = {
  title: string;
  description: string;
  runLabel: string;
  busyLabel?: string;
  status: RunStatus;
  onRun: () => void;
  disabled?: boolean;
  disabledReason?: string;
  limit?: ProviderLimit | null;
  error?: string;
  durationMs?: number | null;
  setup?: ReactNode;
  children?: ReactNode;
};

export default function ProviderPanel({
  title,
  description,
  runLabel,
  busyLabel = 'Working…',
  status,
  onRun,
  disabled = false,
  disabledReason,
  limit = null,
  error,
  durationMs = null,
  setup,
  children,
}: ProviderPanelProps) {
  const loading = status === 'loading';
  const exhausted = limit?.remaining === 0;
  const limitText = limit
    ? limit.remaining === null
      ? `${limit.total} per day`
      : `${limit.remaining} of ${limit.total} left today`
    : null;
  const note = exhausted
    ? 'Daily limit reached. Try again tomorrow.'
    : disabled
      ? disabledReason
      : null;

  return (
    <section
      aria-label={title}
      className="border-t-4 border-primary bg-card p-6 shadow-md text-card-foreground flex flex-col gap-4"
    >
      <div className="space-y-1">
        <h2 className="uppercase font-bold text-sm tracking-wider text-muted-foreground">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      {setup ?? (
        <div className="space-y-2">
          <button
            onClick={onRun}
            disabled={loading || disabled || exhausted}
            className="bg-primary text-primary-foreground px-6 py-2 rounded uppercase text-sm tracking-wide hover:opacity-90 transition inline-flex items-center gap-4 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading && <span className="waiting" aria-hidden="true" />}
            <span>{loading ? busyLabel : runLabel}</span>
          </button>
          {limitText && <p className="text-xs text-muted-foreground">{limitText}</p>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
      )}

      <div aria-live="polite" className="min-h-12">
        {status === 'error' && error ? <p className="text-sm text-destructive">{error}</p> : null}
        {status === 'done' ? (
          <div className="space-y-2">
            <div className="whitespace-pre-line leading-relaxed">{children}</div>
            {durationMs !== null && (
              <p className="text-xs text-muted-foreground">
                Took {(durationMs / 1000).toFixed(1)} s
              </p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
