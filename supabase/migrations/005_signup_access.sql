-- Sign-up, invite-only beta access, per-user quotas, kill-switch, onboarding state. Server-only tables (RLS on, no policies).
alter table public.repme_profiles
  add column if not exists onboarded_at timestamptz,
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists locale text;
alter table public.repme_profiles alter column bio set default '', alter column city set default '', alter column goal set default '';
-- profiles that already have the essentials (the owner) skip the wizard
update public.repme_profiles set onboarded_at = created_at where onboarded_at is null and coalesce(city,'') <> '' and coalesce(goal,'') <> '';

create table if not exists public.repme_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'waitlist' check (plan in ('waitlist','beta','owner')),
  invite_code text, granted_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.repme_invites (
  code text primary key, note text,
  max_uses int not null default 1 check (max_uses between 1 and 100), uses int not null default 0,
  expires_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.repme_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('run','cv','invite')),
  day date not null default current_date, count int not null default 0,
  primary key (user_id, kind, day)
);
create table if not exists public.repme_settings (key text primary key, value jsonb not null);
insert into public.repme_settings(key, value) values ('runs_enabled', 'true'::jsonb) on conflict (key) do nothing;

-- Gmail tables get the missing FK so deleting a user removes the encrypted token too
delete from public.repme_google_accounts where user_id not in (select id from auth.users);
delete from public.repme_oauth_states where user_id not in (select id from auth.users);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'repme_google_accounts_user_fk') then
    alter table public.repme_google_accounts add constraint repme_google_accounts_user_fk foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'repme_oauth_states_user_fk') then
    alter table public.repme_oauth_states add constraint repme_oauth_states_user_fk foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

alter table public.repme_access enable row level security;
alter table public.repme_invites enable row level security;
alter table public.repme_usage enable row level security;
alter table public.repme_settings enable row level security;
revoke all on public.repme_access, public.repme_invites, public.repme_usage, public.repme_settings from anon, authenticated;
grant all on public.repme_access, public.repme_invites, public.repme_usage, public.repme_settings to service_role;
create index if not exists repme_runs_started on public.repme_runs(started_at);

-- Atomic quota: returns 'ok' (and counts one use), 'day' or 'month' when a limit is reached.
create or replace function public.consume_quota(p_user uuid, p_kind text, p_day_limit int, p_month_limit int)
returns text language plpgsql security definer set search_path = public as $$
declare d int; m int;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text || ':' || p_kind));
  select coalesce(sum(count) filter (where day = current_date), 0), coalesce(sum(count), 0) into d, m
    from public.repme_usage where user_id = p_user and kind = p_kind and day >= date_trunc('month', current_date)::date;
  if d >= p_day_limit then return 'day'; end if;
  if m >= p_month_limit then return 'month'; end if;
  insert into public.repme_usage(user_id, kind, day, count) values (p_user, p_kind, current_date, 1)
    on conflict (user_id, kind, day) do update set count = public.repme_usage.count + 1;
  return 'ok';
end $$;
create or replace function public.refund_quota(p_user uuid, p_kind text)
returns void language sql security definer set search_path = public as $$
  update public.repme_usage set count = greatest(count - 1, 0) where user_id = p_user and kind = p_kind and day = current_date;
$$;
revoke all on function public.consume_quota(uuid, text, int, int), public.refund_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid, text, int, int), public.refund_quota(uuid, text) to service_role;
