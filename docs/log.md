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

## 2026-12-18: Owner's answers on Supabase and the UI

Owner's words:

> ok, if we anyway need to store the limits per user, we leave it on supabase. I just want to make it less concerning for people on their data. We anyway do not support sign in, so having supabase holding all the messages makes no sense. Local index db will be the same in terms of functionality. "If recruiters will skim it on their phones, it should only look like a terminal and keep normal buttons and inputs. " - that sounds good. We do not go hardcore, i am a frontend engenier in the end, not a BE or DB nerd

Decided:

- Supabase stays, but only for the rate limits. Visitors' content leaves Supabase. The reason is privacy: visitors should not have to worry about their data, and with no sign-in there is no reason for a server to hold their messages.
- Chat messages, and the other things visitors produce, move to IndexedDB in the browser, with the same features as today.
- The terminal UI only looks like a terminal. Buttons and inputs stay ordinary controls, because recruiters may skim the site on a phone. No typed commands.
- Keep it simple: this is a frontend portfolio, not a backend or database showcase.

## 2026-12-18: Chat history approach

Owner's words: "yes", agreeing to approach A. Each chat request carries the stored summary plus the messages it does not cover yet, and the server streams a refreshed summary back for the browser to save. Proposed in the same message and not objected to: Dexie as the IndexedDB wrapper; private mode stays and means "not saved, even in this browser"; saved article summaries move to IndexedDB; the Datenschutz page is rewritten. Design written to `docs/superpowers/specs/2026-12-18-local-data-design.md` for review.

## 2026-12-18: Design approved; captioner committed; Supabase keep-alive idea

Owner's words:

> commit the captioner first. plan looks ok. also we might want to add some ping of the supabase db in the github pipeline. It is a free tier currently and the pause it once in a while. If db is not available - all the paid features are not available as well (paid mean si pay for it: apis, etc) with a user friendly message. sounds good?

- The local-data design is approved.
- The captioner was committed as `abea3a9`. Its verification task (full suite, a11y e2e, manual pass, Hugging Face cost) is still not done.
- Finding: the tests could not be run on this machine. `.nvmrc` asks for Node 26.8.1 and `package.json` `engines` asks for 24.14.0, but only 22.2.0 and 24.12.0 are installed through nvm.
- New idea, verdict agree (not yet confirmed by the owner): a scheduled GitHub Actions job queries Supabase every few days so the free tier does not pause it (Supabase pauses free projects after about a week without activity). When Supabase cannot be reached, the paid features (chat, summarizer, both server captioners) turn off with a friendly message. Today `src/lib/rate-limit.ts` does the opposite and lets requests through when the counter fails, so this flips it to fail closed. Additions proposed: a short timeout on the counter call so a paused database fails fast instead of hanging, and the in-browser captioner and the local history keep working because they cost nothing.
- Automated security review of `abea3a9` (medium): the caption route's per-IP and site-wide Hugging Face limits fail open. `checkRateLimit` allows the request when Supabase errors, so a database outage removes the spending cap on the billed provider. Item 5 in the scope (turn paid features off when Supabase is down) fixes this for every paid route, not only captions.

## 2026-12-18: Keep-alive approved; nvm finding

Owner's words: "yes to both, why are you asking about node version? BTW WHAT THE FUCK IS HAPPENING WITH MY NODE???? I use nvm and it keeps deleting installed node versions every several days."

- Approved: the Supabase keep-alive job and turning off paid features when Supabase is down (3-second timeout, the free parts keep working). Added to the local-data design.
- Node version, still open: CI reads `.nvmrc` (26.8.1), while `package.json` `engines` (24.14.0, set in `7461216` "nodejs version supported by vercel") decides what Vercel runs in production. So CI tests a different Node than production runs. Proposed: set `.nvmrc` to 24.14.0.

## 2026-12-18: Node fixed; captioner's automated checks pass

- Owner installed Node 24.14.0 and said "ok" to the two proposed changes. `.nvmrc` is now 24.14.0, so CI tests the Node that Vercel runs. In the owner's shell setup, `NVM_DIR` now points at `~/.nvm` instead of Homebrew's nvm folder, which `brew upgrade` had been deleting along with every installed Node.
- The captioner's automated checks on Node 24.14.0: lint clean, type check clean, 162 unit tests pass, a11y e2e 21 of 21 (including `/image-caption` in light and dark). Still to do by hand: the manual pass in a browser and measuring the Hugging Face cost per caption, which needs real keys and purchased credits.

