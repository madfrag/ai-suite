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
