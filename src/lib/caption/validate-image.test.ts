// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, detectMime, validateImage } from './validate-image';

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

function file(bytes: number[] | Uint8Array, name = 'a.jpg', type = 'image/jpeg') {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe('detectMime', () => {
  it('recognises JPEG, PNG and WebP by their magic bytes', () => {
    expect(detectMime(new Uint8Array(JPEG))).toBe('image/jpeg');
    expect(detectMime(new Uint8Array(PNG))).toBe('image/png');
    expect(detectMime(new Uint8Array(WEBP))).toBe('image/webp');
  });

  it('returns null for anything else, including too-short input', () => {
    expect(detectMime(new Uint8Array([]))).toBeNull();
    expect(detectMime(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectMime(new TextEncoder().encode('GIF89a......'))).toBeNull();
  });
});

describe('validateImage', () => {
  it('accepts a valid image and returns its bytes and detected mime', async () => {
    const result = await validateImage(file(PNG, 'a.png', 'image/png'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.image.mime).toBe('image/png');
      expect(Array.from(result.image.bytes)).toEqual(PNG);
    }
  });

  it('rejects a missing value or a plain string field', async () => {
    expect(await validateImage(null)).toMatchObject({ ok: false, status: 400 });
    expect(await validateImage('not a file')).toMatchObject({ ok: false, status: 400 });
  });

  it('rejects an empty file', async () => {
    expect(await validateImage(file([]))).toMatchObject({ ok: false, status: 400 });
  });

  it('rejects a file over the size limit before reading it', async () => {
    const big = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'big.jpg', { type: 'image/jpeg' });
    expect(await validateImage(big)).toMatchObject({ ok: false, status: 413 });
  });

  it('trusts the bytes, not the declared type', async () => {
    const spoofed = file(new TextEncoder().encode('<html>hi</html>'), 'x.jpg', 'image/jpeg');
    expect(await validateImage(spoofed)).toMatchObject({ ok: false, status: 415 });
  });

  it('accepts a real JPEG even when the declared type is wrong', async () => {
    const result = await validateImage(file(JPEG, 'a.bin', 'application/octet-stream'));
    expect(result.ok).toBe(true);
  });
});
