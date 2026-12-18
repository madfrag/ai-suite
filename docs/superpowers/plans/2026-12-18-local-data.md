# Visitors' Data in the Browser: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chat messages, chat summaries and saved article summaries live in the visitor's IndexedDB. Supabase keeps only the rate-limit counters, is kept awake by a scheduled job, and the paid features refuse requests when it cannot be reached.

**Architecture:** One small Dexie module (`src/lib/local-db/`) is the only code that touches IndexedDB. The chat route becomes stateless: the browser sends the stored summary and the messages the summary does not cover, and the route streams back a refreshed rolling summary when one is due. `checkRateLimit` fails closed with a 3-second timeout, and every paid route turns "unavailable" into a 503.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Dexie 4 + `dexie-react-hooks`, `fake-indexeddb` (tests), Vitest, Playwright, Supabase (rate limits only), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-18-local-data-design.md`

## Global Constraints

- Node 24.14.0 (`.nvmrc`). Run every command with that Node on PATH.
- The server never stores or logs a visitor's message, summary or article text.
- Message validation limits stay as in `src/lib/chatbot/private.ts`: at most 20 messages, each at most 8,000 characters; the last message must be from `user`. A summary is at most 8,000 characters.
- Rolling summary thresholds: `RECENT_WINDOW = 5`, `SUMMARIZE_EVERY = 5`. A refresh is due when more than 10 messages are uncovered.
- Rate-limit counter timeout: 3,000 ms. On error or timeout the request is refused with HTTP 503 and `{ "error": <message>, "reason": "unavailable" }`. "Daily limit reached" stays HTTP 429.
- Saved article summaries are capped at the 50 newest.
- IndexedDB database name `ai-suite`, version 1.
- Commit on `main`. Never stage `.agents/` or `skills-lock.json` (the owner's files).
- Checks that must pass before the last task closes: `npm run lint -- --max-warnings=0`, `npm run type-check`, `npm test`, `npm run test:e2e`, and prettier on changed files.

## Review Focus

1. **A chat longer than 20 uncovered messages** (for example after several failed summary refreshes): the browser sends only the last 20, so the `covered` count the server returns refers to the sent slice, not to the session. Expected: `summarizedCount` becomes `firstIndex + covered`, never just `+ covered`. Pinned in Task 2 (`applySummary` test) and Task 4.
2. **The stream fails halfway** (network drop, OpenAI error): the user's message is saved and no partial assistant message is saved. On reload the chat shows the question without an answer, and the visitor can send again. Pinned in Task 4.
3. **Two tabs on the same chat:** both write to the same session. Expected: no crash and messages ordered by `createdAt`. The session list updates live in both tabs. Pinned in Task 2 (ordering test).
4. **A visitor whose browser blocks IndexedDB** (some private-browsing modes, or storage turned off): Dexie rejects on open. Expected: the chat still works for that page view, as if private mode were on, with a one-line note that history cannot be saved in this browser. Pinned in Task 4.
5. **Supabase is paused in the middle of a session:** the next paid request gets the 503 and the page shows the "resting" message in the same place as the daily-limit message, while the saved history stays visible. Pinned in Task 1 (route tests) and Task 4 (UI shows `error`).

---

### Task 1: Fail-closed rate limiter with a timeout

**Files:**

- Modify: `src/lib/rate-limit.ts`, `src/lib/db/supabase.server-side.ts` (`incrementRateLimit` takes an `AbortSignal`)
- Modify: `src/app/api/chat/send/route.ts` (limit check only), `src/app/api/summarize/route.ts`, `src/app/api/caption/route.ts`
- Test: `src/lib/rate-limit.test.ts`, `src/app/api/caption/route.test.ts`, `src/app/api/summarize/route.test.ts`, `src/app/api/chat/send/route.test.ts`

**Interfaces:**

- Produces:
  - `type RateLimitResult = { status: 'allowed'; count: number } | { status: 'limited'; count: number } | { status: 'unavailable' }`
  - `checkRateLimit({ ipAddress, endpoint, limit }): Promise<RateLimitResult>`
  - `RATE_LIMIT_TIMEOUT_MS = 3000`
  - `SERVICE_UNAVAILABLE_MESSAGE = 'This part of the demo is resting right now. The in-browser captioner and your saved chats still work.'`
  - `unavailableResponse(extra?: Record<string, unknown>): NextResponse`, which gives 503 with `{ error: SERVICE_UNAVAILABLE_MESSAGE, reason: 'unavailable', ...extra }`

- [ ] **Step 1: Write the failing tests** in `src/lib/rate-limit.test.ts`, mocking `@/lib/db/supabase.server-side`:
  - `'refuses the request when the counter call errors'`: `incrementRateLimit` resolves `{ data: null, error: { message: 'x' } }` → `{ status: 'unavailable' }`.
  - `'refuses the request when the counter call rejects'` → `{ status: 'unavailable' }`.
  - `'refuses the request when the counter takes longer than 3 seconds'`: with fake timers, `incrementRateLimit` never resolves; advance 3,000 ms → `{ status: 'unavailable' }`, and the `AbortSignal` passed in is aborted.
  - `'allows under the limit and limits over it'`: count 3 with limit 3 → `allowed`; count 4 → `limited`.
- [ ] **Step 2: Run them and see them fail.** `npx vitest run src/lib/rate-limit.test.ts`. Expected: the new tests FAIL (the current code returns `{ allowed: true }` on error).
- [ ] **Step 3: Implement.** In `incrementRateLimit`, pass the signal with the Supabase query builder's `.abortSignal(signal)`. In `checkRateLimit`, use `AbortSignal.timeout(RATE_LIMIT_TIMEOUT_MS)` and treat any error, rejection or abort as `unavailable`. Log the error without the IP address.
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Route tests.** For each paid route, add `'answers 503 with reason "unavailable" when the counter is unavailable'` with `checkRateLimit` mocked to `{ status: 'unavailable' }`. Assert the status is 503, `body.reason === 'unavailable'`, and no OpenAI or Hugging Face call was made. For captions, cover both the per-IP check and the site-wide Hugging Face check (the second call returns `unavailable`). Update the existing mocks from `{ allowed, count }` to the new shape. Run and see them fail, then switch the routes to `result.status` and `unavailableResponse()`. The caption route keeps its `fail()` shape: `unavailableResponse({ limit })`, so the panel keeps its last count. Run and see them pass.
- [ ] **Step 6: Hugging Face summarizer limit (owner, 2026-12-18).** Add `SUMMARIZE_HUGGINGFACE_DAILY_LIMIT` (default 10) to `src/lib/consts.ts` via `resolveNumberEnv`, and to `.env.example` and the README. In `src/app/api/summarize/route.ts`, the `huggingface` provider calls `checkRateLimit` with endpoint `summarize-huggingface`. Test first: `'limits the Hugging Face summarizer per IP'` (`limited` → 429 with "Daily Hugging Face summary limit reached (10/day). Try again tomorrow.") and `'answers 503 for Hugging Face when the counter is unavailable'`.
- [ ] **Step 7: Commit.** `git commit -m "Refuse paid requests when the rate-limit counter is unavailable"`, naming in the body the security finding on `abea3a9` that this closes.

### Task 2: Local database module

**Files:**

- Create: `src/lib/local-db/db.ts` (Dexie schema), `src/lib/local-db/chat.ts`, `src/lib/local-db/article-summaries.ts`, `src/lib/chatbot/context.ts`
- Test: `src/lib/local-db/chat.test.ts`, `src/lib/local-db/article-summaries.test.ts`, `src/lib/chatbot/context.test.ts`
- Modify: `package.json` (add `dexie`, `dexie-react-hooks`; dev `fake-indexeddb`)

**Interfaces:**

- Produces:
  - `type ChatTurn = { role: 'user' | 'assistant'; content: string }` (in `context.ts`, re-exported where needed)
  - `buildChatContext(all: ChatTurn[], summary: string | null, summarizedCount: number): { summary: string | null; messages: ChatTurn[]; firstIndex: number }`. A pure function: takes `all.slice(summarizedCount)`, keeps the last 20, and sets `firstIndex` to the session index of `messages[0]`. Shared by IndexedDB and private mode.
  - `chat.ts`:
    - `addChatMessage(sessionId: string, turn: ChatTurn): Promise<void>`. The first message creates the `chatSessions` row (`title` = first 80 characters, `summary: null`, `summarizedCount: 0`). Every message bumps `updatedAt`.
    - `getChatMessages(sessionId): Promise<ChatTurn[]>`, ordered by `createdAt`.
    - `getChatContext(sessionId): Promise<ReturnType<typeof buildChatContext>>`
    - `applySummary(sessionId, summary: string, summarizedCount: number): Promise<void>`. It sets the absolute count; the caller passes `firstIndex + covered`.
    - `useChatSessions(): { id: string; title: string; updatedAt: number }[] | undefined`, newest first, via `useLiveQuery`.
  - `article-summaries.ts`:
    - `type SavedArticleSummary = { id: number; original: string; summary: string; provider: 'openai' | 'huggingface'; createdAt: number }`
    - `saveArticleSummary(input: Omit<SavedArticleSummary, 'id' | 'createdAt'>): Promise<void>`, which deletes everything past the 50 newest in the same transaction.
    - `useArticleSummaries(): SavedArticleSummary[] | undefined`, newest first.

- [ ] **Step 1: Install.** `npm install dexie dexie-react-hooks && npm install -D fake-indexeddb`.
- [ ] **Step 2: Write the failing tests.** Each test file starts with `import 'fake-indexeddb/auto'` and clears the tables in `beforeEach`.
  - `context.test.ts`: `'sends everything when nothing is summarized'`; `'skips summarized messages'` (12 messages, `summarizedCount` 7 → 5 messages, `firstIndex` 7); `'keeps only the last 20 uncovered'` (30 messages, count 0 → 20 messages, `firstIndex` 10).
  - `chat.test.ts`: `'creates the session with a title on the first message'` (a 100-character message → 80-character title); `'returns messages in the order they were written'` (two writes in quick succession, Review Focus 3); `'applySummary stores the absolute count'` (30 messages, `getChatContext` → `firstIndex` 10; `applySummary(id, 's', 10 + 15)` → next `getChatContext` gives 5 messages and summary `'s'`; Review Focus 1); `'lists sessions newest first'`.
  - `article-summaries.test.ts`: `'keeps only the 50 newest'` (save 52 → 50 remain, the two oldest are gone).
- [ ] **Step 3: Run them and see them fail** (modules missing).
- [ ] **Step 4: Implement.** `db.ts` exports one `Dexie` instance named `ai-suite`, version 1, with stores `chatSessions: 'id, updatedAt'`, `chatMessages: '++id, [sessionId+createdAt]'`, `articleSummaries: '++id, createdAt'`. Use `Date.now()` for timestamps. If two writes land in the same millisecond, the auto-increment `id` breaks the tie, so sort by `[sessionId+createdAt]` and then by `id`.
- [ ] **Step 5: Run them and see them pass.** Then `npm run build` and `npm run check:bundle-size`. Expected: still within budget.
- [ ] **Step 6: Commit.** `"Add the browser database (Dexie) for chats and saved summaries"`.

### Task 3: Stateless chat route with a rolling summary

**Files:**

- Rename: `src/lib/chatbot/private.ts` → `src/lib/chatbot/payload.ts` (and its test)
- Modify: `src/lib/chatbot/summarize.ts` (+ test), `src/app/api/chat/send/route.ts` (+ test)
- Delete: `src/lib/chatbot/messages.server.ts`, `src/app/api/chat/history/`, `src/app/api/chat/sessions/`, and the chat and summary functions in `src/lib/db/supabase.server-side.ts`

**Interfaces:**

- Consumes: `RateLimitResult` and `unavailableResponse` (Task 1), `ChatTurn` (Task 2).
- Produces:
  - `parseChatMessages(value: unknown): ChatTurn[] | null`, the old `parsePrivateMessages` renamed, same rules.
  - `parseSummary(value: unknown): string | null | undefined`. It returns `null` for null or missing, the string if it is at most 8,000 characters, and `undefined` (invalid) otherwise.
  - `shouldRefreshSummary(uncoveredCount: number): boolean`, which is true when `uncoveredCount > RECENT_WINDOW + SUMMARIZE_EVERY`.
  - Request body: `{ summary: string | null, messages: ChatTurn[] }`.
  - New stream event: `{ type: 'summary.completed', summary?: string, covered?: number }`. `summary` and `covered` are present only when the refresh worked. `covered = messages.length - RECENT_WINDOW`.

- [ ] **Step 1: Write the failing tests.**
  - `summarize.test.ts`: `shouldRefreshSummary(10) === false`, `shouldRefreshSummary(11) === true`.
  - `payload.test.ts`: keep the old cases under the new name; add `parseSummary('x'.repeat(8001)) === undefined` and `parseSummary(null) === null`.
  - `route.test.ts` (remove the `messages.server` mock):
    - `'rejects an oversized summary with 400'`
    - `'does not summarize at 10 uncovered messages'`: one OpenAI call; the input holds the system prompt, the stored summary as a system message, and all 10 messages.
    - `'refreshes at 11 uncovered messages'`: the first OpenAI call's input contains the old summary and messages 1 to 6; the stream contains `summary.completed` with the new summary and `covered: 6`; the second call gets the new summary plus the last 5 messages.
    - `'still answers when the refresh fails'`: the summarize call rejects → `summary.completed` without `summary`, and the answer is still streamed using the old summary and all messages.
    - `'never logs message content'`: spy on `console.error` and `console.log`, then assert no call contains the message text.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** The route has a single code path, with no `private` flag and no database. The summarize prompt receives `Previous summary:\n<summary>\n\n` (when there is one) followed by the transcript of `messages.slice(0, -RECENT_WINDOW)`. The model input is: the system prompt, the summary (new or old) as a system message, and the messages it does not cover. Delete the listed files and functions.
- [ ] **Step 4: Run the tests and see them pass.** Run `npm run type-check` too. Expected: it now fails only in `ChatUI.tsx` (fixed in Task 4).
- [ ] **Step 5: Commit together with Task 4.** The app does not type-check between them.

### Task 4: Chat page on the browser database

**Files:**

- Modify: `src/components/ChatUI.tsx`
- Create: `src/components/ChatUI.test.tsx`
- Modify: `e2e/smoke.spec.ts` (chatbot flow), `e2e/a11y.spec.ts` only if a mock route name changes

**Interfaces:**

- Consumes: `addChatMessage`, `getChatMessages`, `getChatContext`, `applySummary`, `useChatSessions` (Task 2); `buildChatContext` (Task 2) for private mode; the request body and `summary.completed` event (Task 3).

- [ ] **Step 1: Write the failing tests** in `ChatUI.test.tsx`, using `fake-indexeddb/auto`, a mocked `fetch` returning an NDJSON stream, and a mocked `useParams` giving a fixed UUID:
  - `'saves the user message before sending'`: when `fetch` is called, `getChatMessages(id)` already holds the user turn.
  - `'saves the assistant answer when the stream completes'`
  - `'saves no partial answer when the stream breaks'`: the stream errors after one delta. Only the user turn is stored, and an error shows (Review Focus 2).
  - `'stores a refreshed summary at the absolute index'`: seed 30 messages, then the stream sends `summary.completed` with `covered: 15`. Stored `summarizedCount` = 10 + 15 (Review Focus 1).
  - `'private mode writes nothing'`: toggle private, send. The `chatMessages` table stays empty.
  - `'falls back to unsaved chat when IndexedDB cannot open'`: make `db.open` reject. Sending still works and the note "History can't be saved in this browser." is shown (Review Focus 4).
  - `'shows the resting message on 503'`: `fetch` returns 503 with `SERVICE_UNAVAILABLE_MESSAGE`. That text is shown and earlier messages stay on screen (Review Focus 5).
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Load messages with `getChatMessages` on session change; skip the load in private mode or when storage is unavailable. The session list uses `useChatSessions()` instead of `fetch('/api/chat/sessions')`, and links stay `/chatbot/<id>` with the title as text. Private mode keeps `summary` and `summarizedCount` in component state and builds its body with `buildChatContext`. Saved mode uses `getChatContext`. On `summary.completed` with `summary`, call `applySummary(id, summary, firstIndex + covered)`, or update state in private mode. Change the private-mode note to "Not saved, even in this browser."
- [ ] **Step 4: Run the tests and see them pass.** Then update the chatbot e2e flow: drop the `**/api/chat/history*` mock. Add `'a reload shows the earlier messages from this browser'`: mock `/api/chat/send`, send one message, reload, and expect both messages visible. Run `npx playwright test e2e/smoke.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit Tasks 3 and 4.** `"Keep chats in the browser; the chat route stores nothing"`.

