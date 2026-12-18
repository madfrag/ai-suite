# Image Caption Generator — Design

Status: approved, revised 2026-10-21 (not committed, per author's instruction)
Scope: captioner end-to-end (shared panel, API, page, local model). The summarizer rework is a separate spec.

## Revision notes (2026-10-21)

Verified against Hugging Face's catalog and docs before planning:

- No classic captioner (BLIP, BLIP-2, ViT-GPT2, GIT, Florence-2) is served by any Inference Provider, so the Hugging Face panel now calls a hosted **vision-language model** through Hugging Face's OpenAI-compatible router (`https://router.huggingface.co/v1`), using the existing `HUGGINGFACE_API_KEY`. Because it follows instructions, style presets apply to both server panels.
- Free Hugging Face accounts have **no** monthly Inference Providers credits (PRO gets $2/month). The panel therefore needs purchased credits and ships with spend guards (below).
- Route is `/image-caption` (the home page card already links there), not `/captioner`.
- The local model is ~246 MB quantized (87.5 MB encoder + 158.6 MB merged decoder).
- Design refinements made while planning: `useProviderRun` takes an `execute` function (so it also serves the local panel and the later summarizer rework) and reports `durationMs`; server providers live in `providers.server.ts` to follow the repo's `*.server.ts` naming and lint boundary.

## Purpose

An interview-supporting demo. Success means: a visitor uploads one image, runs up to three captioning providers side by side (OpenAI, Hugging Face-hosted open-weights model, in-browser model), and can compare results, latency and tradeoffs. Clarity and polish matter more than feature count.

## Non-goals

- Reworking the summarizer (separate spec, built on the same `ProviderPanel`).
- A local-model panel for the summarizer.
- Persisting images or captions (nothing is stored).
- A cancel button for model download.
- Writing legal text for `/datenschutz`.

## 1. Shared panel and independent limits

### `ProviderPanel` (client, presentational)

- Props: `title`, `description` (where it runs, e.g. "Server · OpenAI"), `status` (`idle | loading | done | error`), `onRun`, `runLabel`, `limit` (`{ remaining: number | null, total } | null`), `error`, `durationMs`, `children` (result), optional `setup` slot (replaces the Run button until the provider is ready).
- Owns no fetching. Results render in an `aria-live="polite"` region; the button is disabled while loading or when `remaining === 0`.

### `useProviderRun` (hook)

- `useProviderRun(execute)` where `execute` returns `{ ok, result | error, remaining? }`; returns `{ status, result, error, remaining, durationMs, run, reset }`.
- One instance per panel; panels run in parallel and never block or cancel each other. A second `run()` while one is in flight is ignored; `reset()` discards any in-flight result.

### Rate limits

- Endpoint keys per provider: `caption-openai`, `caption-huggingface` (summarizer keys change in the summarizer spec; the existing `summarize` key is untouched here).
- Daily limits via `resolveNumberEnv`: `CAPTION_OPENAI_DAILY_LIMIT` (default 15), `CAPTION_HUGGINGFACE_DAILY_LIMIT` (default 10).
- Every response, including errors, carries `{ remaining, limit }`; `remaining = max(limit - count, 0)`.
- The local provider has no limit and no server route.

### Hugging Face spend guards (it is the only panel that costs money beyond OpenAI)

1. **Global daily cap:** the route also counts every Hugging Face request under the fixed key `ipAddress: 'global'`, endpoint `caption-huggingface-global`, limit `CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT` (default 100). The existing `api_rate_limits.ip_address` column is `text`, so no migration is needed.
2. **Prepaid credits** are the ceiling on loss (to be confirmed with Hugging Face's behavior at an empty balance).
3. **Cheap by construction:** small hosted VLM, image downscaled to ≤ 1024px, `max_tokens` capped, and the route logs the response `usage` so real cost per caption is measured, not guessed.
4. **Kill switch:** `CAPTION_HUGGINGFACE_PAUSED=true` makes the route return 503 and the panel show "paused", without a code change (it is read at server start, so it takes effect on restart or, on Vercel, redeploy).

## 2. Captioner API

`POST /api/caption`, `multipart/form-data`: `image` (File), `provider` (`openai | huggingface`), `style` (optional).

### Client preprocessing

Downscale to ≤ 1024px on the long edge and re-encode as JPEG once; all three panels reuse the same blob. Formats the browser cannot decode (e.g. HEIC) produce a clear message.

### Server order of checks

1. `provider` is allowlisted (400); Hugging Face paused → 503.
2. `style` is one of the presets or absent (400).
3. `image` present, non-empty, ≤ 4 MB, JPEG/PNG/WebP verified by magic bytes, not client MIME (400/413/415).
4. Per-IP rate limit for `caption-<provider>` (429); for Hugging Face also the global cap (429).
5. Upstream call.

Validation precedes the limits so invalid requests do not consume quota.

### Providers

- **OpenAI**: `responses.create` with `input_image` (`detail: 'low'`) as a data URL. Model from `OPENAI_CAPTION_MODEL` (default via `resolveModel`).
- **Hugging Face**: `chat.completions.create` on the router with an `image_url` data URL. Model from `HUGGINGFACE_CAPTION_MODEL` (default `google/gemma-3-12b-it`, confirmed or replaced after measuring real calls). The client is built only if `HUGGINGFACE_API_KEY` is set, so the OpenAI key can never be sent to Hugging Face.
- `style` ∈ {`descriptive`, `social`, `alt-text`} maps to server-side prompts for both; free text from the client is never used.
- Upstream 429 → friendly 429; 402 (credits) / 502 / 503 → friendly 503 pointing at the other panels.

### Response

`{ caption, remaining, limit }` on success; `{ error, remaining, limit }` on failure.

### Privacy

Images are processed in memory and never stored; the UI states this in one line.

### Files

`src/app/api/caption/route.ts`, `src/lib/caption/validate-image.ts`, `src/lib/caption/styles.ts`, `src/lib/caption/providers.server.ts`.

### Verify at implementation time

- The OpenAI default model accepts image input. **Verified 2026-10-22:** `gpt-5-nano` captioned a real photo in two styles.
- The Hugging Face default model works through the router with the real key and what a caption costs. **Partly verified:** `Qwen/Qwen2.5-VL-7B-Instruct` is no longer served to this account (HTTP 400), so the default is now `google/gemma-3-12b-it` (about $0.05/M input and $0.15/M output tokens on DeepInfra per the router catalog). It routes, but the account has no credits (HTTP 402), so **real cost per caption and caption quality are still unmeasured**; buy prepaid credits, caption a few images through the panel, and read the `[caption] huggingface usage` server log lines.

## 3. Page and local model

### Page `/image-caption`

- `ConsentGate` → `<main>` → heading + intro, same layout as `/summarizer`.
- Shared upload area (click or drag), preview, style select (applies to the two server panels).
- Three `ProviderPanel`s (OpenAI, Hugging Face, Local); stacked on mobile, three columns on large screens.
- Choosing a new image clears all three panels' results.

### Local panel

- States: `not-downloaded → downloading (n%) → ready`, then idle/loading/done like the others, delivered through the panel's `setup` slot until ready.
- Setup copy: downloads an AI model (~246 MB) to the browser, runs on-device, uploads nothing, cached afterwards.
- Progress aggregates `loaded/total` bytes across files from transformers.js's `progress_callback`, against an expected total so the bar does not jump.
- Worker protocol: `load → progress* → ready(device)`; `caption(blob) → result | error`. Worker is created on the Download click, not on page load.
- Device: WebAssembly only. WebGPU was built and measured on a real adapter with these q8 weights: load works but a caption takes 19-26 s against 2.7-3.1 s on WASM (about 7-9x slower), so it was removed. If Workers or WebAssembly are missing, the panel says so.
- Model: `Xenova/vit-gpt2-image-captioning`, quantized (`dtype: 'q8'`). Florence-2 is a possible later upgrade.
- Worker is terminated on unmount.

### Bundle budget

`check-bundle-size` sums everything in `.next/static/chunks` (budget 350 KB gzip, ~270 KB used). Worker chunks land there.

- Chosen direction: bundle the npm package (`@huggingface/transformers`) in the worker and give the budget script an explicit rule that reports the lazily loaded worker chunk separately. The rule is decided after measuring the real chunk.
- Runtime fetches outside the bundle: model weights from the Hugging Face Hub and (by default) the ONNX runtime WASM from a CDN; both belong in the privacy follow-up.

## Testing

- Unit: `validate-image`, `styles`, `computeTargetSize`, progress aggregation.
- Route tests mirroring `src/app/api/chat/send/route.test.ts`: validation order, per-provider and global limits, kill switch, `remaining`.
- Hook/component: `useProviderRun`, `ProviderPanel` states (including `setup`), the local worker client against a fake Worker, `ImageCaptioner` against mocked helpers.
- Storybook stories for panel states; new visual baselines via the existing update-baselines workflow.
- The real model is not run in CI; the worker is tested against a mocked protocol.

## Follow-ups (outside this spec)

- `/datenschutz`: mention images sent to OpenAI and Hugging Face (and its downstream providers), and the browser fetching model files from the Hugging Face Hub and the runtime from a CDN (legal-text decision for the owner).
- Summarizer rework onto `ProviderPanel` with per-provider limits; check whether its existing `hf-inference` BART call is affected by Hugging Face's "no free credits" rule.
