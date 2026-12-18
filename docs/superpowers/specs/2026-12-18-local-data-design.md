# Visitors' data stays in the browser: design

Status: draft for the owner's review, 2026-12-18.
Scope: the first of three projects (see `docs/scope.md`). The caption history and the terminal-style UI get their own specs later.

## Why

AI Suite is a portfolio demo with no sign-in. Today every chat message, every chat summary and every saved article summary sits in a Supabase database in Ireland, tied to an anonymous session cookie. That is more than the site needs, and it is something a careful visitor would worry about. After this change the promise is simple: **what you write stays in your browser**. It is still sent to OpenAI or Hugging Face to get an answer, but this site never stores it.

The only thing left on the server is a daily request counter per IP address. It has to stay on the server, because a counter kept in the visitor's own browser could be wiped, and those counters are what cap the OpenAI and Hugging Face bills.

## Goals

- Chat messages, chat summaries and saved article summaries are stored in the browser's IndexedDB, a database built into every browser that keeps data on the device. The features stay the same as today: several chat sessions, the list of previous sessions, long chats that remember earlier context through a running summary, saved article summaries.
- Supabase holds only the rate-limit counters. Its content tables, the anonymous sign-in and the session cookie are removed.
- The free Supabase project is kept awake, and when it still cannot be reached, the features that cost money turn off with a friendly message instead of running without a cap (added by the owner on 2026-12-18).
- The Datenschutz page (German and English) and the consent dialog say what is now true.

## Non-goals

- Syncing chats between devices or browsers. A visitor's chats live in one browser profile, and clearing site data deletes them. That is the point.
- Exporting or importing chats.
- Moving data that already sits in Supabase. It gets deleted, not migrated (see "Removing the Supabase tables").
- The caption history and the terminal UI (later specs).

## Anti-goals

- Anything that makes the server read or keep a visitor's content again, including in logs. The route already logs token `usage` for captions, which is fine; it must never log message text.
- A database layer so elaborate it reads as a backend showcase. This is a frontend portfolio: one small, typed module is enough.

## Approaches considered

Once the history lives in the browser, the browser has to send it with each request, and someone has to keep the running summary that stands in for older messages.

|                | How it works                                                                                                                                                                                                             | Trade-off                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| **A (chosen)** | Each request carries the stored summary plus the messages the summary does not yet cover. When the summary needs refreshing, the server writes a new one and sends it back in the same stream, and the browser saves it. | The server holds nothing. It reuses the private-mode path, which already sends history this way. |
| B              | Send only the last 20 messages and drop the summary.                                                                                                                                                                     | Simplest, but loses long-context memory, which is a good thing to show in an interview.          |
| C              | The browser calls a separate `/api/chat/summarize` endpoint when a chat gets long.                                                                                                                                       | An extra endpoint and rate-limit key, and two requests where one does today.                     |

The owner chose A on 2026-12-18.

## How it works

### The browser database

The wrapper is **Dexie** (my call; the owner has not objected). Plain IndexedDB has an awkward event-based API. Dexie wraps it in promises, handles schema versions, and its `useLiveQuery` hook re-renders a component when the data it reads changes. That last part is what lets the session list update itself without a manual refetch. It adds about 30 KB gzip, inside the bundle budget.

One database, `ai-suite`, version 1, defined in a single module `src/lib/local-db/` that is the only code that touches Dexie. Tables:

