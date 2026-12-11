-- Gmail sending: OAuth state, encrypted refresh tokens, send bookkeeping. Server-only tables (RLS on, no policies).
create table if not exists public.repme_google_accounts (
  user_id uuid primary key,
  email text not null,
  scopes text not null,
  refresh_token_enc text not null,
  needs_reconnect boolean not null default false,
  last_error text,
  connected_at timestamptz not null default now()
);
create table if not exists public.repme_oauth_states (
  state_hash text primary key,
  user_id uuid not null,
  verifier_enc text not null,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.repme_google_accounts enable row level security;
alter table public.repme_oauth_states enable row level security;
revoke all on public.repme_google_accounts, public.repme_oauth_states from anon, authenticated;
grant all on public.repme_google_accounts, public.repme_oauth_states to service_role;

alter table public.repme_opportunities
  add column if not exists sent_at timestamptz,
  add column if not exists sent_to text,
  add column if not exists gmail_message_id text,
  add column if not exists gmail_thread_id text;

alter table public.repme_events drop constraint if exists repme_events_kind_check;
alter table public.repme_events add constraint repme_events_kind_check
  check (kind in ('exported','sent','contacted','reply','meeting_confirmed','closed','do_not_contact','no_reply_eligible','followup_confirmed'));
