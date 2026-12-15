# RepMe

Your professional representative. RepMe researches real people in your city, **evaluates the opportunity before writing anything**, explains why both sides win, and drafts a source-backed first message you can review, edit, approve and copy. It also knows how to say no: high-scoring candidates that fail a gate are rejected with the reason shown.

> Built for the Supabase Builder Day hackathon (Rosario). V1 = Networking. Nothing is ever sent automatically: you can copy the approved draft, or (once Gmail is connected in Settings) send it yourself with an explicit confirmation. RepMe never sends without that click.

## What is real vs. not (honest status)

| Area | Status |
|---|---|
| Supabase Auth (email + password, JWT validated server-side, no public signup) | Real |
| Supabase Storage (private `avatars` bucket, RLS, signed URLs) | Real |
| Supabase Postgres (4 tables + RLS: profiles, runs, opportunities, events) | Real |
| Web research (OpenAI Responses API + `web_search`) and structured evaluation | Real |
| Deterministic scoring + gates in TypeScript (the model never decides the ranking) | Real |
| Editor, versioned approval (compare-and-swap), authorized copy, `exported` event | Real |
| UI: Opportunities (recommendation hero, mutual-value diagram, evidence, scoring + gates, outreach editor), Profile & mission with Storage photo, responsive (mobile app-like) | Real, connected to the live API |
| Interactive preview with fictional data (clearly labeled, no auth, no OpenAI cost) | Simulated, separate from live |
| CV import (PDF → editable profile suggestion, extracts embedded hyperlinks too) | Real |
| Own-WhatsApp link, manual contact, reply analysis, Business/Career modes, learning, Apollo | **Not in V1** |

- **CV import:** upload a PDF (≤5 MB, validated by MIME + `%PDF` signature) → one structured OpenAI call proposes profile fields → you review/edit → Save. The PDF is never stored; phone and email are not extracted.
- **New people every search:** each run excludes everyone evaluated before (enforced in code, not only in the prompt). If fewer than 3 new people are found, the list is topped up with the best people from earlier searches, so the screen is never empty. People without a published email are still shown (as *Pending contact details*); an email is only needed to draft and copy.
- **Affinity circles:** relevance is always derived from *your* goal, specialties and CV (nothing is hardcoded to a domain). Each person gets a topic-fit score and a circle: **Close match** (≥80), **Adjacent** (60–79) or **Community connector** (40–59, useful for introductions, never recommended first). The engine searches circle 1, then widens to circles 2 and 3 only if it did not find enough people, and the UI labels every result with its circle and score. A search-radius setting is planned.
- **Engine reliability:** if a search yields no recommendable person, the engine retries inside its time budget (contact enrichment on discovered people, then a fresh search). Persistence is row-safe (dedupe by person + row-by-row fallback). Gates are never relaxed.
- **Profile sheet (PDF):** "Descargar ficha (PDF)" (button and ⋯ menu of a person) opens the browser's print dialog with a two-page A4 sheet (score, criteria radar, why connect, cited findings with a generic source type, evidence confidence, timing, criteria met); save it with "Save as PDF". It is printed by the browser (no server PDF) and carries no contact data: no email, phone, WhatsApp, channels, source URLs or domains, and no message.
- **Avatars:** the 10 illustrated avatars from the design are assigned to people found (not real photos, labeled as such); your own photo is a private Supabase Storage upload.

## Live demo

- App: https://repme-seven.vercel.app (signed out = fictional preview; signed in = your real data)
- Sign in with the existing Supabase Auth user (public signup is disabled). Only the owner can run searches (they use OpenAI credits).
- Tip: for a guaranteed demo, show the saved results (instant) or use **Try profiles you already know** (up to 3 https links).

## How the engine works

Two model calls per run (`gpt-5.4-mini-2026-03-17`, `store:false`, no retries):

1. **Research** – `web_search` required, up to 5 tool calls per pass. The source catalog (`{id,url,title}`) is built from the tool's *real* sources, never from free text.
2. **Evaluation** – Structured Outputs (Zod): 5 dimensions with reasons, typed evidence, strategy, channels and a draft.

Then plain TypeScript decides (`src/lib/opportunity-score.ts`):

