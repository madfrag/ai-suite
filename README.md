# AI Suite

![CI](https://github.com/madfrag/ai-suite/actions/workflows/ci.yml/badge.svg)

A collection of AI-powered tools built with Next.js 16, React 19, and TypeScript. Currently ships a streaming chatbot whose history stays in your browser, a multi-provider text summarizer, and an image captioner that compares three providers side by side.

**Live demo:** <https://ai-suite-seven.vercel.app>

---

## Features

### AI Chatbot

- Streaming responses via the OpenAI Responses API
- Chat history stored only in the visitor's browser (IndexedDB, through Dexie); this site's servers keep no messages
- Multiple chat sessions, with a "New Chat" button and a previous-sessions list that lazy-loads only when you open it (no fetching your entire history up front)
- Private mode: a switch on the chat page keeps the conversation in page memory only, not even saved in the browser
- Long sessions get compressed automatically: the browser sends its stored summary plus the messages it doesn't cover yet; past 10 uncovered messages the server folds all but the last 5 into a new rolling summary and streams it back for the browser to save
- No sign-up and no session cookie
- Per-IP daily message limit, to keep hosting costs bounded on a public demo

### Text Summarizer

- Dual-provider support: OpenAI and HuggingFace (`facebook/bart-large-cnn`)
- Toggle between providers to compare outputs — both stay visible once generated
- Save summaries in your browser (tagged with which provider produced them, the 50 newest are kept) and browse them in a read-only view later
- Per-IP daily limit on the OpenAI provider; HuggingFace has no limit here but is a free-tier API and may throttle on its own, in which case the UI surfaces a clear message rather than a generic error

> HuggingFace's BART model has a hard 1024-token context window, so input is
> truncated to ~3000 characters before it's sent. Long articles get summarized
> from an excerpt, not the full text. The OpenAI provider has no such limit.

### Image Caption Generator

- Upload one image and caption it with up to three providers side by side, each with its own button, result and daily limit: OpenAI vision, an open-weights vision model hosted on Hugging Face (through its OpenAI-compatible router), and a quantized model that runs in your browser
- The browser model (`Xenova/vit-gpt2-image-captioning`, ~246 MB) downloads only when the visitor clicks, with a progress bar, and runs in a Web Worker via transformers.js, so nothing is uploaded for that panel
- Images are downscaled to 1024px client-side, validated server-side (size, magic bytes), processed in memory and never stored
- The Hugging Face panel is billed per request (free Hugging Face accounts have no included inference credits), so it has a per-IP cap, a site-wide daily cap and a kill switch (`CAPTION_HUGGINGFACE_PAUSED`)

### Infrastructure

- Subdomain-based routing via Next.js middleware
- Supabase holds only the per-IP daily request counters, written by a server-only service-role client. The browser never talks to Supabase
- Dark/light theme, no flash of the wrong theme on load
- CI on every push/PR: lint, format check, type check, tests, then a build

---

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **UI:** React 19, Tailwind CSS v4, Radix UI
- **Language:** TypeScript
- **AI:** OpenAI API, HuggingFace Inference API (model names configurable, see below)
- **Storage:** IndexedDB in the browser (Dexie) for visitors' data; Supabase (PostgreSQL) for rate-limit counters only
- **Testing:** Vitest, React Testing Library
- **CI/CD:** GitHub Actions
- **Animation:** Framer Motion, GSAP
- **Deployment:** Vercel

---

## Getting Started

### Prerequisites

- Node.js 26+ (see `.nvmrc`)
- OpenAI API key
- Supabase project (for the rate-limit counters) — or run Supabase locally, see below
- HuggingFace API key (optional, used by the HuggingFace summarizer provider and the image captioner's Hugging Face panel; the captioner needs purchased Hugging Face inference credits)

### Setup

```bash
git clone https://github.com/madfrag/ai-suite.git
cd ai-suite
npm install
cp .env.example .env.local
```

Fill in `.env.local`. Required: `OPENAI_API_KEY`, `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`. Without the service-role key the rate limiter
can't reach Supabase, and the paid features answer 503. Everything else is optional:

- `OPENAI_CHAT_MODEL` / `OPENAI_SUMMARY_MODEL` — override the model used for chat vs. summarization independently. Both fall back to `gpt-5-nano` if unset (and log a warning saying so).
- `CHAT_DAILY_LIMIT` / `SUMMARIZE_DAILY_LIMIT` / `SUMMARIZE_HUGGINGFACE_DAILY_LIMIT` — per-IP daily caps, default to 30, 20 and 10. If the counter in Supabase can't be reached within 3 seconds, the paid features refuse requests (HTTP 503) rather than run without a cap.
- `OPENAI_CAPTION_MODEL` / `HUGGINGFACE_CAPTION_MODEL` — models for the image captioner's two server panels. They fall back to `gpt-5-nano` and `google/gemma-3-12b-it`.
- `CAPTION_OPENAI_DAILY_LIMIT` / `CAPTION_HUGGINGFACE_DAILY_LIMIT` — per-IP daily caps for captions, default to 15 and 10.
- `CAPTION_HUGGINGFACE_GLOBAL_DAILY_LIMIT` — site-wide daily cap on Hugging Face captions across all visitors, defaults to 100 (it is billed per request).
- `CAPTION_HUGGINGFACE_PAUSED` — set to `true` to pause the Hugging Face captioner without a code change. It is read when the server starts, so restart (or redeploy, on Vercel) for it to take effect.

### Database

Schema lives in `supabase/migrations/`. If you're running Supabase locally:

```bash
supabase start
supabase migration up
```

That gets you `api_rate_limits` and its `increment_rate_limit` function, only
callable with the service-role key. If you're pointing at a hosted Supabase
project instead, push the same migrations with `supabase db push`.

On the live site, deploy the code first and apply migrations after:
`20261218000000_drop_visitor_content_add_keepalive.sql` drops the old chat and
summary tables, which older code still reads.

**Keeping the free project awake.** Supabase pauses free projects after about a
week without activity. `.github/workflows/supabase-keepalive.yml` calls the
read-only `keepalive()` function every 3 days. Add `SUPABASE_URL` and
`SUPABASE_PUBLISHABLE_KEY` (public by design; GitHub never needs the service-role
key) as repository secrets, then run the workflow once by
hand from the Actions tab. GitHub turns scheduled workflows off in a repository
with no commits for 60 days; re-enable it there if that happens. If the
database still can't be reached, the paid features answer 503 with a friendly
message instead of running without a cap.

### Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Other scripts

```bash
npm run lint          # eslint
npm run format        # prettier --write
npm run format:check  # prettier --check
npm run type-check    # tsc --noEmit
npm run test          # vitest run
npm run build         # production build
```

---

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── caption/       # Image captions (OpenAI, Hugging Face)
│   │   ├── chat/send/     # Stateless chat streaming with a rolling summary
│   │   └── summarize/     # Multi-provider summarization
│   ├── chatbot/           # Chat UI with dynamic sessions
│   ├── summarizer/        # Summarizer page
│   └── layout.tsx
├── components/            # UI components (ChatUI, SummaryTabs, etc.)
├── lib/
│   ├── local-db/          # The browser database (Dexie): chats, saved summaries
│   ├── db/                # Server-only rate-limit counter (Supabase)
│   ├── supabase/          # Server-only Supabase admin client
│   └── chatbot/           # Chat payload validation, context and summary rules
└── middleware.ts          # Subdomain routing
```

---

## Roadmap

- [ ] Resume analyzer

---

## License

MIT
