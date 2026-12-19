import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT } from './consts';

describe('the chatbot system prompt', () => {
  it('says chats live in the browser, not in Supabase', () => {
    expect(SYSTEM_PROMPT).not.toMatch(
      /stored in Supabase|Supabase for persistence|anonymous user/i
    );
    expect(SYSTEM_PROMPT).toMatch(/IndexedDB/);
  });

  it('states the Hugging Face summarizer limit', () => {
    expect(SYSTEM_PROMPT).toMatch(/10 Hugging Face summaries/);
  });

  it('matches the site as it is now (2026-12-19)', () => {
    expect(SYSTEM_PROMPT).not.toMatch(/resume analyzer/i);
    expect(SYSTEM_PROMPT).toMatch(/experiments with different AI providers/i);
    expect(SYSTEM_PROMPT).toMatch(/Far Manager/);
    expect(SYSTEM_PROMPT).toMatch(/model_not_found|retired/);
    expect(SYSTEM_PROMPT).toMatch(/github\.com\/madfrag(?!\/)/);
  });
});
