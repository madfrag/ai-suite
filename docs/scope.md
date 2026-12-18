# Scope: what is open now

Read this first. History and the reasons behind decisions are in `docs/log.md`.

| #   | Item                                                                                                                                                                                                                                    | State                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1   | Visitors' data in the browser: deployed; all three migrations applied to production (`db push --remote`); keep-alive workflow green. Left: turn off anonymous sign-ins in the Supabase dashboard                                        | Open: owner                        |
| 2   | Store image captions together with their images in IndexedDB; track the database size and warn when it gets large                                                                                                                       | Open: brainstorm after item 1      |
| 3   | Redesign the whole UI to look like the Claude Code CLI: tables, inputs, "windows", a blinking cursor. It only looks like a terminal; the controls stay ordinary buttons and inputs, and it must work on phones                          | Open: brainstorm after item 2      |
| 6   | Captioner's manual check: a pass in a real browser, and measuring the Hugging Face cost per caption (needs purchased credits). Automated checks passed on 2026-12-18                                                                    | Open: needs the owner              |
| 10  | Privacy policy now covers the image captioner (`3b675c0`)                                                                                                                                                                               | Open: the owner checks the wording |
| 12  | Deferred minors from the final review: a stream that ends without `response.completed` shows no error; the chat route counts the rate limit before validating the body; `supabase/config.toml` still enables anonymous sign-ins locally | Open: low priority                 |
