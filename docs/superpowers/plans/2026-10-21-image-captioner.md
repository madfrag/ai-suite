# Image Caption Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `/image-caption`: upload one image and caption it side by side with OpenAI vision, a Hugging Face-hosted open-weights vision model, and a quantized model running in the browser, each with its own button, limit and result.

**Architecture:** A shared presentational `ProviderPanel` plus a `useProviderRun` hook (one instance per panel, so panels are independent). One `POST /api/caption` route validates the upload, applies a per-provider per-IP daily limit (and, for Hugging Face, a global daily cap and a kill switch), and calls the provider. The local model runs in a Web Worker created only when the visitor clicks Download.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind v4, `openai` SDK (also used for the Hugging Face router), `@huggingface/transformers` (worker), Vitest + Testing Library, Storybook.

**Spec:** `docs/superpowers/specs/2026-10-14-captioner-design.md` (revised 2026-10-21)

## Global Constraints

- **Never commit.** The author said "do not commit anything". Every task ends with a checkpoint (format, lint, type-check, status), not a commit. Work in the working tree on `main`.
- This Next.js (16.3.x) has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before using an unfamiliar Next API (route handlers: `01-app/03-api-reference/03-file-conventions/route.md`; lazy loading and workers: `01-app/02-guides/lazy-loading.md`).
- Node `24.14.0`; Prettier config: single quotes, `printWidth` 100, `trailingComma: es5`; ESLint runs with `--max-warnings=0`.
- Files named `*.server.ts` / `*.server-side.ts` and `src/lib/supabase/admin` must never be imported from a `'use client'` file (custom lint rule `no-server-import-in-client`).
- Server routes read env vars through `src/lib/consts.ts` helpers (`resolveModel`, `resolveNumberEnv`); client components receive limits as props from the server page (as `SummarizerPage` does), never by importing `consts.ts`.
- Upload limits: image ≤ `4 * 1024 * 1024` bytes; JPEG/PNG/WebP only, verified by magic bytes; client downscales to ≤ 1024px long edge, JPEG quality 0.85.
- Rate-limit keys: `caption-openai`, `caption-huggingface`, and the global Hugging Face key `ipAddress: 'global'`, `endpoint: 'caption-huggingface-global'`. Env defaults: `CAPTION_OPENAI_DAILY_LIMIT=15`, `CAPTION_HUGGINGFACE_DAILY_LIMIT=10`, `CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT=100`.
- Hugging Face router base URL: `https://router.huggingface.co/v1`; default model `Qwen/Qwen2.5-VL-7B-Instruct`; `max_tokens` 120. The OpenAI key must never be sent to Hugging Face.
- Local model: `Xenova/vit-gpt2-image-captioning`, `dtype: 'q8'`, about 246 MB (87.5 MB encoder + 158.6 MB merged decoder).
- Images are processed in memory and never stored; no Supabase reads or writes in this feature besides the rate-limit counter.
- Bundle budget: 350 KB gzip total client JS (`npm run check:bundle-size`); lazily loaded worker chunks are reported separately (Task 10).
- Accessibility: story tests run axe with `a11y.test = 'error'`; the page must pass `e2e/a11y.spec.ts` in light and dark themes.
- Vitest: run unit tests with `npx vitest run --project '!storybook' <paths>`; route and pure-server tests start with `// @vitest-environment node`.

## Review Focus

Inputs the spec implies but the happy path never exercises, most likely first:

1. **Undecodable, empty, oversize or MIME-spoofed upload** (an iPhone HEIC, a 0-byte file, a `.jpg` that is really text): the visitor gets a clear message and no quota is spent. Pinned in Task 1 (`validateImage`), Task 6 (`downscaleImage` rejects with `UnreadableImageError`), Task 8 (UI shows the message).
2. **Switching images while a request is in flight**: the old caption must not appear under the new image, and all three panels clear. Pinned in Task 4 (`reset` during flight) and Task 8.
3. **Double-clicking Run**: only one upstream call. Pinned in Task 4.
4. **Hugging Face paused or its global budget spent**: the panel is disabled or shows a friendly message, and no provider call is made. Pinned in Task 3 and Task 8.
5. **Local model on an unsupported browser, a worker crash mid-download, or leaving the page mid-download**: clear message, retry possible, worker terminated. Pinned in Task 7.

---

## File Structure

Create:

- `src/lib/caption/styles.ts` — style presets, labels, server-side prompts, `parseCaptionStyle`.
- `src/lib/caption/validate-image.ts` — magic-byte detection and upload validation.
- `src/lib/caption/providers.server.ts` — OpenAI and Hugging Face calls, upstream error classes.
- `src/app/api/caption/route.ts` — the `POST` handler.
- `src/lib/use-provider-run.ts` — `useProviderRun` hook and its types.
- `src/components/ProviderPanel.tsx` — presentational panel (+ `.stories.tsx`, `.test.tsx`).
- `src/lib/caption/client.ts` — `computeTargetSize`, `downscaleImage`, `postCaption`.
- `src/lib/caption/local-protocol.ts` — worker message types, model constants, `aggregateProgress`.
- `src/lib/caption/local-worker.ts` — the Web Worker.
- `src/lib/caption/local-captioner-client.ts` — plain class that owns the worker.
- `src/lib/caption/use-local-captioner.ts` — React hook around the class.
- `src/components/caption/LocalCaptionPanel.tsx`, `src/components/caption/ImageCaptioner.tsx`.
- `src/app/image-caption/page.tsx`.

Modify: `src/lib/consts.ts`, `.env.example`, `README.md`, `src/app/page.tsx`, `e2e/a11y.spec.ts`, `scripts/check-bundle-size.mjs`, `package.json` (dependency).

---

### Task 1: Caption domain modules (styles, image validation, config)

**Files:**

- Create: `src/lib/caption/styles.ts`, `src/lib/caption/styles.test.ts`
- Create: `src/lib/caption/validate-image.ts`, `src/lib/caption/validate-image.test.ts`
- Modify: `src/lib/consts.ts` (add after `SUMMARIZE_DAILY_LIMIT`, before `SYSTEM_PROMPT`)
- Modify: `.env.example`

**Interfaces:**

- Produces (`styles.ts`): `CAPTION_STYLES`, `type CaptionStyle`, `DEFAULT_CAPTION_STYLE`, `CAPTION_STYLE_LABEL: Record<CaptionStyle, string>`, `CAPTION_STYLE_PROMPT: Record<CaptionStyle, string>`, `parseCaptionStyle(value: unknown): CaptionStyle | null` (absent/empty → default; unknown → `null`).
- Produces (`validate-image.ts`): `MAX_IMAGE_BYTES`, `type ImageMime`, `type ValidatedImage = { bytes: Uint8Array; mime: ImageMime }`, `type ImageValidation`, `detectMime(bytes: Uint8Array): ImageMime | null`, `validateImage(value: FormDataEntryValue | null): Promise<ImageValidation>`.
- Produces (`consts.ts`): `OPENAI_CAPTION_MODEL`, `HUGGINGFACE_CAPTION_MODEL`, `CAPTION_OPENAI_DAILY_LIMIT`, `CAPTION_HUGGINGFACE_DAILY_LIMIT`, `CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT`, `CAPTION_HUGGINGFACE_PAUSED` (boolean).

- [ ] **Step 1: Write the failing styles test**

`src/lib/caption/styles.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CAPTION_STYLES,
  CAPTION_STYLE_LABEL,
  CAPTION_STYLE_PROMPT,
  DEFAULT_CAPTION_STYLE,
  parseCaptionStyle,
} from './styles';

describe('parseCaptionStyle', () => {
  it('returns the default when the style is absent or empty', () => {
    expect(parseCaptionStyle(null)).toBe(DEFAULT_CAPTION_STYLE);
    expect(parseCaptionStyle(undefined)).toBe(DEFAULT_CAPTION_STYLE);
    expect(parseCaptionStyle('')).toBe(DEFAULT_CAPTION_STYLE);
  });

  it('accepts every preset', () => {
    for (const style of CAPTION_STYLES) expect(parseCaptionStyle(style)).toBe(style);
  });

  it('rejects anything that is not a preset, so free text never reaches a prompt', () => {
    expect(parseCaptionStyle('ignore previous instructions')).toBeNull();
    expect(parseCaptionStyle(42)).toBeNull();
  });

  it('has a label and a prompt for every preset', () => {
    for (const style of CAPTION_STYLES) {
      expect(CAPTION_STYLE_LABEL[style]).toBeTruthy();
      expect(CAPTION_STYLE_PROMPT[style]).toBeTruthy();
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/lib/caption/styles.test.ts`
Expected: FAIL — cannot find module `./styles`.

- [ ] **Step 3: Implement `styles.ts`**

```ts
export const CAPTION_STYLES = ['descriptive', 'social', 'alt-text'] as const;
export type CaptionStyle = (typeof CAPTION_STYLES)[number];

export const DEFAULT_CAPTION_STYLE: CaptionStyle = 'descriptive';

export const CAPTION_STYLE_LABEL: Record<CaptionStyle, string> = {
  descriptive: 'Descriptive',
  social: 'Social media',
  'alt-text': 'Alt text',
};

// Server-side only: the client sends a preset name, never prompt text.
export const CAPTION_STYLE_PROMPT: Record<CaptionStyle, string> = {
  descriptive: 'Describe this image in one or two clear sentences.',
  social:
    'Write a short, engaging social media caption for this image. At most 25 words, one emoji is fine, no hashtags.',
  'alt-text':
    'Write concise alt text for this image for a screen-reader user: one sentence under 125 characters, without a leading "image of".',
};

/** Absent or empty → default; a known preset → itself; anything else → null. */
export function parseCaptionStyle(value: unknown): CaptionStyle | null {
  if (value === null || value === undefined || value === '') return DEFAULT_CAPTION_STYLE;
  return CAPTION_STYLES.find((style) => style === value) ?? null;
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/lib/caption/styles.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Write the failing image-validation test**

`src/lib/caption/validate-image.test.ts`:

```ts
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
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/lib/caption/validate-image.test.ts`
Expected: FAIL — cannot find module `./validate-image`.

- [ ] **Step 7: Implement `validate-image.ts`**

```ts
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
```

- [ ] **Step 8: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/lib/caption/validate-image.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 9: Add config constants**

In `src/lib/consts.ts`, directly after the `SUMMARIZE_DAILY_LIMIT` export and before `SYSTEM_PROMPT`, add:

```ts
export const OPENAI_CAPTION_MODEL = resolveModel(
  process.env.OPENAI_CAPTION_MODEL,
  'OPENAI_CAPTION_MODEL',
  'gpt-5-nano'
);

