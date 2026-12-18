import 'server-only';
import OpenAI from 'openai';
import { GROQ_CAPTION_MODEL, OPENAI_CAPTION_MODEL } from '@/lib/consts';
import { CAPTION_STYLE_PROMPT, type CaptionStyle } from './styles';
import type { ValidatedImage } from './validate-image';

export class UpstreamRateLimitError extends Error {}
export class UpstreamUnavailableError extends Error {}

const GROQ_API_URL = 'https://api.groq.com/openai/v1';
const GROQ_MAX_TOKENS = 120;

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

export async function captionWithGroq(image: ValidatedImage, style: CaptionStyle) {
  const apiKey = process.env.GROQ_API_KEY;
  // Never construct the client without a key: the SDK would fall back to
  // OPENAI_API_KEY and send that credential to Groq.
  if (!apiKey) {
    throw new UpstreamUnavailableError('The Groq captioner is not configured.');
  }

  const client = new OpenAI({ apiKey, baseURL: GROQ_API_URL });

  try {
    const response = await client.chat.completions.create({
      model: GROQ_CAPTION_MODEL,
      max_tokens: GROQ_MAX_TOKENS,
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

    return response.choices[0]?.message?.content?.trim() ?? '';
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      // Groq's free plan caps requests per minute and per day for the whole key.
      if (err.status === 429) {
        throw new UpstreamRateLimitError(
          'Groq is busy right now. Try again in a minute, or use another panel.'
        );
      }
      if (err.status === 402 || err.status === 502 || err.status === 503) {
        throw new UpstreamUnavailableError(
          'The Groq captioner is unavailable right now. Try another panel.'
        );
      }
    }
    throw err;
  }
}
