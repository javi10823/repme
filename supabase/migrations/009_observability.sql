-- 009 Observability and USD budget. Idempotent: safe to run more than once in the Supabase SQL editor.
-- Server-only tables (RLS on, no policies, only service_role), same pattern as 005.

-- 1) One row per OpenAI call (also failed ones). Never purged: it is the cost ledger.
create table if not exists public.repme_usage_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  run_id uuid,
  kind text not null check (kind in ('research','evaluation','cv_import','adapt','other')),
  pass_label text,
  model text not null,
  input_tokens int not null default 0,
  cached_tokens int not null default 0,
  output_tokens int not null default 0,
  reasoning_tokens int not null default 0,
  web_search_calls int,
  duration_ms int not null default 0,
  status text not null check (status in ('ok','error','timeout','incomplete')),
  error_code text,
  cost_usd numeric(12,6),
  context jsonb,
  created_at timestamptz not null default now()
);
create index if not exists repme_usage_log_created on public.repme_usage_log(created_at);
create index if not exists repme_usage_log_user_created on public.repme_usage_log(user_id, created_at);
create index if not exists repme_usage_log_run on public.repme_usage_log(run_id);

-- 2) Price list (USD). A change inserts a new row; the row in force is the latest effective_from <= the call time.
create table if not exists public.repme_pricing (
  id bigint generated always as identity primary key,
  model text not null,
  effective_from timestamptz not null default now(),
  in_per_1m numeric(12,6) not null check (in_per_1m >= 0),
  cached_per_1m numeric(12,6) not null check (cached_per_1m >= 0),
  out_per_1m numeric(12,6) not null check (out_per_1m >= 0),
  web_search_per_1k numeric(12,6) not null default 0 check (web_search_per_1k >= 0),
  source_url text,
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (model, effective_from)
);
-- Initial prices are NOT confirmed against the official price page (the admin summary warns 'prices_unconfirmed').
insert into public.repme_pricing(model, effective_from, in_per_1m, cached_per_1m, out_per_1m, web_search_per_1k, source_url, confirmed) values ('gpt-5.4-mini', '2026-01-01T00:00:00Z', 0.75, 0.075, 4.50, 10.00, 'https://openai.com/api/pricing/', false) on conflict (model, effective_from) do nothing;

-- 3) Application logs. Sanitized in code (src/lib/log.ts): no message bodies, prompts, third-party names or emails.
create table if not exists public.repme_logs (
  id bigint generated always as identity primary key,
  level text not null check (level in ('info','warn','error')),
  source text not null check (source in ('api','run','auth','gmail','db','security','admin')),
  route text,
  user_id uuid references auth.users(id) on delete set null,
  run_id uuid,
  code text not null,
  message text not null default '' check (char_length(message) <= 300),
  context jsonb,
  request_id text,
  created_at timestamptz not null default now()
);
create index if not exists repme_logs_created on public.repme_logs(created_at desc, id desc);
create index if not exists repme_logs_level_created on public.repme_logs(level, created_at desc);
create index if not exists repme_logs_code_created on public.repme_logs(code, created_at desc);
create index if not exists repme_logs_user_created on public.repme_logs(user_id, created_at desc);

-- 4) Optional per-user monthly USD cap (null = no cap) and budget settings.
alter table public.repme_access add column if not exists monthly_usd_cap numeric(10,2) check (monthly_usd_cap is null or monthly_usd_cap >= 0);
insert into public.repme_settings(key, value) values ('monthly_budget_usd', '50'::jsonb) on conflict (key) do nothing;
insert into public.repme_settings(key, value) values ('budget_alert_state', '{}'::jsonb) on conflict (key) do nothing;

-- 5) Lock down: RLS on, no policies, only service_role.
alter table public.repme_usage_log enable row level security;
alter table public.repme_pricing enable row level security;
alter table public.repme_logs enable row level security;
revoke all on public.repme_usage_log, public.repme_pricing, public.repme_logs from anon, authenticated;
grant all on public.repme_usage_log, public.repme_pricing, public.repme_logs to service_role;

-- 6) Backfill: one estimated row per existing run with tokens (no cache or web_search data, so web_search_calls stays null).
-- Skips runs that already have any usage row, so re-running this file never double counts.
insert into public.repme_usage_log(user_id, run_id, kind, pass_label, model, input_tokens, output_tokens, web_search_calls, duration_ms, status, error_code, cost_usd, context, created_at)
select (select a.id from auth.users a where a.id = r.user_id), r.id, 'other', 'backfill', 'gpt-5.4-mini', r.input_tokens, r.output_tokens, null, coalesce((extract(epoch from (r.finished_at - r.started_at)) * 1000)::int, 0), case when r.status = 'failed' then 'error' else 'ok' end, r.error_code, round((r.input_tokens * 0.75 + r.output_tokens * 4.50) / 1000000.0, 6), '{"estimated": true}'::jsonb, r.started_at
from public.repme_runs r
where (r.input_tokens > 0 or r.output_tokens > 0) and not exists (select 1 from public.repme_usage_log u where u.run_id = r.id);

-- 7) Aggregates for the admin panel and the budget gate (service_role only).
create or replace function public.repme_usage_spend(p_from timestamptz, p_user uuid default null)
returns numeric language sql stable set search_path = public as $$
  select coalesce(sum(u.cost_usd), 0) from public.repme_usage_log u where u.created_at >= p_from and (p_user is null or u.user_id = p_user);
