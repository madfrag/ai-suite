import type { ReactNode } from 'react';
import type { RunStatus } from '@/lib/use-provider-run';
import { Button } from '@/components/term/Button';
import { Window } from '@/components/term/Window';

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
    <Window title={title} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{description}</p>

      {setup ?? (
        <div className="space-y-2">
          <Button variant="primary" onClick={onRun} disabled={loading || disabled || exhausted}>
            {loading && <span className="t-spinner" aria-hidden="true" />}
            <span>{loading ? busyLabel : runLabel}</span>
          </Button>
          {limitText && <p className="text-xs text-muted-foreground">{limitText}</p>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
      )}

      <div aria-live="polite" className="min-h-12">
        {status === 'error' && error ? (
          <p className="t-win t-win-error t-win-flat p-3! text-sm">{error}</p>
        ) : null}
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
    </Window>
  );
}
