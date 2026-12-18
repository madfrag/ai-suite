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
import { checkRateLimit, getClientIp, unavailableResponse } from '@/lib/rate-limit';
import { isOutOfCredit } from '@/lib/provider-errors';

const PROVIDER_LABEL = { openai: 'OpenAI', huggingface: 'Hugging Face' } as const;

function fail(status: number, error: string, usage?: { remaining?: number; limit: number }) {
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
    // No `remaining`: this isn't the visitor's own limit, so the client keeps its last count.
    return fail(503, 'The Hugging Face captioner is paused right now.', { limit });
  }

  const style = parseCaptionStyle(form.get('style'));
  if (!style) return fail(400, 'Unknown style.', { remaining: limit, limit });

  const validated = await validateImage(form.get('image'));
  if (!validated.ok) return fail(validated.status, validated.error, { remaining: limit, limit });

  // Limits come after validation, so a bad request never spends quota.
  const rateLimit = await checkRateLimit({
    ipAddress: getClientIp(req),
    endpoint: `caption-${provider}`,
    limit,
  });
  // No `remaining` when unavailable: the client keeps its last count.
  if (rateLimit.status === 'unavailable') return unavailableResponse({ limit });
  const remaining = Math.max(limit - rateLimit.count, 0);

  if (rateLimit.status === 'limited') {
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
    if (shared.status === 'unavailable') return unavailableResponse({ limit });
    if (shared.status === 'limited') {
      return fail(
        429,
        "The demo's shared Hugging Face budget for today is used up. Try another panel, or come back tomorrow.",
        { limit }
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

    if (isOutOfCredit(err)) return unavailableResponse({ remaining, limit });
    if (err instanceof UpstreamRateLimitError) return fail(429, err.message, { remaining, limit });
    if (err instanceof UpstreamUnavailableError)
      return fail(503, err.message, { remaining, limit });
    return fail(502, 'Failed to generate a caption.', { remaining, limit });
  }
}