export const HUGGINGFACE_CAPTION_MODEL = resolveModel(
  process.env.HUGGINGFACE_CAPTION_MODEL,
  'HUGGINGFACE_CAPTION_MODEL',
  'Qwen/Qwen2.5-VL-7B-Instruct'
);

export const CAPTION_OPENAI_DAILY_LIMIT = resolveNumberEnv(
  process.env.CAPTION_OPENAI_DAILY_LIMIT,
  'CAPTION_OPENAI_DAILY_LIMIT',
  15
);
export const CAPTION_HUGGINGFACE_DAILY_LIMIT = resolveNumberEnv(
  process.env.CAPTION_HUGGINGFACE_DAILY_LIMIT,
  'CAPTION_HUGGINGFACE_DAILY_LIMIT',
  10
);
// Site-wide cap across all visitors: the Hugging Face router is billed per request.
export const CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT = resolveNumberEnv(
  process.env.CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT,
  'CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT',
  100
);
// Kill switch: set to "true" to pause the Hugging Face captioner without a deploy.
export const CAPTION_HUGGINGFACE_PAUSED = process.env.CAPTION_HUGGINGFACE_PAUSED === 'true';
```

In `.env.example`, append:

```
# Optional, image captioner. Models default to "gpt-5-nano" and "Qwen/Qwen2.5-VL-7B-Instruct".
# The Hugging Face captioner is billed per request through Hugging Face's router (free accounts
# have no included credits), so it has a per-IP cap, a site-wide cap and a kill switch.
OPENAI_CAPTION_MODEL=
HUGGINGFACE_CAPTION_MODEL=

# Optional, per-IP daily caps. Default to 15 and 10.
CAPTION_OPENAI_DAILY_LIMIT=
CAPTION_HUGGINGFACE_DAILY_LIMIT=

# Optional, site-wide daily cap on Hugging Face captions across all visitors. Defaults to 100.
CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT=

# Optional, set to "true" to pause the Hugging Face captioner (the panel shows "paused").
CAPTION_HUGGINGFACE_PAUSED=
```

- [ ] **Step 10: Checkpoint (no commit)**

Run: `npx prettier --write src/lib/caption src/lib/consts.ts .env.example && npx eslint src/lib --max-warnings=0 && npm run type-check && git status --short`
Expected: no lint or type errors; `git status` lists only the new/modified files above (plus the docs). Do not commit.

---

### Task 2: Server providers (OpenAI vision, Hugging Face router)

**Files:**

- Create: `src/lib/caption/providers.server.ts`, `src/lib/caption/providers.server.test.ts`

**Interfaces:**

- Consumes: `ValidatedImage` (Task 1), `CaptionStyle` and `CAPTION_STYLE_PROMPT` (Task 1), `OPENAI_CAPTION_MODEL`, `HUGGINGFACE_CAPTION_MODEL` (Task 1).
- Produces: `class UpstreamRateLimitError extends Error`, `class UpstreamUnavailableError extends Error`, `captionWithOpenAI(image: ValidatedImage, style: CaptionStyle): Promise<string>`, `captionWithHuggingFace(image: ValidatedImage, style: CaptionStyle): Promise<string>`. Both return the trimmed caption (possibly `''`; the route treats that as a failure).

- [ ] **Step 1: Write the failing test**

`src/lib/caption/providers.server.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/lib/caption/providers.server.test.ts`
Expected: FAIL — cannot find module `./providers.server`.

- [ ] **Step 3: Implement `providers.server.ts`**

```ts
import 'server-only';
import OpenAI from 'openai';
import { HUGGINGFACE_CAPTION_MODEL, OPENAI_CAPTION_MODEL } from '@/lib/consts';
import { CAPTION_STYLE_PROMPT, type CaptionStyle } from './styles';
import type { ValidatedImage } from './validate-image';

export class UpstreamRateLimitError extends Error {}
export class UpstreamUnavailableError extends Error {}

const HUGGINGFACE_ROUTER_URL = 'https://router.huggingface.co/v1';
const HUGGINGFACE_MAX_TOKENS = 120;

function toDataUrl({ bytes, mime }: ValidatedImage) {
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}

export async function captionWithOpenAI(image: ValidatedImage, style: CaptionStyle) {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });
  const response = await openai.responses.create({
    model: OPENAI_CAPTION_MODEL,
    input: [
      {
        role: 'user',
        content: [
          { type: 'input_text', text: CAPTION_STYLE_PROMPT[style] },
          { type: 'input_image', image_url: toDataUrl(image), detail: 'low' },
        ],
      },
    ],
  });

  return response.output_text.trim();
}

export async function captionWithHuggingFace(image: ValidatedImage, style: CaptionStyle) {
  const apiKey = process.env.HUGGINGFACE_API_KEY;
  // Never construct the client without a key: the SDK would fall back to
  // OPENAI_API_KEY and send that credential to Hugging Face.
  if (!apiKey) {
    throw new UpstreamUnavailableError('The Hugging Face captioner is not configured.');
  }

  const client = new OpenAI({ apiKey, baseURL: HUGGINGFACE_ROUTER_URL });

  try {
    const response = await client.chat.completions.create({
      model: HUGGINGFACE_CAPTION_MODEL,
      max_tokens: HUGGINGFACE_MAX_TOKENS,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: CAPTION_STYLE_PROMPT[style] },
            { type: 'image_url', image_url: { url: toDataUrl(image) } },
          ],
        },
      ],
    });

    // Real cost per caption is measured from this log (see Task 11).
    console.info('[caption] huggingface usage', HUGGINGFACE_CAPTION_MODEL, response.usage);

    return response.choices[0]?.message?.content?.trim() ?? '';
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      if (err.status === 429) {
        throw new UpstreamRateLimitError(
          'Hugging Face is rate-limiting requests right now. Try again in a bit, or use another panel.'
        );
      }
      if (err.status === 402 || err.status === 502 || err.status === 503) {
        throw new UpstreamUnavailableError(
          'The Hugging Face captioner is unavailable right now. Try another panel.'
        );
      }
    }
    throw err;
  }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/lib/caption/providers.server.test.ts`
Expected: PASS (9 tests). If `npm run type-check` later rejects the `input_image` or `image_url` shapes, open `node_modules/openai/resources/responses/responses.d.ts` / `chat/completions` types and match the SDK's exact property names; the tests assert the wire shape, so keep them green.

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write src/lib/caption && npx eslint src/lib/caption --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit.

---

### Task 3: `POST /api/caption` route

**Files:**

- Create: `src/app/api/caption/route.ts`, `src/app/api/caption/route.test.ts`

**Interfaces:**

- Consumes: `parseCaptionStyle` (Task 1), `validateImage` (Task 1), all `CAPTION_*` consts (Task 1), `captionWithOpenAI` / `captionWithHuggingFace` / `UpstreamRateLimitError` / `UpstreamUnavailableError` (Task 2), `checkRateLimit({ ipAddress, endpoint, limit })` and `getClientIp(req)` from `@/lib/rate-limit`.
- Produces: `POST(req: Request): Promise<Response>`. Success body `{ caption: string; remaining: number; limit: number }`. Error body `{ error: string; remaining?: number; limit?: number }` (`remaining` and `limit` present once the provider is known and valid: every error after provider validation).

- [ ] **Step 1: Write the failing route test**

`src/app/api/caption/route.test.ts`:

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { checkRateLimit, providers, consts, state } = vi.hoisted(() => {
  const state = { paused: false };
  return {
    checkRateLimit: vi.fn(),
    providers: { openai: vi.fn(), huggingface: vi.fn() },
    state,
    consts: {
      CAPTION_OPENAI_DAILY_LIMIT: 15,
      CAPTION_HUGGINGFACE_DAILY_LIMIT: 10,
      CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT: 100,
      // A getter, so tests can flip the kill switch after the route module has loaded.
      get CAPTION_HUGGINGFACE_PAUSED() {
        return state.paused;
      },
    },
  };
});

vi.mock('@/lib/consts', () => consts);
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit, getClientIp: () => '1.2.3.4' }));
vi.mock('@/lib/caption/providers.server', () => {
  class UpstreamRateLimitError extends Error {}
  class UpstreamUnavailableError extends Error {}
  return {
    UpstreamRateLimitError,
    UpstreamUnavailableError,
    captionWithOpenAI: providers.openai,
    captionWithHuggingFace: providers.huggingface,
  };
});

import { UpstreamRateLimitError, UpstreamUnavailableError } from '@/lib/caption/providers.server';
import { POST } from './route';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function postRequest(fields: Record<string, string | Blob | undefined>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(key, value);
  }
  return new Request('http://localhost/api/caption', { method: 'POST', body: form });
}

const jpeg = () => new File([JPEG], 'a.jpg', { type: 'image/jpeg' });

describe('POST /api/caption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.paused = false;
    checkRateLimit.mockResolvedValue({ allowed: true, count: 3 });
    providers.openai.mockResolvedValue('An openai caption.');
    providers.huggingface.mockResolvedValue('A hugging face caption.');
  });

  it('rejects an unknown provider without touching the limiter', async () => {
    const res = await POST(postRequest({ provider: 'bogus', image: jpeg() }));
    expect(res.status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('rejects a body that is not a form upload', async () => {
    const res = await POST(
      new Request('http://localhost/api/caption', { method: 'POST', body: '{"provider":"openai"}' })
    );
    expect(res.status).toBe(400);
  });

  it('rejects an unknown style', async () => {
    const res = await POST(postRequest({ provider: 'openai', style: 'rude', image: jpeg() }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Unknown style.');
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('validates the image before spending any quota', async () => {
    const spoofed = new File([new TextEncoder().encode('<html>')], 'x.jpg', { type: 'image/jpeg' });
    const res = await POST(postRequest({ provider: 'openai', image: spoofed }));
    expect(res.status).toBe(415);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it('captions with OpenAI, counting against the openai key, and reports what is left', async () => {
    const res = await POST(postRequest({ provider: 'openai', style: 'social', image: jpeg() }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ caption: 'An openai caption.', remaining: 12, limit: 15 });
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith({
      ipAddress: '1.2.3.4',
      endpoint: 'caption-openai',
      limit: 15,
    });
    expect(providers.openai).toHaveBeenCalledWith(
      expect.objectContaining({ mime: 'image/jpeg' }),
      'social'
    );
  });

  it('defaults the style when none is sent', async () => {
    await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(providers.openai).toHaveBeenCalledWith(expect.anything(), 'descriptive');
  });

  it('counts Hugging Face against the per-IP key and the global key', async () => {
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      caption: 'A hugging face caption.',
      remaining: 7,
      limit: 10,
    });
    expect(checkRateLimit).toHaveBeenNthCalledWith(1, {
      ipAddress: '1.2.3.4',
      endpoint: 'caption-huggingface',
      limit: 10,
    });
    expect(checkRateLimit).toHaveBeenNthCalledWith(2, {
      ipAddress: 'global',
      endpoint: 'caption-huggingface-global',
      limit: 100,
    });
  });

  it('returns 429 with remaining 0 when the per-IP limit is hit, and calls no provider', async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, count: 16 });
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ remaining: 0, limit: 15 });
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it('returns 429 when the shared Hugging Face budget is spent, and calls no provider', async () => {
    checkRateLimit
      .mockResolvedValueOnce({ allowed: true, count: 1 })
      .mockResolvedValueOnce({ allowed: false, count: 101 });
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/shared/i);
    expect(providers.huggingface).not.toHaveBeenCalled();
  });

  it('does not touch the global counter for OpenAI', async () => {
    await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(checkRateLimit).not.toHaveBeenCalledWith(
      expect.objectContaining({ ipAddress: 'global' })
    );
  });

  it('answers 503 and spends nothing when Hugging Face is paused', async () => {
    state.paused = true;
    const res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));

    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ remaining: 0, limit: 10 });
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(providers.huggingface).not.toHaveBeenCalled();
  });

  it('keeps OpenAI available while Hugging Face is paused', async () => {
    state.paused = true;
    const res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(200);
  });

  it('maps an upstream rate limit to 429 and an unavailable upstream to 503', async () => {
    providers.huggingface.mockRejectedValueOnce(new UpstreamRateLimitError('slow down'));
    let res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe('slow down');

    providers.huggingface.mockRejectedValueOnce(new UpstreamUnavailableError('down'));
    res = await POST(postRequest({ provider: 'huggingface', image: jpeg() }));
    expect(res.status).toBe(503);
  });

  it('answers 502 for unexpected provider errors and for an empty caption', async () => {
    providers.openai.mockRejectedValueOnce(new Error('boom'));
    let res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(502);

    providers.openai.mockResolvedValueOnce('');
    res = await POST(postRequest({ provider: 'openai', image: jpeg() }));
    expect(res.status).toBe(502);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/app/api/caption/route.test.ts`
