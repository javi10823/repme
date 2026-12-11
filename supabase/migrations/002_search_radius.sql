-- Search radius (km) around the profile city, resolved once via GeoNames and cached.
alter table public.repme_profiles
  add column if not exists search_radius_km int not null default 0 check (search_radius_km between 0 and 200),
  add column if not exists geo jsonb;

alter table public.repme_opportunities
  add column if not exists place text,
  add column if not exists place_km int;

create table if not exists public.repme_geo_cache (
  key text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.repme_geo_cache enable row level security; -- no policies: only the server (service role) reads/writes it
