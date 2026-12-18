import type { RunOutcome } from '@/lib/use-provider-run';
import type { LocalRequest, LocalResponse } from './local-protocol';

export type ClientEvent =
  { type: 'progress'; progress: number } | { type: 'ready' } | { type: 'error'; message: string };

/** Owns the Web Worker: lazy creation, request ids, cleanup. React-free so it is easy to test. */
export class LocalCaptionerClient {
  private worker: Worker | null = null;
  private nextId = 0;
  private pending = new Map<number, (outcome: RunOutcome<string>) => void>();

  constructor(private listener: (event: ClientEvent) => void) {}

  load() {
    if (this.worker) return;
    const worker = new Worker(new URL('./local-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<LocalResponse>) => this.handle(event.data);
    worker.onerror = () =>
      this.fail('The model could not be loaded. Check your connection and try again.');
    this.worker = worker;
    this.send({ type: 'load' });
  }

  caption(image: Blob): Promise<RunOutcome<string>> {
    if (!this.worker) return Promise.resolve({ ok: false, error: 'Load the model first.' });
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.send({ type: 'caption', id, image });
    });
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.cancelPending();
  }

  private send(request: LocalRequest) {
    this.worker?.postMessage(request);
  }

  private cancelPending() {
    for (const resolve of this.pending.values()) resolve({ ok: false, error: 'Cancelled.' });
    this.pending.clear();
  }

  private handle(message: LocalResponse) {
    switch (message.type) {
      case 'progress':
        this.listener({ type: 'progress', progress: message.progress });
        break;
      case 'ready':
        this.listener({ type: 'ready' });
        break;
      case 'result':
        this.settle(message.id, { ok: true, result: message.caption });
        break;
      case 'error':
        if (message.id !== undefined) {
          this.settle(message.id, { ok: false, error: message.message });
        } else {
          this.fail(message.message);
        }
        break;
    }
  }

  private settle(id: number, outcome: RunOutcome<string>) {
    const resolve = this.pending.get(id);
    this.pending.delete(id);
    resolve?.(outcome);
  }

  private fail(message: string) {
    this.dispose();
    this.listener({ type: 'error', message });
  }
}