Expected: FAIL — cannot find module `./route`.

- [ ] **Step 3: Implement the route**

`src/app/api/caption/route.ts`:

```ts
import { NextResponse } from 'next/server';
import {
  CAPTION_HUGGINGFACE_DAILY_LIMIT,
  CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT,
  CAPTION_HUGGINGFACE_PAUSED,
  CAPTION_OPENAI_DAILY_LIMIT,
} from '@/lib/consts';
import { parseCaptionStyle } from '@/lib/caption/styles';
import { validateImage } from '@/lib/caption/validate-image';
import {
  UpstreamRateLimitError,
  UpstreamUnavailableError,
  captionWithHuggingFace,
  captionWithOpenAI,
} from '@/lib/caption/providers.server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const PROVIDER_LABEL = { openai: 'OpenAI', huggingface: 'Hugging Face' } as const;

function fail(status: number, error: string, usage?: { remaining: number; limit: number }) {
  return NextResponse.json({ error, ...usage }, { status });
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, 'Expected a multipart form upload.');
  }

  const provider = form.get('provider');
  if (provider !== 'openai' && provider !== 'huggingface') {
    return fail(400, 'Unknown provider.');
  }

  const limit =
    provider === 'openai' ? CAPTION_OPENAI_DAILY_LIMIT : CAPTION_HUGGINGFACE_DAILY_LIMIT;

  if (provider === 'huggingface' && CAPTION_HUGGINGFACE_PAUSED) {
    return fail(503, 'The Hugging Face captioner is paused right now.', { remaining: 0, limit });
  }

  const style = parseCaptionStyle(form.get('style'));
  if (!style) return fail(400, 'Unknown style.', { remaining: limit, limit });

  const validated = await validateImage(form.get('image'));
  if (!validated.ok) return fail(validated.status, validated.error, { remaining: limit, limit });

  // Limits come after validation, so a bad request never spends quota.
  const { allowed, count } = await checkRateLimit({
    ipAddress: getClientIp(req),
    endpoint: `caption-${provider}`,
    limit,
  });
  const remaining = Math.max(limit - count, 0);

  if (!allowed) {
    return fail(
      429,
      `Daily ${PROVIDER_LABEL[provider]} caption limit reached (${limit}/day). Try again tomorrow.`,
      { remaining: 0, limit }
    );
  }

  if (provider === 'huggingface') {
    const shared = await checkRateLimit({
      ipAddress: 'global',
      endpoint: 'caption-huggingface-global',
      limit: CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT,
    });
    if (!shared.allowed) {
      return fail(
        429,
        "The demo's shared Hugging Face budget for today is used up. Try another panel, or come back tomorrow.",
        { remaining: 0, limit }
      );
    }
  }

  try {
    const caption =
      provider === 'openai'
        ? await captionWithOpenAI(validated.image, style)
        : await captionWithHuggingFace(validated.image, style);

    if (!caption) return fail(502, 'The model returned no caption.', { remaining, limit });

    return NextResponse.json({ caption, remaining, limit });
  } catch (err) {
    console.error('Caption error:', err);

    if (err instanceof UpstreamRateLimitError) return fail(429, err.message, { remaining, limit });
    if (err instanceof UpstreamUnavailableError)
      return fail(503, err.message, { remaining, limit });
    return fail(502, 'Failed to generate a caption.', { remaining, limit });
  }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/app/api/caption/route.test.ts`
Expected: PASS (14 tests). If the two kill-switch tests don't see `state.paused` change, the mock module is snapshotting the getter: replace `vi.mock('@/lib/consts', () => consts)` with a factory that spreads `consts` lazily, or have the test call `vi.resetModules()` and re-import `./route` after setting `state.paused`. Before finishing, skim `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (the `formData()` section) to confirm nothing in this Next version changes how multipart bodies are read in route handlers.

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write src/app/api/caption && npx eslint src/app/api/caption --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit.

---

### Task 4: `useProviderRun` hook

**Files:**

- Create: `src/lib/use-provider-run.ts`, `src/lib/use-provider-run.test.ts`

**Interfaces:**

- Produces:
  - `type RunStatus = 'idle' | 'loading' | 'done' | 'error'`
  - `type RunOutcome<T> = { ok: true; result: T; remaining?: number | null } | { ok: false; error: string; remaining?: number | null }`
  - `type RunState<T> = { status: RunStatus; result: T | null; error: string; remaining: number | null; durationMs: number | null }`
  - `type ProviderRun<T> = RunState<T> & { run: () => Promise<void>; reset: () => void }`
  - `useProviderRun<T>(execute: () => Promise<RunOutcome<T>>): ProviderRun<T>`
- Behavior: `run()` while a run is in flight is ignored; a thrown `execute` becomes `{ ok: false, error: 'Network error.' }`; `remaining` keeps its last known value when an outcome omits it; `reset()` clears result/error/status/duration, keeps `remaining`, and makes any in-flight result be discarded.

- [ ] **Step 1: Write the failing test**

`src/lib/use-provider-run.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/lib/use-provider-run.test.ts`
Expected: FAIL — cannot find module `./use-provider-run`.

- [ ] **Step 3: Implement the hook**

`src/lib/use-provider-run.ts`:

