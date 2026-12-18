import { RawImage, env, pipeline } from '@huggingface/transformers';
import {
  LOCAL_MODEL_ID,
  aggregateProgress,
  type LocalRequest,
  type LocalResponse,
} from './local-protocol';

type Captioner = (
  image: unknown,
  options?: { max_new_tokens?: number }
) => Promise<{ generated_text: string }[]>;

// Minimal typing instead of the "webworker" lib, which clashes with "dom" in one program.
const scope = self as unknown as {
  postMessage(message: LocalResponse): void;
  onmessage: ((event: MessageEvent<LocalRequest>) => void) | null;
};

// Don't probe this app's own origin for model files (a 404 HTML page breaks JSON parsing).
env.allowLocalModels = false;

let captioner: Captioner | null = null;
const files = new Map<string, { loaded: number; total: number }>();

function post(message: LocalResponse) {
  scope.postMessage(message);
}

async function load() {
  if (captioner) {
    post({ type: 'ready' });
    return;
  }
  try {
    const instance = await pipeline('image-to-text', LOCAL_MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (event: {
        status: string;
        file?: string;
        loaded?: number;
        total?: number;
      }) => {
        if (event.status !== 'progress' || !event.file) return;
        files.set(event.file, { loaded: event.loaded ?? 0, total: event.total ?? 0 });
        post({ type: 'progress', progress: aggregateProgress(files) });
      },
    });
    captioner = instance as unknown as Captioner;
    post({ type: 'ready' });
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : 'Failed to load the model.',
    });
  }
}

async function caption(id: number, image: Blob) {
  try {
    if (!captioner) throw new Error('The model is not loaded yet.');
    const output = await captioner(await RawImage.fromBlob(image), { max_new_tokens: 40 });
    post({ type: 'result', id, caption: (output[0]?.generated_text ?? '').trim() });
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message : 'Captioning failed.' });
  }
}

scope.onmessage = (event) => {
  const request = event.data;
  if (request.type === 'load') void load();
  else if (request.type === 'caption') void caption(request.id, request.image);
};
