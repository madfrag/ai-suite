import { useCallback, useRef, useState } from 'react';

export type RunStatus = 'idle' | 'loading' | 'done' | 'error';

export type RunOutcome<T> =
  | { ok: true; result: T; remaining?: number | null }
  | { ok: false; error: string; remaining?: number | null };

export type RunState<T> = {
  status: RunStatus;
  result: T | null;
  error: string;
  remaining: number | null;
  durationMs: number | null;
};

export type ProviderRun<T> = RunState<T> & {
  run: () => Promise<void>;
  reset: () => void;
};

function initialState<T>(remaining: number | null = null): RunState<T> {
  return { status: 'idle', result: null, error: '', remaining, durationMs: null };
}

/**
 * One independent "run this provider" state machine. Each panel owns its own
 * instance, so panels run in parallel without blocking or cancelling each other.
 */
export function useProviderRun<T>(execute: () => Promise<RunOutcome<T>>): ProviderRun<T> {
  const [state, setState] = useState<RunState<T>>(() => initialState<T>());
  const inFlight = useRef(false);
  const generation = useRef(0);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const mine = ++generation.current;
    const started = performance.now();
    setState((prev) => ({ ...prev, status: 'loading', result: null, error: '', durationMs: null }));

    let outcome: RunOutcome<T>;
    try {
      outcome = await execute();
    } catch {
      outcome = { ok: false, error: 'Network error.' };
    }

    // reset() ran while we were waiting (e.g. a new image was chosen): drop this result.
    if (mine !== generation.current) return;
    inFlight.current = false;

    const durationMs = Math.round(performance.now() - started);
    setState((prev) => {
      const remaining = outcome.remaining === undefined ? prev.remaining : outcome.remaining;
      return outcome.ok
        ? { status: 'done', result: outcome.result, error: '', remaining, durationMs }
        : { status: 'error', result: null, error: outcome.error, remaining, durationMs };
    });
  }, [execute]);

  const reset = useCallback(() => {
    generation.current++;
    inFlight.current = false;
    setState((prev) => initialState<T>(prev.remaining));
  }, []);

  return { ...state, run, reset };
}