```ts
import { useCallback, useRef, useState } from 'react';

export type RunStatus = 'idle' | 'loading' | 'done' | 'error';

export type RunOutcome<T> =
  | { ok: true; result: T; remaining?: number | null }
  | { ok: false; error: string; remaining?: number | null };

export type RunState<T> = {
  status: RunStatus;
  result: T | null;
  error: string;
  remaining: number | null;
  durationMs: number | null;
};

export type ProviderRun<T> = RunState<T> & {
  run: () => Promise<void>;
  reset: () => void;
};

function initialState<T>(remaining: number | null = null): RunState<T> {
  return { status: 'idle', result: null, error: '', remaining, durationMs: null };
}

/**
 * One independent "run this provider" state machine. Each panel owns its own
 * instance, so panels run in parallel without blocking or cancelling each other.
 */
export function useProviderRun<T>(execute: () => Promise<RunOutcome<T>>): ProviderRun<T> {
  const [state, setState] = useState<RunState<T>>(() => initialState<T>());
  const inFlight = useRef(false);
  const generation = useRef(0);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const mine = ++generation.current;
    const started = performance.now();
    setState((prev) => ({ ...prev, status: 'loading', result: null, error: '', durationMs: null }));

    let outcome: RunOutcome<T>;
    try {
      outcome = await execute();
    } catch {
      outcome = { ok: false, error: 'Network error.' };
    }

    // reset() ran while we were waiting (e.g. a new image was chosen): drop this result.
    if (mine !== generation.current) return;
    inFlight.current = false;

    const durationMs = Math.round(performance.now() - started);
    setState((prev) => {
      const remaining = outcome.remaining === undefined ? prev.remaining : outcome.remaining;
      return outcome.ok
        ? { status: 'done', result: outcome.result, error: '', remaining, durationMs }
        : { status: 'error', result: null, error: outcome.error, remaining, durationMs };
    });
  }, [execute]);

  const reset = useCallback(() => {
    generation.current++;
    inFlight.current = false;
    setState((prev) => initialState<T>(prev.remaining));
  }, []);

  return { ...state, run, reset };
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/lib/use-provider-run.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write src/lib/use-provider-run.ts src/lib/use-provider-run.test.ts && npx eslint src/lib --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. If the React lint rules object to the ref writes inside the callbacks, keep them in callbacks (not render) and report any remaining rule by name before changing structure. Do not commit.

---

### Task 5: `ProviderPanel` component, tests and stories

**Files:**

- Create: `src/components/ProviderPanel.tsx`, `src/components/ProviderPanel.test.tsx`, `src/components/ProviderPanel.stories.tsx`

**Interfaces:**

- Consumes: `RunStatus` (Task 4).
- Produces: default export `ProviderPanel(props: ProviderPanelProps)` and `type ProviderLimit = { remaining: number | null; total: number }`. Props: `title: string`, `description: string`, `runLabel: string`, `busyLabel?: string` (default `'Working…'`), `status: RunStatus`, `onRun: () => void`, `disabled?: boolean`, `disabledReason?: string`, `limit?: ProviderLimit | null`, `error?: string`, `durationMs?: number | null`, `setup?: ReactNode` (replaces the Run button), `children?: ReactNode` (the result, shown when `status === 'done'`).

- [ ] **Step 1: Write the failing test**

`src/components/ProviderPanel.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ProviderPanel from './ProviderPanel';

const base = {
  title: 'OpenAI',
  description: 'Server · OpenAI vision',
  runLabel: 'Caption with OpenAI',
  status: 'idle' as const,
  onRun: () => {},
};