- Weights: goal 30 · mutual 25 · evidence 20 · timing 15 · feasibility 10. The score is a heuristic of opportunity quality, **not** a reply probability.
- Professional gates (any failure => `rejected`, even with a high score): individual identity, documented local link, a specific professional hook, all source IDs exist in the real catalog, mutual value, eligible, not duplicate / not do-not-contact.
- Thresholds: score >= 65, evidence >= 60, mutual >= 60.
- Passes everything but no **professional email/WhatsApp published with an HTTPS source** => `pending_contact` (no draft, cannot approve/copy).
- Ranking: score desc, evidence desc, identity key asc. Top `min(batch_size, 2)` => `selected`, the rest => `reserve`.
- Zero selected is a valid result. Contacts are never invented.

## API (all require `Authorization: Bearer <Supabase JWT>`)

| Route | Purpose |
|---|---|
| `GET/POST /api/profile` | Profile + mission (whitelisted, Zod-validated) |
| `POST /api/profile/import-cv` | Owner only. PDF ≤5 MB (MIME + `%PDF` check) → profile suggestion; nothing is saved or stored until you press Save |
| `POST/GET/DELETE /api/profile/avatar` | Profile photo in Supabase Storage (JPG/PNG/WebP, max 2 MB, magic-byte check) |
| `POST /api/run` | Owner only. `{request_id, provided_profiles?}`. One active run per user (409), idempotent by `request_id` |
| `GET /api/dashboard?mode=networking` | Latest persisted run, opportunities, sources, gates, metrics |
| `PATCH /api/opportunity` | `edit` / `approve` / `skip` / `undo_skip` / `prepare_copy` / `regenerate_draft` with `expected_version` (409 on conflict). `regenerate_draft` ("Rewrite with AI") writes a new version from the saved facts: spend guard, 10 per user per day, blocked for contacted / do-not-contact people, invalidates the approval |
| `GET/DELETE /api/google`, `POST /api/google/connect`, `GET /api/google/callback` | Gmail connection: Google OAuth (code + PKCE), scopes `gmail.send` + `gmail.readonly` (read is used only for the threads RepMe sent, see "Follow-ups"), refresh token encrypted at rest (AES-256-GCM). Owner-only while the Google app is in testing |
| `POST /api/opportunity/send` | Sends ONE approved email through the connected Gmail on an explicit user click; recipient and body come from the database, once per draft version, daily limit enforced |
| `GET/POST /api/followups` | Owner only. `GET` = the list (people emailed where a reply, a follow-up or a bounce is missing). `POST` actions: `review` (reads ONLY the Gmail threads RepMe sent), `draft` (classifies the reply and writes an answer with AI: `callAI`, spend guard, 20 per day cap, refund on failure), `edit`, `send` (the owner's "Approve and send" click: same thread, `In-Reply-To`/`References`, once per received message, **no daily send limit** (that limit is only for first contacts, and replies do not count in it)), `dismiss` |
| `POST /api/event` | `exported` only, after a successful copy |
| `POST /api/reply` | `409 FEATURE_NOT_ENABLED` |

Security: JWT is validated with `auth.getUser`; costly operations are restricted to `DEMO_OWNER_USER_ID`; the admin client always filters by the authenticated `user_id`; avatar Storage calls run **as the user** so bucket RLS applies; secrets are server-only.

## Languages

The UI is available in **Spanish** and **English**. The language is detected from the browser (`Accept-Language`): Spanish browsers get Spanish, English browsers get English, anything else falls back to Spanish. A switcher (ES | EN) is on the landing page and inside the app; once the visitor picks a language it is stored in the `repme_lang` cookie and wins over detection.

- Dictionaries live in `src/i18n/es/*.ts` (source of truth) and `src/i18n/en/*.ts`; TypeScript fails the build if a key is missing in English. Add a language by adding a locale file set and an entry in `src/i18n/core.ts`.
- Engine explanations (gate and decision reasons) are saved as a stable code plus parameters and translated when displayed; rows saved before this change keep their original English text.
- Text generated by the model (evidence, strategy, the draft message) is written in the language selected when the search runs. Scores and gates do not depend on the language. Older results stay in the language they were generated in.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in values (never commit this file)
# Run supabase/migrations/001_repme.sql in the Supabase SQL Editor
npm run dev
```

Environment variables (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DEMO_OWNER_USER_ID`, `OPENAI_API_KEY`, `ALLOW_FIXTURES=false`.

### Development mode without OpenAI (recorded answers)

```bash
REPME_DEV_FIXTURES=1 npm run dev
```

Every AI call (search research and evaluation, draft adaptation, CV import) goes through `callAI` (`src/lib/usage.ts`), which in this mode answers with the recorded responses in `scripts/fixtures/ai-responses.ts` instead of calling OpenAI: no key is used and nothing is spent. It is for testing the UI and the flow, never the agent's quality. Nothing is simulated as a live result:

- People are obviously fictional (`Ana Ficticia (dev 1)`…, `*.example` sites and emails) and still go through the real gates and contact validation; the page reader is skipped (no network).
- Rows are marked: `repme_runs.profile_snapshot` and `strategy_snapshot` carry `dev_fixture: true`, opportunities are saved with `source_mode = 'fixture'` (the UI shows them as fictional), and `repme_usage_log` rows have `context.dev_fixture = true`, zero tokens, zero web calls and `cost_usd = 0`.
- **It does not exist in production.** Only the exact value `1` turns it on, and only when `NODE_ENV` is not `production`. If the variable is set where `NODE_ENV=production` or `VERCEL_ENV=production`, `next.config.mjs` refuses to build or start and `src/lib/dev-fixtures.ts` throws, with a clear error. Never add it to Vercel.

The migration creates the four tables with RLS, the `avatar_path` column, the private `avatars` bucket (2 MB, JPG/PNG/WebP) and its per-user Storage policies. Create the Auth user in the Supabase dashboard (public signup stays disabled).

## Tests and checks

```bash
npm run typecheck   # tsc --noEmit
npm test            # every scripts/test-*.ts, each in its own process with NODE_OPTIONS=--conditions=react-server
npm run check       # typecheck + test (run before every deploy)
npm run lint        # ESLint 9 + eslint-config-next; existing issues are warnings, rules-of-hooks is an error
npm test -- ratelimit   # only the files whose name contains "ratelimit"
```

Tests are offline and use synthetic data only: no network, no Supabase, no OpenAI (resolvers, transports and clients are injected fakes). Add a test by creating `scripts/test-<area>.ts` that exits non-zero on failure; the runner picks it up.

## Security

- **Headers** (`next.config.mjs`): Content-Security-Policy (`default-src 'self'`; Supabase origin for REST/Auth/Realtime and signed avatar URLs; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri`/`form-action 'self'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy` (no camera, microphone, geolocation), `X-Frame-Options: DENY`, and HSTS in production only. Scripts still need `'unsafe-inline'` (Next's inline bootstrap and the theme script); `'unsafe-eval'` is dev-only. After changing headers, check by hand with the DevTools console open: email and Google login, avatar upload, theme switch (no flash on reload), a full search, and the contact links.
- **Rate limit** (`src/lib/ratelimit.ts`, applied in `handle()`/`requireUser()`): sliding window per user (after the token is verified) and, looser, per IP, per route: reads 120/min, writes 60/min, account export/deletion 5/hour, admin 120/min. Answers `429 RATE_LIMITED` with `Retry-After`. `/api/run`, CV import (already metered by quotas and the USD budget) and the cron are exempt. In memory and per server instance: best effort, not a global limit.
- **CV import**: PDF streams are inflated with hard caps (8 MB per stream, 200 streams, 32 MB per file) after the quota check, so a compressed "zip bomb" cannot exhaust memory.
- **Retention**: a daily Vercel Cron (`vercel.json`) calls `/api/cron/maintenance` with `CRON_SECRET` to delete never-approved people after 90 days, purge old logs and close stuck searches.

## Stack

Next.js (App Router) · TypeScript · Tailwind · Supabase (Auth, Postgres + RLS, Storage) · OpenAI Responses API · Zod. No ORM, queues, LangGraph, RAG or embeddings.

## Model clients (Clientes modelo, owner only, beta)

Profiles of the ideal client (*perfiles*), each backed by one or more real clients who already bought or are about to (*clientes modelo*; `docs/PLAN-LEADS-BUYER-PERSONA.md`, product audit in `docs/AUDITORIA-BUYER-PERSONA.md`). The owner gives the client company's site and pastes or writes what they know; RepMe's own reader reads up to 5 pages of the site and, when Brave is on in Admin → Fuentes, up to 3 public pages about the company (never social networks, data brokers or job boards). Everything is redacted (emails, phones, profile links, listed names) before one OpenAI call (`persona:extract`, no OpenAI web search; measured ~0.06 USD per analysis including Brave). Code, not the model, decides each claim's level, shown as **Con cita** (a verbatim quote of 25+ characters from a page RepMe read), **Lo sabés vos** (what the owner provided or confirmed) and **Suposición** (the rest; numbers or names without a source are dropped). Each profile shows its model clients (anonymous except the company name the owner types, display only and never used for searching) and their status; it is edited in place ("Editar", a new immutable version with an automatic reason), a client is added with "Agregar cliente" (analysis in three steps with guided questions: what happened before buying, why they chose you, what doubts they had), and the history shows what changed per version (claims, clients, rules). The screen is in i18n (Spanish, voseo like the other owner screens, and English). The screen leads with "% confirmado" (cited + owner) and how many suppositions are left to confirm; the % with a quote is still shown. Nothing pasted is stored, only the claims, rules and the model clients without personal data (migration 031, versions are immutable). Output: a copyable *ficha de búsqueda*. **RepMe does not run searches with it yet**: the owner copies it into a search tool. Lead labeling by deterministic rules exists in the API (`action: 'label'`, "dudoso" when a fact is missing or two profiles fit) but is not used on real leads yet. Used live since 2026-12-15 (P-PYME, P-FOUNDER-IA). Health sector blocked in code until the legal review.

## Follow-ups (Seguimientos, owner only)

A screen that lists the people RepMe already emailed where something is missing: **needs a reply** (they answered, you did not), **follow up** (no answer from day 7), **close or retry** (day 14), **bounced** (delivery failure: marked automatically with the same mechanism as the "It bounced" button), and the ones still **waiting**. Opening the screen, the "Check replies" button and the daily cron (`/api/cron/maintenance`, best effort) run the review.

- **What it reads:** only the Gmail threads whose id RepMe stored when it sent the message (`gmail_thread_id`, last 60 days, max 40 per pass) with `threads.get`. It never lists, searches or stores your inbox.
- **What it stores** (`repme_followups`, migration 026): per person only the latest received message: Gmail id, date, sender address/name, subject, a snippet of at most 280 characters, a classification and the reply draft. The full thread and the body of the received message are **not** stored: when a reply has to be written the message is read again from Gmail, kept in memory for that call and sent to OpenAI as data.
- **Scope decision:** `gmail.readonly`. `gmail.metadata` was discarded because it returns no message body (needed to write a reply) and cannot be combined with search. `gmail.readonly` is a restricted scope, but the Google app of the project has an *Internal* consent screen and only the owner (Workspace account) uses it, so no Google verification is needed. Going public or opening it to other users would require verification (and a security assessment). If the Gmail was connected before this feature (send only), the screen and Settings show a notice with a **Reconnect** button; sending keeps working meanwhile.
- **Reply drafting:** `draft` classifies the reply (interested / asks for info / proposes times / declines / out of office / other) and writes 1 to 3 short paragraphs in the language and tone of the original message, from facts only (what the person wrote, what is saved about them, the owner's profile). The server adds the greeting, the booking link(s), a "just in case, my WhatsApp is …" line (from `profiles.whatsapp_number`, no hardcoded number) and the signature; model-written URLs are stripped. A rejection gets a kind closing (no link, closes the conversation when sent).
- **Booking link:** in-person meeting (coffee, same city, `inPersonOk`) uses `profiles.in_person_scheduling_url` (editable in Mission → Links); video call uses the existing `scheduling_url`. Never the other one; no link if the right one is empty. It is also added to the first message of NEW opportunities when the meeting is in person. Without migration 026 everything works without the in-person link. **Settings → "Propose online meetings only"** (`profiles.scheduling_online_only`, migration 029, default off): when on, every meeting is a video call: no message offers an in-person coffee and all carry the online booking link (first contact, replies, follow-ups, WhatsApp). Switching it on rewrites unsent drafts that proposed a coffee (coffee becomes a video call, the coffee link becomes the online link; changed approved drafts go back to review; sent messages are never touched), and sending/copying a message that still has the coffee link is refused (`BOOKING_LINK_OFF`).
- **Nothing is sent automatically.** The draft is editable; "Approve and send" is the owner's click, sends in the same thread, once per received message, and counts toward the daily limit. If Gmail fails the error is shown and nothing is marked as sent.
- Not tried live yet (see `docs/MOTOR-LOG.md`, 2026-12-14). Stage 2 ideas: `docs/PLAN-SEGUIMIENTOS.md`.

## Gmail sending (setup)

Create a Google Cloud OAuth client (Web), enable the Gmail API, and set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY` (`openssl rand -base64 32`) and optionally `GOOGLE_REDIRECT_URI`. Redirect URI: `<origin>/api/google/callback`. In testing mode Google limits test users and expires refresh tokens after 7 days; `gmail.send` is a sensitive scope and `gmail.readonly` (Follow-ups) a restricted one: both need Google verification to go public (with an *Internal* consent screen neither does). Apply `supabase/migrations/004_gmail.sql` and `026_followups.sql`; after deploying Follow-ups, reconnect Gmail once in Settings to grant the read permission.

## Access emails (Supabase Auth)

Invite, password-reset, email-confirmation, email-change and magic-link emails use RepMe-branded Spanish templates kept in `supabase/email-templates/` (see its README). The templates live in the Supabase dashboard and must be pasted there by hand; editing the files does not change what users receive. Until custom SMTP is set up the sender stays Supabase's default («Supabase Auth»), mail reaches only members of the Supabase organization and is capped at 2 per hour.

## Known limits

- A run takes ~40–90 s, up to ~3 min when it needs retries; it runs synchronously inside the request (`maxDuration = 300`). The UI shows the real stage (Research → Evaluation → Strategy).
- Research quality depends on what is publicly published; if no candidate has a verifiable direct channel, the run honestly returns `pending_contact` / zero selected.
- The UI is in Spanish and English (see Languages); generated messages follow the language chosen for the search.
- Search results vary between runs. Not every person has a published email: those are listed as pending contact and have no draft.
- The 10 avatars are illustrations from the design handoff, not real photos.
- Automated tests cover the pure logic only (see Tests); routes, auth and RLS are still verified manually and by API.
- Clipboard copy needs a browser that allows it; otherwise the app shows the text to copy manually and does not log an export.

## Beta access, sign-up and quotas

- Sign-up is **closed**: public sign-up is off in Supabase and the only way to get an account is `POST /api/invite/claim` with a valid invitation code and an email (no session needed, rate-limited per IP). The server consumes the code first, then creates the user with the admin API (Google: email pre-verified, the person signs in with Google next; email: Supabase sends an invitation link and the person chooses a password), and undoes everything if a step fails. Without a code nothing is created, not even a waitlist row. Accounts created by a code that nobody signs into within 72 h are deleted by the daily maintenance cron and the code gets its use back. The owner creates codes in Settings (`POST /api/admin/invites`). `POST /api/invite/redeem` stays only for old accounts that already exist without access (waitlist). Requires in Supabase: "Allow new users to sign up" OFF, Site URL = the production URL, and the production URL in Redirect URLs.
- New accounts start with an **empty profile** and go through a 6-step onboarding (`POST /api/onboarding/complete` records the terms acceptance).
- Beta quotas per account: 3 searches/day and 15/month, 3 CV imports/day and 3/month (UTC), enforced atomically by the `consume_quota` SQL function; failed searches are refunded. The UI shows them. The owner has no limits.
- Kill-switch: `runs_enabled` in `repme_settings` (or `RUNS_ENABLED=false`) pauses all searches for non-owners. Monthly USD budget: `monthly_budget_usd` in `repme_settings` (default 50, owner-editable in the admin API). Every OpenAI call goes through `callAI` (`src/lib/usage.ts`) and is recorded in `repme_usage_log` with tokens, `web_search_call` count and USD cost; non-owner searches stop with `BUDGET_EXCEEDED` when the month's spend plus the average cost of one search reaches the budget. The owner's spend counts toward the total but the owner is never blocked. Logs: `repme_logs` (sanitized, see `src/lib/log.ts`).
- `GET /api/me`, `GET /api/account/export` and `DELETE /api/account` (owner excluded) cover plan state, data export and account deletion.
- Pending items are tracked in [docs/DEUDA-TECNICA.md](docs/DEUDA-TECNICA.md). Migration: `supabase/migrations/005_signup_access.sql`.

## Message style

Drafts are meant to read like a person wrote them. The generator prompt (`src/lib/prompts.ts`) fixes the structure (short natural-case subject, greeting, two short paragraphs, small proposal with an easy out) and bans boilerplate. The message language follows the **recipient's** city (voseo only for Argentina/Uruguay/Paraguay), not the UI language. `src/lib/style.ts` post-processes each draft once when it is generated (dashes/emoji/clichés, paragraphs, closing + the user's signature, sentence-case subject) and powers the editor's live checklist; manual edits are never rewritten. Gmail sends `From: "Name" <email>` with CRLF line breaks.

**In-person coffee only in the user's city.** A coffee (or any in-person meeting) is proposed only to people who live in the user's own city (or up to 15 km away inside a search of that city). For anyone else, or when their city is unknown, the message proposes a short video call and never names the user's city as the meeting place. This is enforced in code (`inPersonOk`, `toVideoCall` and the `wrongCity` check in `src/lib/style.ts`), not only in the prompt; the editor's checklist flags old saved drafts that break it. Known limit: the check reads the city stored with the person; if a person was found in a search of the user's city but actually lives elsewhere and that was not recorded, it cannot see it. A proper noun such as "Café X" in the text also triggers the flag.
