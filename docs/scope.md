# Scope: what is open now

Read this first. History and the reasons behind decisions are in `docs/log.md`.

| # | Item | State |
|---|------|-------|
| 1 | Move visitors' data (chat messages, chat summaries, saved article summaries) out of Supabase into IndexedDB. Supabase keeps only the rate limits, and anonymous sign-in goes | Open: design written, waiting for the owner's approval (`docs/superpowers/specs/2026-12-18-local-data-design.md`) |
| 2 | Store image captions together with their images in IndexedDB; track the database size and warn when it gets large | Open: brainstorming |
| 3 | Redesign the whole UI to look like the Claude Code CLI: tables, inputs, "windows", a blinking cursor. It only looks like a terminal; the controls stay ordinary buttons and inputs, and it must work on phones | Open: brainstorming |
| 4 | Commit the image captioner, which is built but uncommitted | Open: waiting for the owner |
