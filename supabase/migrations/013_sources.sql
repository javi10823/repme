-- 013: control de fuentes de descubrimiento (docs/PLAN-DESCUBRIMIENTO.md J.5, parte inicial).
-- Alcance: modo y tope de gasto por fuente (decisión global del dueño), preferencias por usuario y métricas agregadas por fuente.
-- Las claves se siguen cargando en Vercel (variables de entorno); la carga cifrada desde Admin queda para una tanda posterior.

create table if not exists public.repme_source_settings (
  source_id text primary key,
  mode text not null default 'off' check (mode in ('off','shadow','testing','on')),
  monthly_cap_usd numeric(8,2) check (monthly_cap_usd is null or monthly_cap_usd >= 0),   -- null = sin tope propio (manda el global)
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.repme_source_stats_daily (
  day date not null,
  source_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  runs int not null default 0,
  requests int not null default 0,
  errors int not null default 0,
  leads int not null default 0,
  kept int not null default 0,
  viable_new int not null default 0,
  selected int not null default 0,
  cost_usd numeric(10,5) not null default 0,
  primary key (day, source_id, user_id)
);
create index if not exists repme_source_stats_source_day on public.repme_source_stats_daily (source_id, day desc);

alter table public.repme_source_settings enable row level security;      -- sin políticas: solo service role
alter table public.repme_source_stats_daily enable row level security;
drop policy if exists read_own_source_stats on public.repme_source_stats_daily;
create policy read_own_source_stats on public.repme_source_stats_daily for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.repme_source_settings from anon, authenticated;
revoke insert, update, delete on public.repme_source_stats_daily from anon, authenticated;

alter table public.repme_profiles add column if not exists source_prefs jsonb not null default '{}'::jsonb;   -- {"github": false}: la persona apaga una fuente para sus búsquedas

create or replace function public.bump_source_stats(
  p_day date, p_source text, p_user uuid, p_requests int, p_errors int, p_leads int, p_kept int, p_viable int, p_selected int, p_cost numeric
) returns void language sql security definer set search_path = public as $$
  insert into public.repme_source_stats_daily as s (day, source_id, user_id, runs, requests, errors, leads, kept, viable_new, selected, cost_usd)
  values (p_day, p_source, p_user, 1, p_requests, p_errors, p_leads, p_kept, p_viable, p_selected, p_cost)
  on conflict (day, source_id, user_id) do update set
    runs = s.runs + 1, requests = s.requests + excluded.requests, errors = s.errors + excluded.errors, leads = s.leads + excluded.leads,
    kept = s.kept + excluded.kept, viable_new = s.viable_new + excluded.viable_new, selected = s.selected + excluded.selected, cost_usd = s.cost_usd + excluded.cost_usd;
$$;
revoke all on function public.bump_source_stats(date, text, uuid, int, int, int, int, int, int, numeric) from public, anon, authenticated;
grant execute on function public.bump_source_stats(date, text, uuid, int, int, int, int, int, int, numeric) to service_role;

-- Arranque según defaultState: fuentes gratuitas nuevas en shadow, pagas con tope de 5 USD. 'shadow' = normal: sigue al modo global; solo 'off' apaga la fuente.
insert into public.repme_source_settings (source_id, mode, monthly_cap_usd) values
  ('github','shadow',null), ('news_local','shadow',null), ('overpass','shadow',null), ('openalex','shadow',null), ('brave','shadow',5)
on conflict (source_id) do nothing;
