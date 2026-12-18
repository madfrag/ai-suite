import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useProviderRun, type RunOutcome } from './use-provider-run';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('useProviderRun', () => {
  it('starts idle', () => {
    const { result } = renderHook(() =>
      useProviderRun<string>(async () => ({ ok: true, result: 'x' }))
    );
    expect(result.current).toMatchObject({
      status: 'idle',
      result: null,
      error: '',
      remaining: null,
    });
  });

  it('goes loading → done with the result, remaining and a duration', async () => {
    const pending = deferred<RunOutcome<string>>();
    const { result } = renderHook(() => useProviderRun<string>(() => pending.promise));

    let running!: Promise<void>;
    act(() => {
      running = result.current.run();
    });
    expect(result.current.status).toBe('loading');

    await act(async () => {
      pending.resolve({ ok: true, result: 'a caption', remaining: 4 });
      await running;
    });
    expect(result.current).toMatchObject({ status: 'done', result: 'a caption', remaining: 4 });
    expect(result.current.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reports a failure with its message and keeps the remaining count it carries', async () => {
    const { result } = renderHook(() =>
      useProviderRun<string>(async () => ({
        ok: false,
        error: 'Daily limit reached',
        remaining: 0,
      }))
    );
    await act(async () => {
      await result.current.run();
    });
    expect(result.current).toMatchObject({
      status: 'error',
      error: 'Daily limit reached',
      remaining: 0,
    });
  });

  it('keeps the last known remaining when an outcome omits it', async () => {
    const execute = vi
      .fn<() => Promise<RunOutcome<string>>>()
      .mockResolvedValueOnce({ ok: true, result: 'one', remaining: 9 })
      .mockResolvedValueOnce({ ok: false, error: 'Network blip' });
    const { result } = renderHook(() => useProviderRun<string>(execute));

    await act(async () => {
      await result.current.run();
    });
    await act(async () => {
      await result.current.run();
    });
    expect(result.current).toMatchObject({ status: 'error', remaining: 9 });
  });

  it('turns a thrown error into a network error', async () => {
    const { result } = renderHook(() =>
      useProviderRun<string>(async () => {
        throw new Error('offline');
      })
    );
    await act(async () => {
      await result.current.run();
    });
    expect(result.current).toMatchObject({ status: 'error', error: 'Network error.' });
  });

  it('ignores a second run while one is in flight (double click)', async () => {
    const pending = deferred<RunOutcome<string>>();
    const execute = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useProviderRun<string>(execute));

    let first!: Promise<void>;
    act(() => {
      first = result.current.run();
      void result.current.run();
    });
    expect(execute).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ ok: true, result: 'x' });
      await first;
    });
  });

  it('discards the in-flight result after reset, and allows a fresh run', async () => {
    const stale = deferred<RunOutcome<string>>();
    const execute = vi
      .fn<() => Promise<RunOutcome<string>>>()
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ ok: true, result: 'fresh' });
    const { result } = renderHook(() => useProviderRun<string>(execute));

    let first!: Promise<void>;
    act(() => {
      first = result.current.run();
    });
    act(() => {
      result.current.reset();
    });
    expect(result.current.status).toBe('idle');

    await act(async () => {
      stale.resolve({ ok: true, result: 'stale caption for the old image' });
      await first;
    });
    expect(result.current).toMatchObject({ status: 'idle', result: null });

    await act(async () => {
      await result.current.run();
    });
    expect(result.current).toMatchObject({ status: 'done', result: 'fresh' });
  });

  it('reset clears the result but keeps the remaining count', async () => {
    const { result } = renderHook(() =>
      useProviderRun<string>(async () => ({ ok: true, result: 'x', remaining: 5 }))
    );
    await act(async () => {
      await result.current.run();
    });
    act(() => {
      result.current.reset();
    });
    expect(result.current).toMatchObject({
      status: 'idle',
      result: null,
      remaining: 5,
      durationMs: null,
    });
  });
});
