# Scope: what is open now

Read this first. History and the reasons behind decisions are in `docs/log.md`.

| # | Item | State |
|---|------|-------|
| 1 | Move visitors' data (chat messages, chat summaries, saved article summaries) out of Supabase into IndexedDB. Supabase keeps only the rate limits, and anonymous sign-in goes | Design approved (`docs/superpowers/specs/2026-12-18-local-data-design.md`), including the Supabase keep-alive and turning off paid features when Supabase is down (which closes the security finding on `abea3a9`); next: implementation plan |
| 2 | Store image captions together with their images in IndexedDB; track the database size and warn when it gets large | Open: brainstorm after item 1 |
| 3 | Redesign the whole UI to look like the Claude Code CLI: tables, inputs, "windows", a blinking cursor. It only looks like a terminal; the controls stay ordinary buttons and inputs, and it must work on phones | Open: brainstorm after item 2 |
| 6 | Run the captioner's final verification (full suite, a11y e2e, manual pass, Hugging Face cost per caption) | Open: blocked on item 7 |
| 7 | Node version: CI uses `.nvmrc` (26.8.1) but Vercel runs `engines` (24.14.0), so CI tests a different Node than production | Open: proposed `.nvmrc` = 24.14.0, waiting for the owner |
