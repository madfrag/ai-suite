import type { RunOutcome } from '@/lib/use-provider-run';
import type { CaptionStyle } from './styles';

export type CaptionProvider = 'openai' | 'huggingface';

export const MAX_UPLOAD_EDGE = 1024;
const JPEG_QUALITY = 0.85;
const UNREADABLE = "Your browser can't read this image. Try a JPEG, PNG or WebP.";

export class UnreadableImageError extends Error {}

export function computeTargetSize(width: number, height: number, maxEdge = MAX_UPLOAD_EDGE) {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };

  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Decodes, shrinks to MAX_UPLOAD_EDGE and re-encodes as JPEG. Shared by all three panels. */
export async function downscaleImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UnreadableImageError(UNREADABLE);
  }

  const { width, height } = computeTargetSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new UnreadableImageError(UNREADABLE);
  }

  // JPEG has no alpha: paint white first so transparent PNGs don't turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
  );
  if (!blob) throw new UnreadableImageError(UNREADABLE);
  return blob;
}

export async function postCaption(
  provider: CaptionProvider,
  image: Blob,
  style: CaptionStyle
): Promise<RunOutcome<string>> {
  const form = new FormData();
  form.append('provider', provider);
  form.append('style', style);
  form.append('image', image, 'image.jpg');

  const res = await fetch('/api/caption', { method: 'POST', body: form });

  let data: { caption?: unknown; error?: unknown; remaining?: unknown } = {};
  try {
    data = await res.json();
  } catch {
    // fall through to the generic message
  }

  const remaining = typeof data.remaining === 'number' ? data.remaining : undefined;
  if (res.ok && typeof data.caption === 'string') {
    return { ok: true, result: data.caption, remaining };
  }
  return {
    ok: false,
    error: typeof data.error === 'string' ? data.error : 'Something went wrong.',
    remaining,
  };
}
