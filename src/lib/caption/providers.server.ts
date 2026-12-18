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
