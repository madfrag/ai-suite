export const LOCAL_MODEL_ID = 'Xenova/vit-gpt2-image-captioning';
export const LOCAL_MODEL_PAGE_URL = `https://huggingface.co/${LOCAL_MODEL_ID}`;
// Transformers.js loads its WebAssembly runtime from here by default.
export const LOCAL_RUNTIME_HOST = 'cdn.jsdelivr.net';
// Quantized: 87.5 MB encoder + 158.6 MB merged decoder, plus small config files.
export const LOCAL_MODEL_SIZE_MB = 246;
export const LOCAL_MODEL_BYTES = LOCAL_MODEL_SIZE_MB * 1_000_000;

// The model always runs on WebAssembly: with these q8 weights WebGPU measured 7-9x slower
// (19-26 s vs 2.7-3.1 s per caption on the same machine), so there is no backend to choose.
export type LocalRequest = { type: 'load' } | { type: 'caption'; id: number; image: Blob };

export type LocalResponse =
  | { type: 'progress'; progress: number }
  | { type: 'ready' }
  | { type: 'result'; id: number; caption: string }
  | { type: 'error'; id?: number; message: string };

/**
 * Folds per-file download progress into one 0..1 number. The denominator is at least the
 * expected model size, so the bar doesn't leap forward while later files are still unknown.
 */
export function aggregateProgress(files: Map<string, { loaded: number; total: number }>): number {
  let loaded = 0;
  let total = 0;
  for (const file of files.values()) {
    loaded += file.loaded;
    total += file.total;
  }
  return Math.min(loaded / Math.max(total, LOCAL_MODEL_BYTES), 1);
}