### Task 5: Saved article summaries in the browser

**Files:**

- Modify: `src/components/SummaryTabs.tsx`, `src/components/SummaryTabs.test.tsx`
- Delete: `src/app/api/save-summary/` (route and test), `src/app/api/summaries/`

**Interfaces:**

- Consumes: `saveArticleSummary`, `useArticleSummaries`, `SavedArticleSummary` (Task 2).

- [ ] **Step 1: Change the tests.** Replace the two `fetch` expectations with `'saves to this browser'` (after Save, `useArticleSummaries` lists the item) and `'lists saved summaries newest first'`. Use `fake-indexeddb/auto`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Swap the two fetches for the module calls, map `createdAt` where the UI used `created_at`, and delete the routes.
- [ ] **Step 4: Run them and see them pass.** Also run the summarizer e2e flows.
- [ ] **Step 5: Commit.** `"Keep saved article summaries in the browser"`.

### Task 6: Remove anonymous sign-in and the cookie client

**Files:**

- Create: `src/components/consent-provider.tsx` (`ConsentContext`, `ConsentProvider`)
- Delete: `src/components/auth/`, `src/app/api/auth/`, `src/lib/supabase/server.ts`
- Modify: `src/lib/providers.tsx`, `src/components/ConsentGate.tsx` (+ test), `src/lib/db/db.server-side.ts` (if it is now a one-line passthrough, delete it and import `supabaseDb` directly in `rate-limit.ts`), `package.json` (remove `@supabase/ssr`), `.env.example` (remove `SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_DB_PROVIDER`), `README.md` (setup: Supabase now only stores the rate limits)

