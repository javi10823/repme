-- Translatable decision reasons: stable code + params; `refilled` replaces matching on English text.
alter table public.repme_opportunities
  add column if not exists reason_code text,
  add column if not exists reason_params jsonb,
  add column if not exists refilled boolean not null default false;
