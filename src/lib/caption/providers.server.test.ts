// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { responsesCreate, chatCreate, constructed, FakeAPIError } = vi.hoisted(() => {
  class FakeAPIError extends Error {
    constructor(public status: number) {
      super(`status ${status}`);
    }
  }
  return {
    responsesCreate: vi.fn(),
    chatCreate: vi.fn(),
    constructed: [] as Record<string, unknown>[],
    FakeAPIError,
  };
});

vi.mock('openai', () => ({
  default: class {
    static APIError = FakeAPIError;
    responses = { create: responsesCreate };
    chat = { completions: { create: chatCreate } };
    constructor(options: Record<string, unknown>) {
      constructed.push(options);
    }
  },
}));

import {
  UpstreamRateLimitError,
  UpstreamUnavailableError,
  captionWithHuggingFace,
  captionWithOpenAI,
} from './providers.server';

const image = { bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' as const };
const dataUrl = `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}`;

describe('captionWithOpenAI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    constructed.length = 0;
    responsesCreate.mockResolvedValue({ output_text: '  A dog on a couch.  ' });
  });

  it('sends the style prompt and the image as a low-detail data URL, and trims the result', async () => {
    const caption = await captionWithOpenAI(image, 'alt-text');

    expect(caption).toBe('A dog on a couch.');
    const content = responsesCreate.mock.calls[0][0].input[0].content;
    expect(content[0]).toMatchObject({ type: 'input_text' });
    expect(content[0].text).toContain('alt text');
    expect(content[1]).toEqual({ type: 'input_image', image_url: dataUrl, detail: 'low' });
  });
});

describe('captionWithHuggingFace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    constructed.length = 0;
    vi.stubEnv('HUGGINGFACE_API_KEY', 'hf-key');
    chatCreate.mockResolvedValue({
      choices: [{ message: { content: ' A dog. ' } }],
      usage: { prompt_tokens: 300, completion_tokens: 12 },
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('calls the Hugging Face router with the Hugging Face key and a capped response', async () => {
    const caption = await captionWithHuggingFace(image, 'descriptive');

    expect(caption).toBe('A dog.');
    expect(constructed[0]).toMatchObject({
      apiKey: 'hf-key',
      baseURL: 'https://router.huggingface.co/v1',
    });
    const request = chatCreate.mock.calls[0][0];
    expect(request.max_tokens).toBe(120);
    expect(request.messages[0].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: dataUrl },
    });
  });

  it('refuses to run without a Hugging Face key, so the OpenAI key is never sent there', async () => {
    vi.stubEnv('HUGGINGFACE_API_KEY', '');

    await expect(captionWithHuggingFace(image, 'descriptive')).rejects.toBeInstanceOf(
      UpstreamUnavailableError
    );
    expect(constructed).toHaveLength(0);
    expect(chatCreate).not.toHaveBeenCalled();
  });

  it('returns an empty string when the model answers with no text', async () => {
    chatCreate.mockResolvedValue({ choices: [{ message: { content: null } }] });
    expect(await captionWithHuggingFace(image, 'descriptive')).toBe('');
  });

  it('maps an upstream 429 to UpstreamRateLimitError', async () => {
    chatCreate.mockRejectedValue(new FakeAPIError(429));
    await expect(captionWithHuggingFace(image, 'descriptive')).rejects.toBeInstanceOf(
      UpstreamRateLimitError
    );
  });

  it.each([402, 502, 503])('maps an upstream %i to UpstreamUnavailableError', async (status) => {
    chatCreate.mockRejectedValue(new FakeAPIError(status));
    await expect(captionWithHuggingFace(image, 'descriptive')).rejects.toBeInstanceOf(
      UpstreamUnavailableError
    );
  });

  it('rethrows unexpected errors untouched', async () => {
    const boom = new Error('boom');
    chatCreate.mockRejectedValue(boom);
    await expect(captionWithHuggingFace(image, 'descriptive')).rejects.toBe(boom);
  });
});