**Interfaces:**

- Produces: `ConsentContext: React.Context<{ consent: ConsentStatus }>`. `ConsentGate` renders its children as soon as `consent === 'granted'`, with no `loading`.

- [ ] **Step 1: Change `ConsentGate.test.tsx`.** Remove the `'/api/auth/anonymous'` expectation and add `'renders the tool right after consent, with no network call'` (no `fetch` call at all).
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Implement.** Move the `useSyncExternalStore` consent logic from the old provider into `ConsentProvider`. In the dialog text, remove the sentence about the anonymous session cookie. Say that chats and saved summaries stay in this browser, and that text is still sent to OpenAI or Hugging Face to get an answer. Then `npm uninstall @supabase/ssr`.
- [ ] **Step 4: Run** `npm test`, `npm run type-check`, `npm run lint -- --max-warnings=0`, and `grep -rn "supabase/server\|signInAnonymously\|PUBLISHABLE" src`. Expected: all pass and the grep prints nothing.
- [ ] **Step 5: Commit.** `"Remove anonymous sign-in; Supabase keeps only the rate limits"`.

### Task 7: Drop the content tables and keep Supabase awake

**Files:**

- Create: `supabase/migrations/20261218000000_drop_visitor_content_add_keepalive.sql`, `.github/workflows/supabase-keepalive.yml`
- Modify: `README.md` (deploy order; the keep-alive job and its two secrets; the 60-day note)

