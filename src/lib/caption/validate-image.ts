export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type ValidatedImage = { bytes: Uint8Array; mime: ImageMime };
export type ImageValidation =
  { ok: true; image: ValidatedImage } | { ok: false; status: 400 | 413 | 415; error: string };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...bytes.slice(start, end));
}

export function detectMime(bytes: Uint8Array): ImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
    return 'image/png';
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export async function validateImage(value: FormDataEntryValue | null): Promise<ImageValidation> {
  if (!(value instanceof File) || value.size === 0) {
    return { ok: false, status: 400, error: 'An image file is required.' };
  }
  if (value.size > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, error: 'Image is too large (max 4 MB).' };
  }

  const bytes = new Uint8Array(await value.arrayBuffer());
  const mime = detectMime(bytes);
  if (!mime) {
    return { ok: false, status: 415, error: 'Unsupported image type. Use JPEG, PNG or WebP.' };
  }

  return { ok: true, image: { bytes, mime } };
}