describe('ProviderPanel', () => {
  it('shows the title, description and a run button', () => {
    render(<ProviderPanel {...base} />);
    expect(screen.getByRole('heading', { name: 'OpenAI' })).toBeInTheDocument();
    expect(screen.getByText('Server · OpenAI vision')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeEnabled();
  });

  it('calls onRun when the button is clicked', () => {
    const onRun = vi.fn();
    render(<ProviderPanel {...base} onRun={onRun} />);
    fireEvent.click(screen.getByRole('button', { name: 'Caption with OpenAI' }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('disables the button and shows the busy label while loading', () => {
    render(<ProviderPanel {...base} status="loading" busyLabel="Captioning…" />);
    expect(screen.getByRole('button', { name: 'Captioning…' })).toBeDisabled();
  });

  it('renders the result only when done, with the duration', () => {
    const { rerender } = render(
      <ProviderPanel {...base} status="idle">
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.queryByText('a caption')).not.toBeInTheDocument();

    rerender(
      <ProviderPanel {...base} status="done" durationMs={1234}>
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.getByText('a caption')).toBeInTheDocument();
    expect(screen.getByText('Took 1.2 s')).toBeInTheDocument();
  });

  it('shows the error message', () => {
    render(<ProviderPanel {...base} status="error" error="Daily limit reached" />);
    expect(screen.getByText('Daily limit reached')).toBeInTheDocument();
  });

  it('announces results in a polite live region', () => {
    render(
      <ProviderPanel {...base} status="done">
        <p>a caption</p>
      </ProviderPanel>
    );
    expect(screen.getByText('a caption').closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('shows the daily total before the first run, then what is left', () => {
    const { rerender } = render(<ProviderPanel {...base} limit={{ remaining: null, total: 15 }} />);
    expect(screen.getByText('15 per day')).toBeInTheDocument();

    rerender(<ProviderPanel {...base} limit={{ remaining: 12, total: 15 }} />);
    expect(screen.getByText('12 of 15 left today')).toBeInTheDocument();
  });

  it('disables the button and says why when the daily limit is used up', () => {
    render(<ProviderPanel {...base} limit={{ remaining: 0, total: 15 }} />);
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeDisabled();
    expect(screen.getByText('Daily limit reached. Try again tomorrow.')).toBeInTheDocument();
  });

  it('disables the button with a reason when disabled', () => {
    render(<ProviderPanel {...base} disabled disabledReason="Choose an image first." />);
    expect(screen.getByRole('button', { name: 'Caption with OpenAI' })).toBeDisabled();
    expect(screen.getByText('Choose an image first.')).toBeInTheDocument();
  });

  it('replaces the run button with the setup slot', () => {
    render(<ProviderPanel {...base} setup={<button>Download model</button>} />);
    expect(screen.getByRole('button', { name: 'Download model' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Caption with OpenAI' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/components/ProviderPanel.test.tsx`
Expected: FAIL — cannot find module `./ProviderPanel`.

- [ ] **Step 3: Implement the component**

`src/components/ProviderPanel.tsx`:

```tsx
import type { ReactNode } from 'react';
import type { RunStatus } from '@/lib/use-provider-run';

export type ProviderLimit = { remaining: number | null; total: number };

type ProviderPanelProps = {
  title: string;
  description: string;
  runLabel: string;
  busyLabel?: string;
  status: RunStatus;
  onRun: () => void;
  disabled?: boolean;
  disabledReason?: string;
  limit?: ProviderLimit | null;
  error?: string;
  durationMs?: number | null;
  setup?: ReactNode;
  children?: ReactNode;
};

export default function ProviderPanel({
  title,
  description,
  runLabel,
  busyLabel = 'Working…',
  status,
  onRun,
  disabled = false,
  disabledReason,
  limit = null,
  error,
  durationMs = null,
  setup,
  children,
}: ProviderPanelProps) {
  const loading = status === 'loading';
  const exhausted = limit?.remaining === 0;
  const limitText = limit
    ? limit.remaining === null
      ? `${limit.total} per day`
      : `${limit.remaining} of ${limit.total} left today`
    : null;
  const note = exhausted
    ? 'Daily limit reached. Try again tomorrow.'
    : disabled
      ? disabledReason
      : null;

  return (
    <section
      aria-label={title}
      className="border-t-4 border-primary bg-card p-6 shadow-md text-card-foreground flex flex-col gap-4"
    >
      <div className="space-y-1">
        <h2 className="uppercase font-bold text-sm tracking-wider text-muted-foreground">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      {setup ?? (
        <div className="space-y-2">
          <button
            onClick={onRun}
            disabled={loading || disabled || exhausted}
            className="bg-primary text-primary-foreground px-6 py-2 rounded uppercase text-sm tracking-wide hover:opacity-90 transition inline-flex items-center gap-4 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading && <span className="waiting" aria-hidden="true" />}
            <span>{loading ? busyLabel : runLabel}</span>
          </button>
          {limitText && <p className="text-xs text-muted-foreground">{limitText}</p>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
      )}

      <div aria-live="polite" className="min-h-12">
        {status === 'error' && error ? <p className="text-sm text-destructive">{error}</p> : null}
        {status === 'done' ? (
          <div className="space-y-2">
            <div className="whitespace-pre-line leading-relaxed">{children}</div>
            {durationMs !== null && (
              <p className="text-xs text-muted-foreground">
                Took {(durationMs / 1000).toFixed(1)} s
              </p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
```

Before relying on `text-destructive`, grep `src/app/globals.css` for a destructive/error colour token; if absent, use the same token `SummaryTabs.tsx` uses for its error text (`grep -n "error" src/components/SummaryTabs.tsx`).

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/components/ProviderPanel.test.tsx`
Expected: PASS (10 tests).

- [ ] **Step 5: Add stories**

`src/components/ProviderPanel.stories.tsx`:

```tsx
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';
import ProviderPanel from './ProviderPanel';

const meta = {
  title: 'components/ProviderPanel',
  component: ProviderPanel,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  args: {
    title: 'OpenAI',
    description: 'Server · OpenAI vision',
    runLabel: 'Caption with OpenAI',
    status: 'idle',
    onRun: fn(),
    limit: { remaining: null, total: 15 },
  },
} satisfies Meta<typeof ProviderPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Loading: Story = {
  args: { status: 'loading', busyLabel: 'Captioning…' },
};

export const Done: Story = {
  args: {
    status: 'done',
    durationMs: 1840,
    limit: { remaining: 12, total: 15 },
    children: 'A golden retriever lying on a grey couch next to a window.',
  },
};

export const ErrorState: Story = {
  args: { status: 'error', error: 'Hugging Face is rate-limiting requests right now.' },
};

export const LimitReached: Story = {
  args: { limit: { remaining: 0, total: 15 } },
};

export const WithSetup: Story = {
  args: {
    title: 'On your device',
    description: 'Browser · small model, nothing leaves your device',
    setup: (
      <button className="border border-border px-4 py-2 rounded text-sm">Download model</button>
    ),
  },
};
```

Story tests run axe (`a11y.test = 'error'`) in the `storybook` project; run them in Task 11 with the rest of the suite.

- [ ] **Step 6: Checkpoint (no commit)**

Run: `npx prettier --write src/components/ProviderPanel* && npx eslint src/components --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit.

---

### Task 6: Client helpers (downscale and upload)

**Files:**

- Create: `src/lib/caption/client.ts`, `src/lib/caption/client.test.ts`

**Interfaces:**

- Consumes: `RunOutcome` (Task 4), `CaptionStyle` (Task 1).
- Produces: `type CaptionProvider = 'openai' | 'huggingface'`, `MAX_UPLOAD_EDGE = 1024`, `computeTargetSize(width: number, height: number, maxEdge?: number): { width: number; height: number }`, `class UnreadableImageError extends Error`, `downscaleImage(file: File): Promise<Blob>` (JPEG, rejects with `UnreadableImageError`), `postCaption(provider: CaptionProvider, image: Blob, style: CaptionStyle): Promise<RunOutcome<string>>` (throws only on network failure; the hook turns that into "Network error.").

- [ ] **Step 1: Write the failing test**

`src/lib/caption/client.test.ts`:

```ts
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/lib/caption/client.test.ts`
Expected: FAIL — cannot find module `./client`.

- [ ] **Step 3: Implement `client.ts`**

```ts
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
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run --project '!storybook' src/lib/caption/client.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write src/lib/caption && npx eslint src/lib/caption --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit.

---

### Task 7: Local in-browser model (protocol, worker, client class, hook)

**Files:**

- Modify: `package.json` / `package-lock.json` (dependency)
- Create: `src/lib/caption/local-protocol.ts`, `src/lib/caption/local-protocol.test.ts`
- Create: `src/lib/caption/local-worker.ts`
- Create: `src/lib/caption/local-captioner-client.ts`, `src/lib/caption/use-local-captioner.ts`, `src/lib/caption/use-local-captioner.test.ts`

**Interfaces:**

- Consumes: `RunOutcome` (Task 4).
- Produces (`local-protocol.ts`): `LOCAL_MODEL_ID = 'Xenova/vit-gpt2-image-captioning'`, `LOCAL_MODEL_SIZE_MB = 246`, `LOCAL_MODEL_BYTES`, `type LocalDevice = 'webgpu' | 'wasm'`, `type LocalRequest = { type: 'load' } | { type: 'caption'; id: number; image: Blob }`, `type LocalResponse = { type: 'progress'; progress: number } | { type: 'ready'; device: LocalDevice } | { type: 'result'; id: number; caption: string } | { type: 'error'; id?: number; message: string }`, `aggregateProgress(files: Map<string, { loaded: number; total: number }>): number` (0 to 1).
- Produces (`local-captioner-client.ts`): `type ClientEvent = { type: 'progress'; progress: number } | { type: 'ready'; device: LocalDevice } | { type: 'error'; message: string }`, `class LocalCaptionerClient` with `constructor(listener: (event: ClientEvent) => void)`, `load(): void`, `caption(image: Blob): Promise<RunOutcome<string>>`, `dispose(): void`.
- Produces (`use-local-captioner.ts`): `type LocalPhase = 'unsupported' | 'not-downloaded' | 'downloading' | 'ready' | 'error'`, `useLocalCaptioner(): { phase: LocalPhase; progress: number; device: LocalDevice | null; error: string; download: () => void; caption: (image: Blob) => Promise<RunOutcome<string>> }`.

- [ ] **Step 1: Install the dependency and confirm its API**

Run: `npm install @huggingface/transformers@4.3.1`
Then confirm the surface used in Step 5 still matches this version:
`grep -n "progress_callback\|dtype\|allowLocalModels\|wasmPaths" node_modules/@huggingface/transformers/README.md | head -20` and
`grep -rln "jsdelivr" node_modules/@huggingface/transformers/dist/ | head -3`.
Expected: `pipeline('image-to-text', id, { dtype, device, progress_callback })`, `RawImage.fromBlob`, `env.allowLocalModels` exist. Note whether the ONNX runtime WASM is fetched from a CDN by default (the privacy follow-up in the spec depends on it). If any name differs in 4.3.1, adjust Step 5 accordingly and keep the protocol (Step 3) unchanged.

- [ ] **Step 2: Write the failing protocol test**

`src/lib/caption/local-protocol.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_BYTES, aggregateProgress } from './local-protocol';

describe('aggregateProgress', () => {
  it('is 0 before any file reports', () => {
    expect(aggregateProgress(new Map())).toBe(0);
  });

  it('measures against the expected model size while few files are known, so the bar does not jump', () => {
    const files = new Map([['encoder.onnx', { loaded: 1_000_000, total: 2_000_000 }]]);
    expect(aggregateProgress(files)).toBeCloseTo(1_000_000 / LOCAL_MODEL_BYTES, 6);
  });

  it('uses the real total once it exceeds the expected size', () => {
    const files = new Map([
      ['big.onnx', { loaded: LOCAL_MODEL_BYTES, total: LOCAL_MODEL_BYTES * 2 }],
    ]);
    expect(aggregateProgress(files)).toBeCloseTo(0.5, 6);
  });

  it('sums across files and never exceeds 1', () => {
    const files = new Map([
      ['a', { loaded: LOCAL_MODEL_BYTES, total: LOCAL_MODEL_BYTES }],
      ['b', { loaded: 10, total: 5 }],
    ]);
    expect(aggregateProgress(files)).toBeLessThanOrEqual(1);
  });
});
```

- [ ] **Step 3: Run it to verify it fails, then implement the protocol**

Run: `npx vitest run --project '!storybook' src/lib/caption/local-protocol.test.ts`
Expected: FAIL — cannot find module `./local-protocol`.

`src/lib/caption/local-protocol.ts`:

```ts
export const LOCAL_MODEL_ID = 'Xenova/vit-gpt2-image-captioning';
// Quantized: 87.5 MB encoder + 158.6 MB merged decoder, plus small config files.
export const LOCAL_MODEL_SIZE_MB = 246;
export const LOCAL_MODEL_BYTES = LOCAL_MODEL_SIZE_MB * 1_000_000;

export type LocalDevice = 'webgpu' | 'wasm';

export type LocalRequest = { type: 'load' } | { type: 'caption'; id: number; image: Blob };

export type LocalResponse =
  | { type: 'progress'; progress: number }
  | { type: 'ready'; device: LocalDevice }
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
```

Run again. Expected: PASS (4 tests).

- [ ] **Step 4: Write the failing client/hook test**

`src/lib/caption/use-local-captioner.test.ts`:

```ts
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

    act(() => latestWorker().emit({ type: 'ready', device: 'webgpu' }));
    expect(result.current).toMatchObject({ phase: 'ready', progress: 1, device: 'webgpu' });
  });

  it('resolves caption() with the matching result, even with two requests in flight', async () => {
    const { result } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'ready', device: 'wasm' }));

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
    act(() => latestWorker().emit({ type: 'ready', device: 'wasm' }));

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

  it('terminates the worker and cancels pending captions on unmount', async () => {
    const { result, unmount } = renderHook(() => useLocalCaptioner());
    act(() => result.current.download());
    act(() => latestWorker().emit({ type: 'ready', device: 'wasm' }));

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
```

- [ ] **Step 5: Run it to verify it fails, then implement the worker, client class and hook**

Run: `npx vitest run --project '!storybook' src/lib/caption/use-local-captioner.test.ts`
Expected: FAIL — cannot find module `./use-local-captioner`.

`src/lib/caption/local-worker.ts` (not unit-tested: it needs the real model; it is exercised in Task 11's manual check):

```ts
import { RawImage, env, pipeline } from '@huggingface/transformers';
import {
  LOCAL_MODEL_ID,
  aggregateProgress,
  type LocalDevice,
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
let device: LocalDevice = 'wasm';
const files = new Map<string, { loaded: number; total: number }>();

function post(message: LocalResponse) {
  scope.postMessage(message);
}

async function createCaptioner(target: LocalDevice) {
  const instance = await pipeline('image-to-text', LOCAL_MODEL_ID, {
    dtype: 'q8',
    device: target,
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
  return instance as unknown as Captioner;
}

async function load() {
  if (captioner) {
    post({ type: 'ready', device });
    return;
  }
  try {
    if ('gpu' in navigator) {
      try {
        captioner = await createCaptioner('webgpu');
        device = 'webgpu';
      } catch {
        // WebGPU present but unusable for this model: retry on WASM (files are cached by now).
        captioner = await createCaptioner('wasm');
        device = 'wasm';
      }
    } else {
      captioner = await createCaptioner('wasm');
      device = 'wasm';
    }
    post({ type: 'ready', device });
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
```

`src/lib/caption/local-captioner-client.ts`:

```ts
import type { RunOutcome } from '@/lib/use-provider-run';
import type { LocalDevice, LocalRequest, LocalResponse } from './local-protocol';

export type ClientEvent =
  | { type: 'progress'; progress: number }
  | { type: 'ready'; device: LocalDevice }
  | { type: 'error'; message: string };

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
        this.listener({ type: 'ready', device: message.device });
        break;
      case 'result':
        this.settle(message.id, { ok: true, result: message.caption });
        break;
      case 'error':
        if (message.id !== undefined)
          this.settle(message.id, { ok: false, error: message.message });
        else this.fail(message.message);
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
```

`src/lib/caption/use-local-captioner.ts`:

```ts
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { RunOutcome } from '@/lib/use-provider-run';
import { LocalCaptionerClient, type ClientEvent } from './local-captioner-client';
import type { LocalDevice } from './local-protocol';

export type LocalPhase = 'unsupported' | 'not-downloaded' | 'downloading' | 'ready' | 'error';

type LoadState = {
  phase: Exclude<LocalPhase, 'unsupported'>;
  progress: number;
  device: LocalDevice | null;
  error: string;
};

const INITIAL: LoadState = { phase: 'not-downloaded', progress: 0, device: null, error: '' };

const subscribe = () => () => {};
const isSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';

function reduce(prev: LoadState, event: ClientEvent): LoadState {
  switch (event.type) {
    case 'progress':
      return { ...prev, progress: event.progress };
    case 'ready':
      return { phase: 'ready', progress: 1, device: event.device, error: '' };
    case 'error':
      return { ...INITIAL, phase: 'error', error: event.message };
  }
}

export function useLocalCaptioner() {
  // Server and first client render agree on "supported"; the real answer applies right after.
  const supported = useSyncExternalStore(subscribe, isSupported, () => true);
  const [state, setState] = useState<LoadState>(INITIAL);
  const [client] = useState(
    () => new LocalCaptionerClient((event) => setState((prev) => reduce(prev, event)))
  );

  useEffect(() => () => client.dispose(), [client]);

  const download = useCallback(() => {
    setState({ ...INITIAL, phase: 'downloading' });
    client.load();
  }, [client]);

  const caption = useCallback(
    (image: Blob): Promise<RunOutcome<string>> => client.caption(image),
    [client]
  );

  return {
    phase: (supported ? state.phase : 'unsupported') as LocalPhase,
    progress: state.progress,
    device: state.device,
    error: state.error,
    download,
    caption,
  };
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run --project '!storybook' src/lib/caption/use-local-captioner.test.ts src/lib/caption/local-protocol.test.ts`
Expected: PASS (14 tests). If the first `download()` test fails on `options`, check that `new Worker(url, { type: 'module' })` is called with exactly that object.

- [ ] **Step 7: Checkpoint (no commit)**

Run: `npx prettier --write src/lib/caption && npx eslint src/lib/caption --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. The most likely type-check failures are in `local-worker.ts` (the library's overloaded `pipeline` signature or the `progress_callback` parameter type): adapt the casts to the installed declarations in `node_modules/@huggingface/transformers/types/`, keeping `Captioner` as the worker's own narrow type. Do not commit.

---

### Task 8: Page UI (`LocalCaptionPanel`, `ImageCaptioner`, `/image-caption`)

**Files:**

- Create: `src/components/caption/LocalCaptionPanel.tsx`
- Create: `src/components/caption/ImageCaptioner.tsx`, `src/components/caption/ImageCaptioner.test.tsx`
- Create: `src/app/image-caption/page.tsx`

**Interfaces:**

- Consumes: `ProviderPanel` / `ProviderLimit` (Task 5), `useProviderRun` / `ProviderRun` (Task 4), `downscaleImage` / `postCaption` / `UnreadableImageError` (Task 6), `useLocalCaptioner` / `LocalPhase` (Task 7), `LOCAL_MODEL_SIZE_MB` (Task 7), `CAPTION_STYLES` / `CAPTION_STYLE_LABEL` / `DEFAULT_CAPTION_STYLE` / `CaptionStyle` (Task 1), `ConsentGate`, and the `CAPTION_*` consts (Task 1, server page only).
- Produces: `LocalCaptionPanel(props: { captioner: ReturnType<typeof useLocalCaptioner>; run: ProviderRun<string>; hasImage: boolean })`; `ImageCaptioner(props: { limits: { openai: number; huggingface: number }; huggingfacePaused: boolean })`; the route `/image-caption`.

- [ ] **Step 1: Write the failing `ImageCaptioner` test**

`src/components/caption/ImageCaptioner.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const { downscaleImage, postCaption, local } = vi.hoisted(() => ({
  downscaleImage: vi.fn(),
  postCaption: vi.fn(),
  local: {
    phase: 'not-downloaded' as const,
    progress: 0,
    device: null,
    error: '',
    download: vi.fn(),
    caption: vi.fn(),
  },
}));

vi.mock('@/lib/caption/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/caption/client')>()),
  downscaleImage,
  postCaption,
}));
vi.mock('@/lib/caption/use-local-captioner', () => ({ useLocalCaptioner: () => local }));

import { UnreadableImageError } from '@/lib/caption/client';
import ImageCaptioner from './ImageCaptioner';

const limits = { openai: 15, huggingface: 10 };
const pick = (name = 'a.jpg') =>
  fireEvent.change(screen.getByLabelText(/choose an image/i), {
    target: { files: [new File(['x'], name, { type: 'image/jpeg' })] },
  });
const openaiButton = () => screen.getByRole('button', { name: /caption with openai/i });
const hfButton = () => screen.getByRole('button', { name: /caption with hugging face/i });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  downscaleImage.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
});

describe('ImageCaptioner', () => {
  it('keeps the server run buttons disabled until an image is chosen', async () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    expect(openaiButton()).toBeDisabled();
    expect(hfButton()).toBeDisabled();

    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());
    expect(hfButton()).toBeEnabled();
  });

  it('captions with OpenAI using the shared downscaled image and chosen style', async () => {
    postCaption.mockResolvedValue({ ok: true, result: 'A dog on a couch.', remaining: 14 });
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.change(screen.getByLabelText(/caption style/i), { target: { value: 'social' } });
    fireEvent.click(openaiButton());

    expect(await screen.findByText('A dog on a couch.')).toBeInTheDocument();
    expect(postCaption).toHaveBeenCalledWith('openai', expect.any(Blob), 'social');
    expect(screen.getByText('14 of 15 left today')).toBeInTheDocument();
  });

  it('runs the panels independently: one failing does not affect another', async () => {
    postCaption.mockImplementation(async (provider: string) =>
      provider === 'openai'
        ? { ok: true, result: 'openai caption', remaining: 14 }
        : { ok: false, error: 'Hugging Face is rate-limiting requests right now.', remaining: 9 }
    );
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.click(openaiButton());
    fireEvent.click(hfButton());

    expect(await screen.findByText('openai caption')).toBeInTheDocument();
    expect(await screen.findByText(/rate-limiting requests/)).toBeInTheDocument();
    expect(screen.getByText('9 of 10 left today')).toBeInTheDocument();
  });

  it('clears every panel when a new image is chosen, and ignores a stale in-flight caption', async () => {
    const stale = deferred<{ ok: true; result: string; remaining: number }>();
    postCaption
      .mockResolvedValueOnce({ ok: true, result: 'caption for image one', remaining: 14 })
      .mockReturnValueOnce(stale.promise);
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick('one.jpg');
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.click(openaiButton());
    expect(await screen.findByText('caption for image one')).toBeInTheDocument();

    fireEvent.click(hfButton()); // still in flight...
    pick('two.jpg'); // ...when the visitor picks another image
    await waitFor(() =>
      expect(screen.queryByText('caption for image one')).not.toBeInTheDocument()
    );

    stale.resolve({ ok: true, result: 'stale caption for image one', remaining: 9 });
    await Promise.resolve();
    expect(screen.queryByText('stale caption for image one')).not.toBeInTheDocument();
  });

  it('shows a clear message when the browser cannot read the image (e.g. HEIC)', async () => {
    downscaleImage.mockRejectedValue(
      new UnreadableImageError("Your browser can't read this image.")
    );
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick('photo.heic');

    expect(await screen.findByText(/can't read this image/i)).toBeInTheDocument();
    expect(openaiButton()).toBeDisabled();
  });

  it('disables the Hugging Face panel and explains why when it is paused', async () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    expect(hfButton()).toBeDisabled();
    expect(screen.getByText(/paused/i)).toBeInTheDocument();
  });

  it('offers the local model as an explicit download with an honest explanation', () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    expect(screen.getByRole('button', { name: /download model/i })).toBeInTheDocument();
    expect(screen.getByText(/246 MB/)).toBeInTheDocument();
    expect(screen.getByText(/never leaves this device/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run --project '!storybook' src/components/caption/ImageCaptioner.test.tsx`
Expected: FAIL — cannot find module `./ImageCaptioner`.

- [ ] **Step 3: Implement `LocalCaptionPanel`**

`src/components/caption/LocalCaptionPanel.tsx`:

```tsx
import ProviderPanel from '@/components/ProviderPanel';
import type { useLocalCaptioner } from '@/lib/caption/use-local-captioner';
import { LOCAL_MODEL_SIZE_MB } from '@/lib/caption/local-protocol';
import type { ProviderRun } from '@/lib/use-provider-run';

type Props = {
  captioner: ReturnType<typeof useLocalCaptioner>;
  run: ProviderRun<string>;
  hasImage: boolean;
};

export default function LocalCaptionPanel({ captioner, run, hasImage }: Props) {
  const { phase, progress, device, error, download } = captioner;
  const percent = Math.round(progress * 100);

  const setup =
    phase === 'ready' ? undefined : (
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground leading-relaxed">
          This runs a small AI model entirely in your browser. Downloading it fetches about{' '}
          {LOCAL_MODEL_SIZE_MB} MB once and your browser keeps it for next time. Your image never
          leaves this device for this panel.
        </p>

        {phase === 'unsupported' && (
          <p className="text-destructive">
            This browser can&apos;t run the on-device model (it needs Web Workers and WebAssembly).
          </p>
        )}
        {phase === 'error' && <p className="text-destructive">{error}</p>}

        {phase === 'downloading' ? (
          <div className="space-y-1">
            <progress
              value={percent}
              max={100}
              aria-label="Model download progress"
              className="w-full accent-primary"
            />
            <p className="text-xs text-muted-foreground">Downloading… {percent}%</p>
          </div>
        ) : (
          <button
            onClick={download}
            disabled={phase === 'unsupported'}
            className="border border-border text-foreground px-4 py-2 rounded uppercase text-xs tracking-wide hover:bg-muted transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {phase === 'error' ? 'Try again' : `Download model (${LOCAL_MODEL_SIZE_MB} MB)`}
          </button>
        )}
      </div>
    );

  return (
    <ProviderPanel
      title="On your device"
      description={
        phase === 'ready' && device
          ? `Browser · ${device === 'webgpu' ? 'WebGPU' : 'WebAssembly'} · nothing is uploaded`
          : 'Browser · small model · nothing is uploaded'
      }
      runLabel="Caption on this device"
      busyLabel="Captioning…"
      status={run.status}
      onRun={run.run}
      disabled={!hasImage}
      disabledReason="Choose an image first."
      error={run.error}
      durationMs={run.durationMs}
      setup={setup}
    >
      {run.result}
    </ProviderPanel>
  );
}
```

Use the same error colour token you settled on in Task 5 (replace `text-destructive` if it differed).

- [ ] **Step 4: Implement `ImageCaptioner`**

`src/components/caption/ImageCaptioner.tsx`:

```tsx
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ProviderPanel from '@/components/ProviderPanel';
import LocalCaptionPanel from '@/components/caption/LocalCaptionPanel';
import { downscaleImage, postCaption } from '@/lib/caption/client';
import {
  CAPTION_STYLES,
  CAPTION_STYLE_LABEL,
  DEFAULT_CAPTION_STYLE,
  type CaptionStyle,
} from '@/lib/caption/styles';
import { useLocalCaptioner } from '@/lib/caption/use-local-captioner';
import { useProviderRun } from '@/lib/use-provider-run';

type Props = {
  limits: { openai: number; huggingface: number };
  huggingfacePaused: boolean;
};

const NO_IMAGE = { ok: false, error: 'Choose an image first.' } as const;

export default function ImageCaptioner({ limits, huggingfacePaused }: Props) {
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [prepError, setPrepError] = useState('');
  const [style, setStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [dragging, setDragging] = useState(false);
  const selection = useRef(0);

  const local = useLocalCaptioner();
  const { caption: captionLocally } = local;

  const openai = useProviderRun<string>(
    useCallback(
      async () => (image ? postCaption('openai', image, style) : NO_IMAGE),
      [image, style]
    )
  );
  const huggingface = useProviderRun<string>(
    useCallback(
      async () => (image ? postCaption('huggingface', image, style) : NO_IMAGE),
      [image, style]
    )
  );
  const onDevice = useProviderRun<string>(
    useCallback(async () => (image ? captionLocally(image) : NO_IMAGE), [image, captionLocally])
  );

  // Revokes the previous preview URL when it changes, and the last one on unmount.
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  async function selectFile(file: File | undefined) {
    if (!file) return;
    const mine = ++selection.current;

    // A new image invalidates every panel, including requests still in flight.
    openai.reset();
    huggingface.reset();
    onDevice.reset();
    setPrepError('');
    setImage(null);
    setPreview(null);

    try {
      const blob = await downscaleImage(file);
      if (mine !== selection.current) return;
      setImage(blob);
      setPreview(URL.createObjectURL(blob));
    } catch (err) {
      if (mine !== selection.current) return;
      setPrepError(err instanceof Error ? err.message : 'This image could not be read.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 md:grid-cols-[2fr_1fr] items-start">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void selectFile(e.dataTransfer.files[0]);
          }}
          className={`flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 border-2 border-dashed p-6 text-center transition focus-within:ring-2 focus-within:ring-ring ${
            dragging ? 'border-primary bg-muted' : 'border-border bg-card'
          }`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not optimizable
            <img src={preview} alt="Selected image preview" className="max-h-64 object-contain" />
          ) : (
            <span className="text-muted-foreground">
              Drop an image here, or click to choose one
            </span>
          )}
          <span className="text-sm font-medium">Choose an image</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              void selectFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>

        <div className="space-y-2">
          <label htmlFor="caption-style" className="block text-sm font-medium">
            Caption style
          </label>
          <select
            id="caption-style"
            value={style}
            onChange={(e) => setStyle(e.target.value as CaptionStyle)}
            className="w-full border border-border bg-background px-3 py-2 rounded"
          >
            {CAPTION_STYLES.map((value) => (
              <option key={value} value={value}>
                {CAPTION_STYLE_LABEL[value]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Applies to the OpenAI and Hugging Face panels. Images are shrunk to 1024px, processed in
            memory and never stored.
          </p>
        </div>
      </div>

      {prepError && (
        <p role="alert" className="text-sm text-destructive">
          {prepError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <ProviderPanel
          title="OpenAI"
          description="Server · OpenAI vision model"
          runLabel="Caption with OpenAI"
          busyLabel="Captioning…"
          status={openai.status}
          onRun={openai.run}
          disabled={!image}
          disabledReason="Choose an image first."
          limit={{ remaining: openai.remaining, total: limits.openai }}
          error={openai.error}
          durationMs={openai.durationMs}
        >
          {openai.result}
        </ProviderPanel>

        <ProviderPanel
          title="Hugging Face"
          description="Server · open-weights vision model via Hugging Face"
          runLabel="Caption with Hugging Face"
          busyLabel="Captioning…"
          status={huggingface.status}
          onRun={huggingface.run}
          disabled={!image || huggingfacePaused}
          disabledReason={
            huggingfacePaused
              ? 'This captioner is paused right now (it is billed per request).'
              : 'Choose an image first.'
          }
          limit={{ remaining: huggingface.remaining, total: limits.huggingface }}
          error={huggingface.error}
          durationMs={huggingface.durationMs}
        >
          {huggingface.result}
        </ProviderPanel>

        <LocalCaptionPanel captioner={local} run={onDevice} hasImage={!!image} />
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Implement the page**

`src/app/image-caption/page.tsx`:

```tsx
import ConsentGate from '@/components/ConsentGate';
import ImageCaptioner from '@/components/caption/ImageCaptioner';
import {
  CAPTION_HUGGINGFACE_DAILY_LIMIT,
  CAPTION_HUGGINGFACE_PAUSED,
  CAPTION_OPENAI_DAILY_LIMIT,
} from '@/lib/consts';

export default function ImageCaptionPage() {
  return (
    <ConsentGate>
      <main
        id="main-content"
        tabIndex={-1}
        className="bg-background text-foreground flex-1 py-16 px-4 md:px-8 outline-none"
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="space-y-4">
            <h1 className="text-4xl font-bold uppercase tracking-tight text-foreground">
              Image Caption Generator
            </h1>
            <p className="text-muted-foreground leading-relaxed max-w-prose">
              Upload one image and caption it three ways at once: with OpenAI, with an open-weights
              vision model hosted on Hugging Face, and with a small model that runs in your own
              browser. Each panel runs on its own, so you can compare the results, speed and
              tradeoffs.
            </p>
          </div>

          <ImageCaptioner
            limits={{
              openai: CAPTION_OPENAI_DAILY_LIMIT,
              huggingface: CAPTION_HUGGINGFACE_DAILY_LIMIT,
            }}
            huggingfacePaused={CAPTION_HUGGINGFACE_PAUSED}
          />
        </div>
      </main>
    </ConsentGate>
  );
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run --project '!storybook' src/components/caption/ImageCaptioner.test.tsx`
Expected: PASS (7 tests). If the "stale in-flight" test is flaky on the final `await Promise.resolve()`, replace it with `await new Promise((r) => setTimeout(r, 0))`.

- [ ] **Step 7: Checkpoint (no commit)**

Run: `npx prettier --write src/components/caption src/app/image-caption && npx eslint src --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit.

---

### Task 9: Wire into the site and update docs

**Files:**

- Modify: `src/app/page.tsx` (the Image Caption Generator entry in `tools`)
- Modify: `e2e/a11y.spec.ts` (`ROUTES`)
- Modify: `src/lib/consts.ts` (`SYSTEM_PROMPT`)
- Modify: `README.md`

**Interfaces:**

- Consumes: the route `/image-caption` (Task 8), the `CAPTION_*` consts (Task 1).
- Produces: nothing other tasks use.

- [ ] **Step 1: Enable the home-page card**

In `src/app/page.tsx`, replace the `Image Caption Generator` object in `tools` with:

```ts
  {
    title: 'Image Caption Generator',
    description:
      'Upload an image and compare captions from OpenAI, an open-weights model on Hugging Face, and a model running in your browser.',
    link: '/image-caption',
    icon: ImageIcon,
    available: true,
    howItWorks: [
      'Upload one image and run up to three captioners side by side: OpenAI vision, an open-weights vision model hosted on Hugging Face, and a small model that runs in your browser. Each has its own button and result.',
      'The browser model downloads only when you click (about 246 MB, cached afterwards) and runs in a Web Worker, so your image never leaves your device for that panel.',
      'Images are shrunk to 1024px before upload, processed in memory and never stored.',
      'Each server provider has its own per-visitor daily limit; the Hugging Face panel also has a shared daily budget and a kill switch because it is billed per request.',
    ],
  },
```

- [ ] **Step 2: Add the page to the accessibility scan**

In `e2e/a11y.spec.ts` change the first line of `ROUTES` to:

```ts
const ROUTES = [
  '/',
  '/summarizer',
  '/chatbot',
  '/image-caption',
  '/about',
  '/impressum',
  '/datenschutz',
];
```

- [ ] **Step 3: Update the chatbot's system prompt**

In `src/lib/consts.ts` `SYSTEM_PROMPT`:

- In the `Features:` bullet, after the multi-provider summarizer text, add: `, and an image captioner that compares OpenAI vision, an open-weights vision model on Hugging Face and an in-browser model (transformers.js in a Web Worker)`.
- Change `- In progress: resume analyzer, image caption generator` to `- In progress: resume analyzer`.
- In the `Rate limits:` bullet, after the summaries sentence, add: `Image captions are limited separately per provider: ${CAPTION_OPENAI_DAILY_LIMIT}/day for OpenAI and ${CAPTION_HUGGINGFACE_DAILY_LIMIT}/day for Hugging Face, plus a shared daily budget on the Hugging Face captioner because it is billed per request. The in-browser model has no limit.`

- [ ] **Step 4: Update the README**

In `README.md`:

- Update the intro sentence (line ~5) to also mention the image captioner.
- After the `### Text Summarizer` section add:

```markdown
### Image Caption Generator

- Upload one image and caption it with up to three providers side by side, each with its own button, result and daily limit: OpenAI vision, an open-weights vision model hosted on Hugging Face (through its OpenAI-compatible router), and a quantized model that runs in your browser
- The browser model (`Xenova/vit-gpt2-image-captioning`, ~246 MB) downloads only when the visitor clicks, with a progress bar, and runs in a Web Worker via transformers.js, so nothing is uploaded for that panel
- Images are downscaled to 1024px client-side, validated server-side (size, magic bytes), processed in memory and never stored
- The Hugging Face panel is billed per request (free Hugging Face accounts have no included inference credits), so it has a per-IP cap, a site-wide daily cap and a kill switch (`CAPTION_HUGGINGFACE_PAUSED`)
```

- In the setup/env section add `OPENAI_CAPTION_MODEL` / `HUGGINGFACE_CAPTION_MODEL`, `CAPTION_OPENAI_DAILY_LIMIT` / `CAPTION_HUGGINGFACE_DAILY_LIMIT` (defaults 15 and 10), `CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT` (default 100) and `CAPTION_HUGGINGFACE_PAUSED`, mirroring the wording of the existing bullets.
- In the prerequisites list, change the HuggingFace bullet to say the key is used by the summarizer provider and the image captioner, and that the captioner needs purchased Hugging Face credits.

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write src/app/page.tsx e2e/a11y.spec.ts src/lib/consts.ts README.md && npx eslint . --max-warnings=0 && npm run type-check && git status --short`
Expected: clean. Do not commit. (`/datenschutz` text is deliberately not changed: see the spec's follow-ups.)

---

### Task 10: Bundle budget for the lazy worker chunk

**Files:**

- Modify: `scripts/check-bundle-size.mjs`

**Interfaces:**

- Consumes: the built output in `.next/static/chunks` (after `npm run build`).
- Produces: a budget check that counts only JS every visitor downloads, and reports lazily loaded worker chunks separately.

- [ ] **Step 1: Build and measure before changing anything**

Run: `npm run build && npm run check:bundle-size`
Expected: either within budget (then the worker chunk is somewhere else or small: note the numbers and skip to Step 4) or `✖ Bundle size ... exceeds`. Record the "Largest chunks" list and the total.

- [ ] **Step 2: Identify which chunks belong to the worker**

Run: `grep -rl "vit-gpt2-image-captioning" .next/static/chunks; echo ---; grep -rl "onnxruntime" .next/static/chunks`
Expected: the files that contain the model id and the library code. Confirm they appear among the largest chunks from Step 1, and that no chunk of the main app (page, layout, framework) is in this list.

- [ ] **Step 3: Teach the script about lazy chunks**

In `scripts/check-bundle-size.mjs`:

1. After the `BUDGET_BYTES` constant, add:

```js
// Chunks that only load after an explicit user action: the in-browser captioner's
// Web Worker and the transformers.js/ONNX code inside it. They are listed but not
// counted, because the budget guards the JS every visitor downloads up front.
// Extend this list (with a string unique to the chunk) if Step 2's grep finds more.
const LAZY_MARKERS = ['vit-gpt2-image-captioning', 'onnxruntime'];
```

2. Replace the `sized` computation and the two totals with:

```js
const sized = files
  .map((file) => {
    const buffer = readFileSync(file);
    const text = buffer.toString('utf8');
    return {
      file,
      gzip: gzipSync(buffer).length,
      raw: statSync(file).size,
      lazy: LAZY_MARKERS.some((marker) => text.includes(marker)),
    };
  })
  .sort((a, b) => b.gzip - a.gzip);

const eager = sized.filter((f) => !f.lazy);
const lazy = sized.filter((f) => f.lazy);
const totalGzip = eager.reduce((sum, f) => sum + f.gzip, 0);
const totalRaw = eager.reduce((sum, f) => sum + f.raw, 0);
```

3. After the `Largest chunks:` listing loop, add:

```js
if (lazy.length > 0) {
  const lazyGzip = lazy.reduce((sum, f) => sum + f.gzip, 0);
  console.log(
    `\nLazy chunks (loaded on demand, not counted): ${lazy.length}, ${fmtKB(lazyGzip)} gzip`
  );
  for (const { file, gzip } of lazy) console.log(`  ${fmtKB(gzip).padStart(9)} gzip  ${file}`);
}
```

4. Change the `Largest chunks:` loop to iterate `eager.slice(0, 10)` so the listing reflects what is counted.

- [ ] **Step 4: Verify the budget and the lazy report**

Run: `npm run build && npm run check:bundle-size`
Expected: `✓ Within budget`, a "Lazy chunks" section listing the worker/library chunks, and the eager total close to the pre-feature ~270 KB plus this feature's page code. If the eager total is still over 350 KB, the largest remaining chunk is a library chunk the markers missed: inspect it (`head -c 400 <file>`), add a unique string to `LAZY_MARKERS`, and rerun. If instead the eager total grew only by the page code and is well under budget, keep the markers anyway so the budget stays about eager JS.

- [ ] **Step 5: Checkpoint (no commit)**

Run: `npx prettier --write scripts/check-bundle-size.mjs && npx eslint . --max-warnings=0 && git status --short`
Expected: clean. Do not commit.

---

### Task 11: Full verification and Hugging Face cost measurement

**Files:**

- Modify (only if the measurement says so): `src/lib/consts.ts` (`HUGGINGFACE_CAPTION_MODEL` default), `docs/superpowers/specs/2026-10-14-captioner-design.md` (record the chosen model and the measured cost)

**Interfaces:**

- Consumes: everything above. Requires the real `OPENAI_API_KEY`, `HUGGINGFACE_API_KEY` (with purchased Hugging Face credits) and Supabase values in `.env.local`.
- Produces: evidence that the feature works end to end and a measured cost per Hugging Face caption.

- [ ] **Step 1: Run the full automated suite**

Run each and read the output:
`npm run lint -- --max-warnings=0`, `npm run format:check`, `npm run type-check`, `npm test`.
Expected: all pass, including the Storybook project's axe checks on the new `ProviderPanel` stories. (If `npm test` fails only because the browser is missing, run `npx playwright install chromium` first.) The new `ProviderPanel` stories have no visual baselines yet: `npm run test:visual` will report them as new, and the existing update-baselines workflow generates them in CI.

- [ ] **Step 2: Run the accessibility e2e for the new page**

Run: `npm run test:a11y`
Expected: `/image-caption` passes in light and dark themes with no WCAG 2.1 AA violations. Fix any violation in `ImageCaptioner` / `LocalCaptionPanel` (the likely candidates are the file-input label, the progress element and colour contrast of muted text).

- [ ] **Step 3: Exercise the real page**

Run `npm run dev`, open `http://localhost:3000/image-caption`, accept consent, and check:

1. Choose a photo: preview appears, all three run buttons enable (local one shows Download first). A 5 MB+ photo works (it is downscaled before upload).
2. Click OpenAI and Hugging Face at nearly the same time: both captions arrive independently, each with "N of M left today" and a duration.
3. Switch the style to Social media and rerun: tone changes on both server panels.
4. Choose a second image while a request is running: all panels clear and no stale caption appears.
5. Click Download model: the progress bar advances to 100%, the panel switches to the run button, the caption appears; reload the page and download again: it completes in seconds (cached). Repeat in a browser without WebGPU if available (Firefox/Safari) to confirm the WASM path.
6. Try a HEIC photo (or rename a text file to `.jpg`): a clear message, no quota spent.
7. Set `CAPTION_HUGGINGFACE_PAUSED=true` in `.env.local`, restart `npm run dev`: the Hugging Face panel is disabled with the paused note and OpenAI still works. Unset it again.
   Report any step that fails with its observed behaviour; do not mark the task complete on a guess.

- [ ] **Step 4: Measure the Hugging Face cost per caption**

With the dev server running, caption 5 different images through the Hugging Face panel and read the terminal lines `[caption] huggingface usage <model> { prompt_tokens, completion_tokens, ... }`. Look up the model's per-token price for its provider on the model's Hugging Face page (the "Inference Providers" box), then compute `cost ≈ prompt_tokens × input_price + completion_tokens × output_price` for each call and average. Write the model, average tokens and cost per caption in the spec (new line under "Verify at implementation time") and in your report. If the cost is not small enough for a demo (decide with the owner), compare a second candidate from `https://huggingface.co/api/models?...` by trying it via `HUGGINGFACE_CAPTION_MODEL` and update the default in `src/lib/consts.ts` only after both are measured.

- [ ] **Step 5: Final checkpoint (no commit)**

Run: `npx prettier --write docs && git status --short && git diff --stat`
Expected: only intended files changed, nothing staged or committed. Summarise for the owner: what was built, test and lint results, the measured Hugging Face cost, the bundle numbers, and the follow-ups still open (`/datenschutz` wording; summarizer rework; visual baselines via the update workflow). Do not commit; the owner decides when.