**Interfaces:**

- Produces: SQL function `public.keepalive() returns integer` (returns `1`, `language sql`, `stable`). `EXECUTE` is revoked from `public`, `anon` and `authenticated`, and granted to `service_role` only, matching `20260909000000_lock_down_rate_limit_rpc.sql`.

- [ ] **Step 1: Write the migration.** Drop `public.get_chat_session_previews()`, `public.chat_session_summary`, `public.chatbot_messages` and `public.articles_summary` (with `if exists ... cascade`), then create `keepalive()` and its grants.
- [ ] **Step 2: Verify it locally.** `supabase start && supabase db reset`. Expected: every migration applies, `\dt public.*` lists only `api_rate_limits`, and `curl -s -X POST "$LOCAL_URL/rest/v1/rpc/keepalive" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY"` prints `1`. With the anon key it returns a permission error.
- [ ] **Step 3: Write the workflow.** Triggers: `schedule: - cron: '17 6 */3 * *'` and `workflow_dispatch`. One job, `runs-on: ubuntu-latest`, `timeout-minutes: 5`, `permissions: {}`. One step runs `curl --fail-with-body -sS -X POST "$SUPABASE_URL/rest/v1/rpc/keepalive"` with the `apikey` and `Authorization: Bearer` headers from `secrets.SUPABASE_SERVICE_ROLE_KEY`, and `env: SUPABASE_URL: ${{ secrets.SUPABASE_URL }}`. A non-2xx answer fails the run.
- [ ] **Step 4: Check the workflow's syntax.** Run `npx --yes action-validator .github/workflows/supabase-keepalive.yml`, or `actionlint` if it is installed. Expected: no errors.
- [ ] **Step 5: Commit.** `"Drop visitor content tables; keep the free Supabase project awake"`. The owner runs `supabase db push` after deploying the code, adds the two secrets, and runs the workflow once by hand.

