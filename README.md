# RepMe

Your professional representative. RepMe researches real people in your city, **evaluates the opportunity before writing anything**, explains why both sides win, and drafts a source-backed first message you can review, edit, approve and copy. It also knows how to say no: high-scoring candidates that fail a gate are rejected with the reason shown.

> Built for the Supabase Builder Day hackathon (Rosario). V1 = Networking. Nothing is ever sent automatically: **copying is not sending**.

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
| CV import (PDF), own-WhatsApp link, manual contact, reply analysis, Business mode, learning, Apollo | **Not in V1** |

- **CV import:** upload a PDF (≤5 MB, validated by MIME + `%PDF` signature) → one structured OpenAI call proposes profile fields → you review/edit → Save. The PDF is never stored; phone and email are not extracted.
- **Engine reliability:** if a search yields no recommendable person, the engine retries inside its time budget (contact enrichment on discovered people, then a fresh search excluding people already seen). Gates are never relaxed.
- **Avatars:** the 10 illustrated avatars from the design are assigned to people found (not real photos, labeled as such); your own photo is a private Supabase Storage upload.

## Live demo

- App: https://repme-seven.vercel.app (signed out = fictional preview; signed in = your real data)
- Sign in with the existing Supabase Auth user (public signup is disabled). Only the owner can run searches (they use OpenAI credits).
- Tip: open searches vary between runs. Use **Try profiles you already know** (up to 3 https links) for a reliable demo.

## How the engine works

Two model calls per run (`gpt-5.4-mini-2026-03-17`, `store:false`, no retries):

1. **Research** – `web_search` required, up to 4 tool calls. The source catalog (`{id,url,title}`) is built from the tool's *real* sources, never from free text.
2. **Evaluation** – Structured Outputs (Zod): 5 dimensions with reasons, typed evidence, strategy, channels and a draft.

Then plain TypeScript decides (`src/lib/opportunity-score.ts`):

- Weights: goal 30 · mutual 25 · evidence 20 · timing 15 · feasibility 10. The score is a heuristic of opportunity quality, **not** a reply probability.
- Professional gates (any failure => `rejected`, even with a high score): individual identity, documented local link, a specific professional hook, all source IDs exist in the real catalog, mutual value, eligible, not duplicate / not do-not-contact.
- Thresholds: score >= 70, evidence >= 60, mutual >= 60.
- Passes everything but no **professional email/WhatsApp published with an HTTPS source** => `pending_contact` (no draft, cannot approve/copy).
- Ranking: score desc, evidence desc, identity key asc. Top `min(batch_size, 2)` => `selected`, the rest => `reserve`.
- Zero selected is a valid result. Contacts are never invented.

## API (all require `Authorization: Bearer <Supabase JWT>`)

| Route | Purpose |
|---|---|
| `GET/POST /api/profile` | Profile + mission (whitelisted, Zod-validated) |
| `POST/GET/DELETE /api/profile/avatar` | Profile photo in Supabase Storage (JPG/PNG/WebP, max 2 MB, magic-byte check) |
| `POST /api/run` | Owner only. `{request_id, provided_profiles?}`. One active run per user (409), idempotent by `request_id` |
| `GET /api/dashboard?mode=networking` | Latest persisted run, opportunities, sources, gates, metrics |
| `PATCH /api/opportunity` | `edit` / `approve` / `skip` / `undo_skip` / `prepare_copy` with `expected_version` (409 on conflict) |
| `POST /api/event` | `exported` only, after a successful copy |
| `POST /api/reply` | `409 FEATURE_NOT_ENABLED` |

Security: JWT is validated with `auth.getUser`; costly operations are restricted to `DEMO_OWNER_USER_ID`; the admin client always filters by the authenticated `user_id`; avatar Storage calls run **as the user** so bucket RLS applies; secrets are server-only.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in values (never commit this file)
# Run supabase/migrations/001_repme.sql in the Supabase SQL Editor
npm run dev
```

Environment variables (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DEMO_OWNER_USER_ID`, `OPENAI_API_KEY`, `ALLOW_FIXTURES=false`.

The migration creates the four tables with RLS, the `avatar_path` column, the private `avatars` bucket (2 MB, JPG/PNG/WebP) and its per-user Storage policies. Create the Auth user in the Supabase dashboard (public signup stays disabled).

## Stack

Next.js (App Router) · TypeScript · Tailwind · Supabase (Auth, Postgres + RLS, Storage) · OpenAI Responses API · Zod. No ORM, queues, LangGraph, RAG or embeddings.

## Known limits

- A run takes 60–90 s; it runs synchronously inside the request (`maxDuration = 120`).
- Research quality depends on what is publicly published; if no candidate has a verifiable direct channel, the run honestly returns `pending_contact` / zero selected.
- All UI and generated content is in American English.
- Search results vary between runs; when no candidate has a verifiable direct channel the run honestly returns `pending_contact` / zero recommended.
- Clipboard copy needs a browser that allows it; otherwise the app shows the text to copy manually and does not log an export.