- `chatSessions`: `id` (the UUID from the URL), `title` (the first user message, cut to ~80 characters), `createdAt`, `updatedAt`, `summary` (text or null), `summarizedCount` (how many of the session's messages the summary covers; 0 at first). Indexed by `updatedAt` for the session list, newest first.
- `chatMessages`: auto-increment `id`, `sessionId`, `role` (`user` or `assistant`), `content`, `createdAt`. Compound index `[sessionId+createdAt]`, so one session's messages load in order.
- `articleSummaries`: auto-increment `id`, `original`, `summary`, `provider` (`openai` or `huggingface`), `createdAt`. Indexed by `createdAt`. Kept to the 50 newest, as the server did.

The caption project will add its table as version 2 of the same database.

### Sending a chat message

```mermaid
sequenceDiagram
    participant UI as Chat page
    participant DB as IndexedDB (browser)
    participant API as /api/chat/send
    participant AI as OpenAI
    UI->>DB: save the user's message (session created on first message)
    UI->>DB: read summary and messages not yet summarized
    UI->>API: summary + uncovered messages
    API->>API: check the IP's daily limit (Supabase counter)
    opt more than 10 uncovered messages
        API->>AI: summarize old summary + all but the last 5
        API-->>UI: summary.completed with the new text and how many it covers
        UI->>DB: store the new summary
    end
    API->>AI: system prompt + summary + last messages
    AI-->>API: streamed answer
    API-->>UI: streamed answer
    UI->>DB: save the assistant's message when the stream completes
```

In order:

1. The visitor sends a message. The page saves it to `chatMessages`. If this is the session's first message, it also creates the `chatSessions` row with the message as the title.
2. The page sends `/api/chat/send` a body of `{ summary, messages }`. `summary` is the stored summary (or null). `messages` holds the session's messages after the first `summarizedCount` of them, at most 20.
3. The server checks the daily limit, as now, then validates the body with the existing private-mode validator (`parsePrivateMessages`, renamed since every chat now works this way). A summary longer than a fixed cap (8,000 characters) is rejected.
4. The summary is **rolling**. When more than 10 messages are uncovered, the server summarizes the old summary together with all uncovered messages except the last 5. It then streams a `summary.completed` event carrying the new summary text and `covered` (how many of the sent messages it now includes). The browser stores the summary and adds `covered` to `summarizedCount`. The thresholds reuse `RECENT_WINDOW = 5` and `SUMMARIZE_EVERY = 5` from `src/lib/chatbot/summarize.ts`, whose rule changes from "total count" to "uncovered count".
5. The model gets the system prompt, the summary if there is one, and the messages the summary does not cover. Right after a refresh that is the last 5; otherwise at most 10. (Changed while planning: sending only the last 5 whenever a summary exists would silently drop up to 5 messages that no summary covers yet.)
6. When the stream completes, the page saves the assistant's full answer. If the stream fails partway, nothing is saved for the assistant and the error shows as today.

Why rolling: the server no longer sees the whole history, so it cannot summarize "everything before the last 5" as it does now. Folding the old summary into the new one keeps each request small no matter how long the chat gets.

### Private mode

Private mode stays and sends exactly the same request. The only difference is that the page never writes to IndexedDB: messages and the summary are kept in component state and lost on reload, with the existing warning before the page closes. Its label changes from "not stored on the server" to "not saved, even in this browser".

### Saved article summaries

The summarizer's Save button writes to `articleSummaries`, and its saved tab reads from there with `useLiveQuery`. The two server routes go.

### What is removed

- API routes: `/api/chat/history`, `/api/chat/sessions`, `/api/auth/anonymous`, `/api/save-summary`, `/api/summaries`.
- `src/components/auth/anonymous-auth-provider.tsx` and its use in `ConsentGate`. The consent dialog stays, since text is still sent to OpenAI and Hugging Face, but it no longer waits for a session.
- `src/lib/chatbot/messages.server.ts`; the chat, summary and article functions in `src/lib/db/supabase.server-side.ts`; `src/lib/supabase/server.ts` (the cookie-based client), and with it the `@supabase/ssr` package and the `SUPABASE_PUBLISHABLE_KEY` variable.
- Kept: `src/lib/supabase/admin.ts`, `incrementRateLimit` and `src/lib/rate-limit.ts`, with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

### When Supabase is down: paid features turn off

Supabase's free tier pauses a project after about a week without activity. Since the rate-limit counters are now Supabase's only job, a paused or failing database matters only for the features that cost the owner money: the chat, the summarizer and the two server captioners (OpenAI and Hugging Face).

Today `checkRateLimit` in `src/lib/rate-limit.ts` lets a request through when the counter call fails. That means an outage removes every spending cap, and an automated security review flagged it on the captioner commit (`abea3a9`). The rule changes to **fail closed**: if the counter cannot be read and incremented within **3 seconds**, the request is refused. A paused database tends to hang rather than error, and the timeout keeps visitors from waiting.

When a paid route is refused this way it answers HTTP 503 with a body such as `{ "error": "...", "reason": "unavailable" }`, kept apart from the 429 for "daily limit reached". The page shows a plain message along the lines of "This part of the demo is resting right now. The in-browser captioner and your saved chats still work." The exact wording is the builder's call, matching the existing limit messages. What costs nothing keeps working: the in-browser captioner, the chat history and saved summaries in IndexedDB, and every static page.

### Keeping Supabase awake

A scheduled GitHub Actions workflow, `.github/workflows/supabase-keepalive.yml`, runs every 3 days and on demand (`workflow_dispatch`). It makes one real database query through Supabase's REST API with the service role key: a `POST` to `/rest/v1/rpc/` for a small read-only function. A request that only touches the API gateway may not count as activity, so it has to reach the database. The workflow fails if the answer is not 200, so a paused project shows up as a red run in GitHub.

It needs two repository secrets, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which the owner adds in GitHub. The read-only function is added in the same migration that drops the content tables. It returns a constant, so the job never writes or reads visitor data. GitHub turns off scheduled workflows in a repository that has had no commits for 60 days, and the README notes this.

### Removing the Supabase tables

A new migration drops `chatbot_messages`, `chat_session_summary`, `articles_summary` and `get_chat_session_previews()`, leaving only `api_rate_limits` and its function. The live demo's existing rows are deleted, not moved. They are tied to anonymous cookies, so they could not be matched to visitors' browsers anyway, and keeping them would contradict the reason for this change. The owner applies the migration to the hosted project (`supabase db push`) when deploying. Order matters on the live site: deploy the new code first, then apply the migration, because the old code still reads those tables. Anonymous sign-ins can then be turned off in the Supabase dashboard. The README's setup section and `.env.example` drop what no longer applies. (Builder's note, my call.)