## 2026-12-18: Implementation plan written

- Plan: `docs/superpowers/plans/2026-12-18-local-data.md`, in 9 tasks.
- One change to the design made while planning: the model gets the summary plus every message it does not cover yet, rather than only the last 5. Otherwise up to 5 messages could be dropped silently.
- Finding: the Hugging Face path of `/api/summarize` has no rate limit at all, so its spend has no cap and it will not turn off when Supabase is down. Raised with the owner, not planned.

## 2026-12-18: Hugging Face summarizer limit; go

Owner's words: "'I'd give it a daily limit of 10' - ok but hugging face does the cap actually; you can proceed"

- Decided: the Hugging Face summarizer gets a per-IP daily limit of 10 (`SUMMARIZE_HUGGINGFACE_DAILY_LIMIT`). The owner points out that Hugging Face's prepaid credits already cap the total spend. That is true. The per-IP limit is still worth having: it keeps one visitor from using up the whole balance for everyone, and it means this path also turns off when Supabase is down.
- The plan was approved, to run the owner's usual way: Claude builds it in this session, then a fresh reviewer checks the whole result.

## 2026-12-18: Visitors' data moved to the browser (built)

Commits `9d34095`..`4e27470`, following `docs/superpowers/plans/2026-12-18-local-data.md`.

- Paid routes refuse requests (503, "resting" message) when the rate-limit counter fails or takes over 3 seconds. Checked for real against the dead local Supabase: chat, the Hugging Face summarizer and the caption route each answered 503 in under 0.2 seconds. The Hugging Face summarizer now has its daily limit of 10.
- Chats, rolling summaries and saved article summaries live in IndexedDB (Dexie, +31 KB gzip; 36 KB of budget left). The chat route stores nothing. Anonymous sign-in, the session cookie, `@supabase/ssr` and five API routes are gone.
- A migration drops the content tables and adds `keepalive()`; a workflow calls it every 3 days.
- Datenschutz (DE and EN) and the consent dialog are rewritten; `CONSENT_VERSION` is 2.
- Checks: 189 unit tests, 40 e2e (including a11y in both themes), lint, types and bundle budget all pass.
- Findings: Docker's disk is full, so the migration is unverified against a database. The privacy policy has never covered the image captioner. `supabase/config.toml` needed `[inbucket]` renamed to `[local_smtp]` for the current CLI. Also, Prettier pads the scope table, so earlier one-line row edits had silently missed; the table was rewritten whole.

## 2026-12-18: Final review of the local-data build

A fresh reviewer read the whole change (`b4340cf`..`df69865`). Fixed in `33ba5d0`, each with a test that failed first: private-mode Clear chat kept the old summary, so every later send failed with 400 and used up quota (critical); a storage or network failure left the input stuck; a history load right after the page opened could replace a conversation already started; the browser-supplied summary was sent as a system message, so a visitor could override the system prompt with it; a failed answer could log upstream text echoing the visitor's message; the chatbot's own prompt still said chats live in Supabase. Open for the owner: rate-limit rows are never deleted although the policy says per day (scope item 11). Deferred minors: scope item 12.

## 2026-12-18: Owner's answers after the final review

Owner's words:

> 11: what about gdpr? do we have to store it longer than 1 day? if no - yes, delete older than a day; 9 - let's add to the docker disk cap, let's say + 20gb; 10, nono - it is yours. I will check. use a proper skills; 1 yes; "The assistant's answer is saved before streaming is marked done, so a quick reload can't lose it." - oh this is an anti-pattern actually, no?

- 11: delete rate-limit rows older than the current day, unless the GDPR requires keeping them longer (it does not; see the reply).
- 9: raise Docker's disk cap by 20 GB, then check the migration locally.
- 10: Claude writes the captioner's privacy text; the owner checks it.
- 1: yes.
- Open question from the owner: is saving the answer before marking streaming done an anti-pattern?

## 2026-12-18: Go for the Colima resize, background save and push

Owner's word: "yes", to three things: restart Colima with a 50 GB disk (which also stops the odysseus containers) and check both migrations locally; switch the answer-saving to background save (item 13); push main to start the Vercel deploy.

