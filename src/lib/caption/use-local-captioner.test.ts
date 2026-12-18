import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useLocalCaptioner } from './use-local-captioner';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  posted: unknown[] = [];
  terminated = false;
  constructor(
    public url: unknown,
    public options?: unknown
  ) {
    FakeWorker.instances.push(this);
  }
  postMessage(message: unknown) {
    this.posted.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

const latestWorker = () => FakeWorker.instances[FakeWorker.instances.length - 1];

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useLocalCaptioner', () => {
  it('starts not-downloaded and does not create a worker until download() is called', () => {
    const { result } = renderHook(() => useLocalCaptioner());
    expect(result.current.phase).toBe('not-downloaded');
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('download() creates a module worker, asks it to load, and follows progress to ready', () => {
    const { result } = renderHook(() => useLocalCaptioner());

    act(() => result.current.download());
    expect(result.current.phase).toBe('downloading');
    expect(latestWorker().options).toEqual({ type: 'module' });
    expect(latestWorker().posted).toEqual([{ type: 'load' }]);

    act(() => latestWorker().emit({ type: 'progress', progress: 0.4 }));
    expect(result.current.progress).toBe(0.4);

    act(() => latestWorker().emit({ type: 'ready' }));
    expect(result.current).toMatchObject({ phase: 'ready', progress: 1 });
  });

  it('resolves caption() with the matching result, even with two requests in flight', async () => {
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'ready' }));

    const imageA = new Blob(['a']);
    const imageB = new Blob(['b']);
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.caption(imageA);
      second = result.current.caption(imageB);
    });

    // posted[0] is the 'load' request; the two captions follow it.
    const [, requestA, requestB] = latestWorker().posted as {
      type: string;
      id: number;
      image: Blob;
    }[];
    expect(requestA.id).not.toBe(requestB.id);

    act(() => {
      latestWorker().emit({ type: 'result', id: requestB.id, caption: 'caption b' });
      latestWorker().emit({ type: 'result', id: requestA.id, caption: 'caption a' });
    });
    expect(await first).toEqual({ ok: true, result: 'caption a' });
    expect(await second).toEqual({ ok: true, result: 'caption b' });
  });

  it('resolves caption() with the error when the worker reports a per-request failure', async () => {
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'ready' }));

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.caption(new Blob(['a']));
    });
    const request = latestWorker().posted[1] as { id: number };
    act(() => latestWorker().emit({ type: 'error', id: request.id, message: 'Out of memory' }));

    expect(await pending).toEqual({ ok: false, error: 'Out of memory' });
    expect(result.current.phase).toBe('ready');
  });

  it('caption() before the model is loaded fails politely', async () => {
    const { result } = renderHook(() => useLocalCaptioner());
    expect(await result.current.caption(new Blob(['a']))).toEqual({
      ok: false,
      error: 'Load the model first.',
    });
  });

  it('surfaces a load failure, terminates the worker, and lets the visitor retry', () => {
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    const crashed = latestWorker();

    act(() => crashed.emit({ type: 'error', message: 'Failed to fetch model files' }));
    expect(result.current).toMatchObject({ phase: 'error', error: 'Failed to fetch model files' });
    expect(crashed.terminated).toBe(true);

    act(() => result.current.download());
    expect(result.current.phase).toBe('downloading');
    expect(latestWorker()).not.toBe(crashed);
  });

  it('treats a worker-level crash as a load failure', () => {
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().onerror?.());
    expect(result.current.phase).toBe('error');
    expect(result.current.error).toMatch(/could not be loaded/i);
  });

  it('never respawns a worker on its own: a load failure is surfaced even if flagged retryable', () => {
    // WebGPU measured 7-9x slower than WASM for the q8 weights, so the local model is WASM-only
    // and there is no backend to fall back to.
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'error', message: 'load failed', retryOnWasm: true }));

    expect(result.current).toMatchObject({ phase: 'error', error: 'load failed' });
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('terminates the worker and cancels pending captions on unmount', async () => {
    const { result, unmount } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'ready' }));

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.caption(new Blob(['a']));
    });
    const worker = latestWorker();
    unmount();

    expect(worker.terminated).toBe(true);
    expect(await pending).toEqual({ ok: false, error: 'Cancelled.' });
  });

  it('terminates the worker when the page is left mid-download', () => {
    const { result, unmount } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    const worker = latestWorker();
    unmount();
    expect(worker.terminated).toBe(true);
  });

  it('reports unsupported when Workers or WebAssembly are missing', () => {
    vi.stubGlobal('WebAssembly', undefined);
    const { result } = renderHook(() => useLocalCaptioner());
    expect(result.current.phase).toBe('unsupported');
  });
});