### Legal text and consent

- Datenschutz, in both languages: remove "b) Anonymous sessions (Supabase Auth)" and rewrite "e) Storage in Supabase". The new text says that chats and saved summaries are stored only in the visitor's browser (IndexedDB), that this site's servers do not keep them, and that clearing site data deletes them. It also says the server keeps a daily request counter per IP address in Supabase (EU) and what that counter is for. Then renumber the sections. The wording should be checked by the owner. It is not legal advice.
- Consent dialog: drop the sentence about the anonymous session cookie and say where chats are kept.

## Tests

- The local database module is tested with `fake-indexeddb` under Vitest (a new dev dependency).
- The send route: the summary is refreshed at the right uncovered counts and `covered` is reported correctly; an oversized summary is rejected; no database call is made for content.
- `ChatUI`: a message is saved before sending; the assistant message is saved when the stream completes; private mode writes nothing.
- `checkRateLimit`: an error or a call slower than 3 seconds refuses the request, and every paid route returns 503 with `reason: "unavailable"`. A test proves the old fail-open code would let the request through.
- The existing e2e smoke and a11y specs keep passing. The smoke test should now reload a chat page and see the earlier messages, proving they come from the browser.

## Before building

The image captioner is still uncommitted, and this work touches the same files (`package.json`, `src/lib/consts.ts`, the README). The captioner should be committed first so the two changes do not mix.

## Left to the builder

- How the database module's functions are named and split.
- Whether the session list uses `useLiveQuery` directly or through a small hook.
- How `ConsentGate` is simplified once the auth provider is gone.