- Done: background save (`7978307`). Building its test found a real race (the first message could be wiped by the saved-history load), now fixed by sending only once that session's history is shown.
- Colima: the VM disk is now 50 GB and the odysseus containers came back on their own (`unless-stopped`). The ext4 filesystem for Docker stayed at 30 GB: `resize2fs` online was refused. Docker uses 30.8 GB, 16.8 GB of it unused old Supabase images. The migrations are still unverified (scope item 9).

## 2026-12-18: Push and CI

- Pushed `main` (24 commits, up to `51e96c6`). In CI every job passed (lint, types, unit tests, e2e, accessibility, Lighthouse, build and bundle size) except visual regression. It failed because the captioner's 12 `ProviderPanel` stories had no baseline images yet, as the captioner plan expected.
- The baseline workflow could not be started from here (the GitHub token lacks admin rights, HTTP 403). The failed run had already uploaded the images it rendered on CI's Linux, which are exactly the missing baselines. They were checked by eye and added from there.
- Pushed `de652c0` ("push"); CI run 50380066891 is fully green, visual regression included.

## 2026-12-18: Deployed; keep-alive uses the publishable key

Owner's words: "i did supabase db push and added secrets" and "i have added SUPABASE_PUBLISHABLE_KEY, not SUPABASE_SERVICE_ROLE_KEY".

- Live check after `db push`: the removed routes answer 404; a chat request with an empty body got 400 rather than 503, so the counter (the new `increment_rate_limit` with its one-day cleanup) works on the hosted database; the new privacy sections are live.
- Decided by the owner's choice of secret: the keep-alive job authenticates with the publishable key, so GitHub never holds the service-role key. A new migration lets `anon` call `keepalive()` (a constant, no table), and the workflow sends the key only as the `apikey` header, which works for both old JWT keys and new `sb_publishable_` keys.

## 2026-12-18: Production migrated, keep-alive green, local check

- The owner found that this Supabase CLI targets the local stack by default: the first `db push` changed only the local database. Claude had wrongly read the working rate limit on the live site as proof of the migration (the counter function existed before). The owner then pushed with `--remote`, and the keep-alive workflow went green.
- Local database checked (closes items 9 and 11): only `api_rate_limits` is left in `public`; `keepalive()` returns 1; anon may call `keepalive` but not `increment_rate_limit`, which only `service_role` may call; in a rolled-back transaction, a row from two days ago was deleted by the next increment. No Docker image prune was needed.

## 2026-12-18: Live check by the owner

Owner's report: chat fails (`/api/chat/send`, no status shown); OpenAI caption gives 502 Bad Gateway; Hugging Face caption gives 503 Service Unavailable; the in-browser captioner loads and works.

Owner's words (feedback, open): "Btw it would be nice to add an url from which we are going to load before user presses: download. It is unclear"

- Cause, found by tiny calls with the local keys (assumed to be the same accounts as Vercel): OpenAI answers `insufficient_quota` / `credit_balance_exhausted`, which breaks chat and the OpenAI captioner; the Hugging Face router answers 402 "Purchase pre-paid credits", which the captioner maps to 503. The rate limiter and database work. Billing, not code.
- Finding: an empty OpenAI balance reaches the visitor as a generic failure (502 on captions, a broken stream in chat), not as the friendly "resting" message the owner asked for when paid features are off. Proposed: treat a provider's out-of-credit answer (OpenAI `insufficient_quota`, Hugging Face 402) like the database being down. Waiting for the owner's yes.

## 2026-12-18: Go for items 14 and 15; free Hugging Face option

Owner's words: "yes. I will add credits to openai. But for the hugging face the idea was to use smth free, san we find a free usage model? even with a free cap"

