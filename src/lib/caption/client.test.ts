import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnreadableImageError, computeTargetSize, downscaleImage, postCaption } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('computeTargetSize', () => {
  it('leaves images already within the limit untouched (never upscales)', () => {
    expect(computeTargetSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(computeTargetSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
  });

  it('scales a landscape image so the long edge is 1024', () => {
    expect(computeTargetSize(4000, 3000)).toEqual({ width: 1024, height: 768 });
  });

  it('scales a portrait image so the long edge is 1024', () => {
    expect(computeTargetSize(3000, 4000)).toEqual({ width: 768, height: 1024 });
  });

  it('never rounds a dimension down to zero', () => {
    expect(computeTargetSize(100000, 10)).toEqual({ width: 1024, height: 1 });
  });
});

describe('downscaleImage', () => {
  it('rejects with a readable message when the browser cannot decode the file (e.g. HEIC)', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')));
    const heic = new File([new Uint8Array([1, 2, 3])], 'photo.heic', { type: 'image/heic' });

    await expect(downscaleImage(heic)).rejects.toBeInstanceOf(UnreadableImageError);
    await expect(downscaleImage(heic)).rejects.toThrow(/can't read this image/i);
  });
});

describe('postCaption', () => {
  function stubFetch(response: { ok: boolean; body: unknown }) {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: response.ok, json: async () => response.body });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('posts the provider, style and image as multipart form data', async () => {
    const fetchMock = stubFetch({ ok: true, body: { caption: 'x', remaining: 3, limit: 15 } });
    await postCaption(
      'huggingface',
      new Blob([new Uint8Array([1])], { type: 'image/jpeg' }),
      'social'
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/caption');
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect(form.get('provider')).toBe('huggingface');
    expect(form.get('style')).toBe('social');
    expect(form.get('image')).toBeInstanceOf(Blob);
  });

  it('maps a success to the caption and remaining count', async () => {
    stubFetch({ ok: true, body: { caption: 'A dog.', remaining: 3, limit: 15 } });
    expect(await postCaption('openai', new Blob(), 'descriptive')).toEqual({
      ok: true,
      result: 'A dog.',
      remaining: 3,
    });
  });

  it('maps an error response to its message and remaining count', async () => {
    stubFetch({ ok: false, body: { error: 'Daily limit reached', remaining: 0, limit: 15 } });
    expect(await postCaption('openai', new Blob(), 'descriptive')).toEqual({
      ok: false,
      error: 'Daily limit reached',
      remaining: 0,
    });
  });

  it('falls back to a generic message when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => {
          throw new Error('not json');
        },
      })
    );
    expect(await postCaption('openai', new Blob(), 'descriptive')).toEqual({
      ok: false,
      error: 'Something went wrong.',
      remaining: undefined,
    });
  });
});
