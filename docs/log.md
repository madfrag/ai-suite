# Log

Append-only history: the owner's words, answers and findings. What is open now is in `docs/scope.md`.

## 2026-12-18: Remove Supabase, use IndexedDB, terminal-style UI

Owner's feedback, in their words:

> First of all we remove supabase completely. And store user's messages in indexdb (lets use a wrapper, which one you would recommend since this is a portfolio application?). We could also store image captions (together with images) in index db, but we need to track the size of db and add warning in case.... Also i would like to change the UI completely and make it claude-code-cli like. With tables, inputs, some "windows" like etc. With a blinking cursor, you know what i mean. Simple, terminal like.

Findings from reading the code that day:

- Supabase does five jobs today: anonymous sign-in, chat messages, chat context summaries, saved article summaries, and the per-IP and site-wide daily rate limits (`src/lib/rate-limit.ts`). IndexedDB lives in the visitor's browser, so it can take over the first four but not the rate limits. Those limits are what cap the OpenAI and Hugging Face bills.
- The Datenschutz page (both languages) describes Supabase Auth and Supabase storage in the EU, so it has to be rewritten.
- `navigator.storage.estimate()` reports the whole site's storage, and that includes the in-browser caption model (~246 MB) in Cache Storage. A size warning has to sum the database's own records rather than rely on that estimate.
- The image captioner (spec dated 2026-10-14) is still uncommitted, and its final verification task has not been done.