### Task 8: Privacy policy and consent version

**Files:**

- Modify: `src/app/datenschutz/page.tsx` (DE and EN), `src/lib/consent.ts` (`CONSENT_VERSION = 2`), `e2e/legal-pages.spec.ts` and `e2e/consent.spec.ts` if they assert the old text

- [ ] **Step 1: Rewrite the text.** Remove section b ("Anonyme Sitzungen (Supabase Auth)" / "Anonymous sessions (Supabase Auth)"). Rewrite section e as "Speicherung in Ihrem Browser" / "Storage in your browser": chats and saved summaries are kept only in IndexedDB on the visitor's device, this site's servers do not keep them, and clearing site data deletes them. Add a short paragraph: the server stores a daily request counter per IP address in Supabase (EU, Ireland) to cap costs. Give its legal basis in the same style as the page's other sections, and say that counters are kept per day. Renumber the sections that follow.
- [ ] **Step 2: Bump `CONSENT_VERSION` to 2,** so returning visitors see the existing "We've updated our privacy policy" notice.
- [ ] **Step 3: Run** `npx playwright test e2e/legal-pages.spec.ts e2e/consent.spec.ts e2e/a11y.spec.ts`. Expected: PASS. Update an assertion only where it quoted removed text.
- [ ] **Step 4: Commit.** `"Privacy policy: content stays in the browser"`. In the report, tell the owner the wording needs their legal check.

### Task 9: Full verification

- [ ] **Step 1:** Run `npm run lint -- --max-warnings=0`, `npm run type-check`, `npm test`, `npm run build`, `npm run check:bundle-size`, `npx playwright test`, and `npx prettier --check` on every changed file. Expected: all pass.
- [ ] **Step 2: Check by hand with `npm run dev`.** Chat twice, reload, and see both messages. Open the session list and see the chat titled with the first message. Turn on private mode, chat, reload, and the chat is gone. Save a summary in the summarizer, reload, and it is listed. Stop local Supabase (`supabase stop`), send a chat message, and see the resting message within about 3 seconds. The in-browser captioner still works.
- [ ] **Step 3: Update the docs.** In `docs/scope.md`, mark item 1 closed with the commit hashes. In `docs/log.md`, add the results and what the owner must do on deploy (code first, then `supabase db push`, the two GitHub secrets, one manual run of the keep-alive, and turning off anonymous sign-ins in the dashboard). Commit.