- Decided: build item 14 (out-of-credit shows the friendly message) and item 15 (show the download source before Download model), then push.
- Open question (owner's): a free captioning model for the second server panel, even with a free cap.
- Done (items 14 and 15): a provider's out-of-credit answer (OpenAI `insufficient_quota`, Hugging Face 402) now gives the same resting message as a paused database, in chat (as a stream event), captions and summaries; one rule, `isOutOfCredit`. The in-browser panel names its download sources (the model on huggingface.co, linked, and the runtime on cdn.jsdelivr.net) before the visitor presses Download.
- Research for item 16 (free caption model), first pass, not yet checked on each provider's own pages: Hugging Face free accounts get about $0.10 a month in Inference Providers credit (a forum thread suggests even that may be going away), and the router now answers 402. Gemini's free tier is the most generous, but its terms keep free use away from EEA users and let Google use the data, which goes against this project's privacy aim. OpenRouter `:free` models allow 50 requests a day across the whole app. Groq has a free plan with per-day caps and does not train on the data; whether it has a vision model right now still needs checking. Claude recommends Groq if it has one.
- Groq checked on its own docs (owner said yes to the check). The only vision model open to everyone is `qwen/qwen3.8-27b`, marked Preview ("may be discontinued at short notice"). Its limits are 10 requests a minute, 100 a day and 8K tokens a minute for the whole key; an image counts as 2,048 tokens, so about 3 captions a minute. The docs don't say clearly whether that table is the free plan or the Developer plan. Groq keeps no inference data by default (abuse logs up to 30 days, zero retention available), stores data in the US, and needs no card for the free plan. Whether it trains on API data is in the services agreement, not read yet. Proposal: a Groq panel in place of the Hugging Face one, with a shared cap of 90 a day and 5 per visitor. Waiting for the owner's yes.

## 2026-12-18: Groq caption panel approved; UI redesign next

Owner's words: "yes, and start with new UI"

- Decided: replace the Hugging Face caption panel with a Groq panel (`qwen/qwen3.8-27b`), with a shared cap of 90 a day, 5 per visitor, the pause switch kept, and Groq's own limit treated like out of credit. The privacy text names Groq once its services agreement has been read.
- Decided: the UI redesign (item 3) comes before caption history (item 2), reversing the earlier order.
- Groq's services agreement (§4.2): it may not use inputs or outputs to train models unless the customer allows it; EU transfers are covered by the SCCs in its DPA. Open point: §3.6 says the DPA does not cover "Beta Services", which include products marked "preview", and the Qwen model is marked Preview.
- Built: the caption panel now uses Groq (`qwen/qwen3.8-27b`), 5 a day per visitor, 90 a day site-wide, pause switch `CAPTION_GROQ_PAUSED`. Claude's call: Groq's own 429 gives "Groq is busy, try again in a minute" rather than the resting message, because its limits are per minute as well as per day. The privacy policy and consent dialog name Groq; `CONSENT_VERSION` is now 3, because a new recipient of visitors' data needs fresh consent. The Hugging Face summarizer is unchanged.

## 2026-12-18: Terminal UI, first direction

Owner's words: "nono, wait. We do not think on "what should a recruiter take away in the first few seconds on the home page?".... forget about it. I woul add on buttons - smth in a style of far manager. Lets create a sample html with styles which contains all the elements we have in the app so far so we see everything at one place w/o changing current screens. No react, just html +css. As for the pallete - i would re-use the current one, let me know if objections"

- Decided: no "first few seconds" framing. Buttons in the style of Far Manager. Keep the current palette.
- Next: one plain HTML + CSS sample page (no React) showing every element the app has, in the new style, without touching the real screens.
- Sample built: `docs/design/terminal-ui-sample.html` (plain HTML + CSS, both themes, every element and state the app has). The palette is kept; Claude's two calls for text contrast: in dark mode, highlighted text uses the app's yellow accent (#e6b800, 5.3:1), because the app's red as text on teal is 2.1:1; in light mode, highlighted text uses a darker red (#a8391f, 5.6:1), because the app's red is 4.46:1, just under the 4.5:1 small text needs. Window lines use the text colour, because the light border colour is 1.3:1 and too faint for frames. Red stays the fill for default buttons and error boxes.

## 2026-12-19: Sample reviewed

Owner's words: "looks good, you can fix contrast issues. i would not use { Label } for a main action, only color is ok; the rest looks ok i think"

- Decided: the sample's direction is approved. The main action is marked by colour only, so it reads `[ Label ]` like every other button. The contrast fixes are approved.
- Contrast in the sample: all three fixes are in (the yellow highlight in dark, the darker red in light, frames in the text colour). The live app uses red as text only on hover (links, Home button) and for decorative icons; that goes away with the redesign, so the live screens are not changed now.

## 2026-12-19: Build the terminal UI

Owner's words: "of course A, wtf. we are in the FE business for a long time already. No need to write a plan. You can implement right away"

- Decided: approach A (shared building blocks, each screen rebuilt on them). No design doc or plan; the approved sample is the reference.
- Built: every screen now uses the shared blocks (`Button`, `Window`, `Checkbox`, `KeyBar`) and the `t-*` classes in `globals.css`. Claude's calls:
  - the key bar's numbers are labels only, not keyboard shortcuts, because single-key shortcuts clash with typing and screen-reader keys (WCAG 2.1.4);
  - no underlined hotkey letters, for the same reason;
  - the private-mode switch is now a `[x]` checkbox, and the summarizer's provider switch is a pair of `(•)` radio buttons;
  - a window that frames one form field uses its title as that field's label;
  - disabled main buttons turn grey rather than faded red;
  - Geist Sans is no longer loaded, because the whole UI is monospace;
  - the `/anim` scratch page is untouched;
  - the summarizer note now gives Hugging Face's real 10-a-day limit (it said "no cap").
- Two real bugs found while building, both fixed: the page scrolled on long chats, because screen-reader text inside unpositioned buttons stretched the page; and a label matched both a window and its text box.
- 2026-12-19, review of `b834105` (Groq) and `dbc4f18` (terminal UI) by a fresh reviewer. It found nothing critical; the logic is unchanged and the Groq key handling is sound. Fixed, each with a test that failed first:
  - the chat's copy button went unreadable on hover and focus, because a colour utility beat the button's inversion; a `quiet` button variant replaces it;
  - focus rings were under 2:1 on the inverted top bar and the current table row; inverted surfaces now switch the ring to their own text colour (one `--focus` variable);
  - text fields hid the focus outline, and buttons dropped theirs, so Windows high-contrast mode showed no focus; text fields keep the outline, buttons keep a transparent one;
  - the key bar ran off-screen on 360px phones with no scroll hint; below 640px it drops the numbers and shrinks the labels so all five fit.
- Also fixed:
  - screen readers no longer read the `[ ]`, `##`, `*` and `>` decorations;
  - the home page's "How it works" text no longer says Supabase or "no app-side cap";
  - a comment in `consts.ts` wrongly said a withdrawn Groq model shows the resting message.
- Deferred minors: scope item 17. The open Groq reasoning-output question is item 18.
- 2026-12-19, owner: "ok i pushed both repos. Back to ai-suites. I have added the grok api key to vercel". (Groq, not Grok.)
- Live check: one Groq caption of a test photo on ai-suite-seven.vercel.app returned a clean caption (HTTP 200, 4 of 5 left), with no `<think>` reasoning, so item 18 is closed.
- CI on `857a99b`:
  - the visual check failed as expected;
  - the format check failed on `docs/design/terminal-ui-sample.html`, now formatted;
  - the screenshots showed every story in a sans font. Cause: `body` used a bare `var(--font-geist-mono)`, which voids the whole rule wherever the variable is missing (Storybook; on the live site, if the font fails to load). Fixed with a fallback inside `var()`, and checked in the Storybook build: sans before, monospace after. Baselines wait for the next CI run.
- 2026-12-19, owner feedback: "issue: on text summarizer and on chat pages the previous component works differently. In one case it is a aselect, in other a collapsable. We need to use select (like on the chat page)". Claude agrees: one control, one behaviour. Plan: one shared `HistoryDropdown` (a list that floats over the page, as on the chat page) used by both pages; it also closes on Escape and on a click outside, as a select does, which neither did before.
- Built: `HistoryDropdown` (`src/components/term/HistoryDropdown.tsx`) replaces both accordions. It is a bar with `aria-expanded`, and the list floats over the page; Escape closes it and returns focus to the bar, and a click outside closes it. `@radix-ui/react-accordion` is no longer used and was removed. An e2e test checks that on both pages the content below stays put and that Escape closes the list; on the old code both tests failed. Item 19 is closed.
- 2026-12-19, owner feedback: "i think we need to replace this text: "Explore powerful, no-nonsense AI tools for summarizing text, analyzing resumes, and more. Built for clarity and function.". As this is not a real app, just experiments with different ai providers, etc". Claude agrees. Done:
  - the home intro now says it is a set of experiments with providers, not a product;
  - the page description that search results and link previews show ("A suite of AI tools for developers and enthusiasts") was reworded the same way.
- Open question raised: the "Resume Analyzer — Coming Soon" card promises a product feature, which doesn't fit "experiments" (scope item 20).
- 2026-12-19, owner: "yes, go ahead" (drop the Resume Analyzer card). Done:
  - the card is gone, and so is the "Coming Soon" layout and the `available` flag, since every tool left is live;
  - the README's roadmap section, whose only entry was the resume analyzer, is gone too.
    Item 20 is closed.
- 2026-12-19, owner bug report: "this demo image has lines when mouse hover. but there should not be any lines" (About page hero, the 3x3 tiled photo; screenshot shows thin light lines between the tiles once they join).
- Fixed: the seams on hover.
  - Cause: the joined picture was nine separate tiles of fractional size, and each one blends its edges with the page behind, which shows as hairlines.
  - Fix: on hover, one photo layer with the same crop fades in over the tiles, so there are no seams at any width or pixel density.
  - Test: `e2e/about-hero.spec.ts` swaps the photo for a solid colour and counts the pixels that differ.
    - Before the fix: 424 seam pixels at 1280px and at 1366px.
    - After the fix: 0.
    - At 390px it passed either way, because the tile sizes there are whole pixels.
    - Mutation check: hiding the layer makes the test fail again.
- 2026-12-19, owner: "change about content:" to "Senior Frontend Engineer / 10+ years building production web apps for enterprise clients in finance, insurance and real-time trading — React, TypeScript, SvelteKit, with a focus on performance and accessibility. This site is my playground for trying AI models side by side: what each does well, how fast it is and where it falls short. / LinkedIn · GitHub", with the links https://www.linkedin.com/in/rushanengalychev/ and https://github.com/madfrag. Done as given: the About page heading and text are replaced, and the "Explore My Work" button (it only led back home) is now the two links.
- 2026-12-19, owner pasted a production error from the chat: "Error: failed to pipe response … [cause]: Error: 404 The model `gpt-5-nano` has been deprecated … code: 'model_not_found'".
- Cause: OpenAI retired `gpt-5-nano` on 2026-12-11. The live chat broke, and summaries and OpenAI captions use the same model. The key's model list (`/v1/models`) includes `gpt-5.4-nano` and `gpt-6-luna`, and both captioned a test image. Claude picked `gpt-6-luna`, the newest small model and the least likely to be retired soon.
- Fixed:
  - the default model for chat, summaries and captions is now `gpt-6-luna`;
  - a retired model (404 `model_not_found`) now counts like running out of credit: the shared helper, renamed `isProviderUnavailable`, shows the resting message in chat, summaries and captions instead of breaking the chat stream. Both new tests failed first, and fail again without the rule.
  - Checked end to end on a local production build: a real chat answer streamed, and a real summary came back.
- Owner action: `.env.local` and `.env.prod` set `OPENAI_CHAT_MODEL` and `OPENAI_SUMMARY_MODEL` to `gpt-5-nano`; Vercel probably does too, and that overrides the code default. Change them to `gpt-6-luna`, or delete them (scope item 21).
- 2026-12-19, owner: "pipeline failed for some reason: … 54 failed … storybook visual regression …, also chat returns 200 {"type": "service.unavailable", …}". Both expected:
  - the visual job failed because every story changed. The 54 renders from CI run 50529364233 (commit `eb94600`) are stable across retries and use the monospace font, and are now the baselines;
  - the chat event is the new retired-model fallback working. The live site still asks for `gpt-5-nano`, so Vercel's `OPENAI_CHAT_MODEL` / `OPENAI_SUMMARY_MODEL` still need changing (item 21).
- 2026-12-19, owner: "ok it works. dod we update a system prompt with the changes we made? Also, can we put a cursor on the chat input when page loads?"
- Answer, and done:
  - The system prompt was out of date. It still listed "In progress: resume analyzer", called the site a showcase of engineering skills, and knew nothing of the terminal UI or the resting message for a retired model.
    - It now says the site is a set of experiments with AI providers, uses the About page's bio (stack and industries) and adds the GitHub profile.
    - It also describes the Far Manager-style look, all the model env vars with their defaults, and the resting message for a credit or retired-model failure.
    - `consts.test.ts` pins these facts.
  - The cursor now waits in the chat's message box on load and comes back after each answer, but only with a mouse or trackpad (`(pointer: fine)`). On touch screens it would open the on-screen keyboard unasked.
    - The unit test checks that touch screens are left alone; removing the pointer check makes it fail.
    - An e2e test checks the focus after an answer in a real browser (jsdom keeps focus on a disabled field, so a unit test can't see it); it failed before the fix.