$$;

-- Average cost of one search (all calls that share a run_id). Null when there is no data yet.
create or replace function public.repme_avg_run_cost(p_from timestamptz)
returns numeric language sql stable set search_path = public as $$
  select case when count(distinct u.run_id) = 0 then null else sum(u.cost_usd) / count(distinct u.run_id) end
  from public.repme_usage_log u where u.run_id is not null and u.cost_usd is not null and u.created_at >= p_from;
$$;

create or replace function public.repme_usage_by_user(p_from timestamptz, p_to timestamptz, p_user uuid default null)
returns table (user_id uuid, calls bigint, errors bigint, input_tokens bigint, cached_tokens bigint, output_tokens bigint, reasoning_tokens bigint, web_search_calls bigint, cost_usd numeric, estimated_usd numeric, run_cost_usd numeric, runs bigint, cv_imports bigint, unpriced bigint)
language sql stable set search_path = public as $$
  select u.user_id, count(*), count(*) filter (where u.status <> 'ok'),
    coalesce(sum(u.input_tokens), 0), coalesce(sum(u.cached_tokens), 0), coalesce(sum(u.output_tokens), 0), coalesce(sum(u.reasoning_tokens), 0),
    coalesce(sum(u.web_search_calls), 0), coalesce(sum(u.cost_usd), 0),
    coalesce(sum(u.cost_usd) filter (where u.context->>'estimated' = 'true'), 0),
    coalesce(sum(u.cost_usd) filter (where u.run_id is not null), 0),
    count(distinct u.run_id), count(*) filter (where u.kind = 'cv_import' and u.status = 'ok'),
    count(*) filter (where u.cost_usd is null)
  from public.repme_usage_log u
  where u.created_at >= p_from and u.created_at < p_to and (p_user is null or u.user_id = p_user)
  group by u.user_id;
$$;

create or replace function public.repme_usage_daily(p_from timestamptz, p_to timestamptz, p_user uuid default null)
returns table (day date, calls bigint, errors bigint, input_tokens bigint, cached_tokens bigint, output_tokens bigint, web_search_calls bigint, cost_usd numeric, estimated_usd numeric, runs bigint)
language sql stable set search_path = public as $$
  select (u.created_at at time zone 'UTC')::date, count(*), count(*) filter (where u.status <> 'ok'),
    coalesce(sum(u.input_tokens), 0), coalesce(sum(u.cached_tokens), 0), coalesce(sum(u.output_tokens), 0),
    coalesce(sum(u.web_search_calls), 0), coalesce(sum(u.cost_usd), 0),
    coalesce(sum(u.cost_usd) filter (where u.context->>'estimated' = 'true'), 0), count(distinct u.run_id)
  from public.repme_usage_log u
  where u.created_at >= p_from and u.created_at < p_to and (p_user is null or u.user_id = p_user)
  group by 1 order by 1;
$$;

create or replace function public.repme_logs_summary(p_from timestamptz)
returns table (code text, level text, source text, n bigint, last_at timestamptz)
language sql stable set search_path = public as $$
  select l.code, l.level, l.source, count(*), max(l.created_at)
  from public.repme_logs l where l.created_at >= p_from and l.level in ('warn','error')
  group by l.code, l.level, l.source order by count(*) desc limit 100;
$$;

-- Budget alerts fire once per month and threshold: returns true only for the first caller that claims (month, threshold).
create or replace function public.repme_claim_budget_alert(p_month text, p_threshold int)
returns boolean language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  insert into public.repme_settings(key, value) values ('budget_alert_state', '{}'::jsonb) on conflict (key) do nothing;
  select value into s from public.repme_settings where key = 'budget_alert_state' for update;
  if coalesce(s->>'month', '') <> p_month then s := jsonb_build_object('month', p_month, 'sent', '[]'::jsonb); end if;
  if coalesce(s->'sent', '[]'::jsonb) @> to_jsonb(p_threshold) then return false; end if;
  s := jsonb_set(s, '{sent}', coalesce(s->'sent', '[]'::jsonb) || to_jsonb(p_threshold));
  update public.repme_settings set value = s where key = 'budget_alert_state';
  return true;
end $$;

-- 8) Retention: info logs 30 days; warn/error and every security/admin log 90 days. repme_usage_log is never purged.
-- Not scheduled here on purpose. Owner: if pg_cron is enabled, schedule it by hand, e.g.
--   select cron.schedule('repme_purge_logs', '15 3 * * *', 'select public.purge_old_logs()');
create or replace function public.purge_old_logs()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.repme_logs
  where (level = 'info' and source not in ('security','admin') and created_at < now() - interval '30 days')
     or created_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.repme_usage_spend(timestamptz, uuid), public.repme_avg_run_cost(timestamptz), public.repme_usage_by_user(timestamptz, timestamptz, uuid), public.repme_usage_daily(timestamptz, timestamptz, uuid), public.repme_logs_summary(timestamptz), public.repme_claim_budget_alert(text, int), public.purge_old_logs() from public, anon, authenticated;
grant execute on function public.repme_usage_spend(timestamptz, uuid), public.repme_avg_run_cost(timestamptz), public.repme_usage_by_user(timestamptz, timestamptz, uuid), public.repme_usage_daily(timestamptz, timestamptz, uuid), public.repme_logs_summary(timestamptz), public.repme_claim_budget_alert(text, int), public.purge_old_logs() to service_role;
