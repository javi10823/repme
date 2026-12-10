create table if not exists public.repme_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null, bio text not null, city text not null,
  goal text not null, website text, contact_url text,
  professional_identity jsonb not null default '{}', avatar_id int check (avatar_id between 1 and 10), avatar_path text,
  whatsapp_number text, whatsapp_confirmed boolean not null default false,
  whatsapp_share_enabled boolean not null default false,
  mode text not null default 'networking' check (mode in ('networking','business')),
  batch_size int not null default 2 check (batch_size between 1 and 3),
  daily_contact_limit int not null default 3 check (daily_contact_limit between 1 and 10),
  frequency text not null default 'manual' check (frequency in ('manual','daily','weekdays')),
  created_at timestamptz not null default now()
);
create table if not exists public.repme_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.repme_profiles(user_id) on delete cascade,
  request_key text not null, mode text not null check (mode in ('networking','business')),
  goal_snapshot text not null, profile_snapshot jsonb not null default '{}',
  status text not null default 'running' check (status in ('running','completed','partial','failed')),
  stage text not null default 'research', sources jsonb not null default '[]',
  strategy_snapshot jsonb not null default '{}', error_code text,
  input_tokens int not null default 0, output_tokens int not null default 0,
  started_at timestamptz not null default now(), finished_at timestamptz,
  unique (user_id, request_key), unique (id,user_id)
);
create unique index if not exists repme_one_active_run on public.repme_runs(user_id) where status='running';
create table if not exists public.repme_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.repme_profiles(user_id) on delete cascade,
  run_id uuid not null, identity_key text not null,
  mode text not null check (mode in ('networking','business')),
  full_name text not null, organization text, role text, profile_url text, email text,
  email_status text not null default 'unavailable',
  contact_channels jsonb not null default '[]', contact_status text not null default 'pending' check(contact_status in ('available','pending')),
  recommended_channel text check(recommended_channel in ('email','whatsapp')),
  skipped boolean not null default false, gates jsonb not null default '[]',
  public_profile_links jsonb not null default '[]', draft_trace_valid boolean not null default false, own_whatsapp_snapshot text,
  source_mode text not null default 'web' check (source_mode in ('web','provided','fixture')),
  evidence jsonb not null default '[]',
  dimensions jsonb not null default '{}', base_score int not null check (base_score between 0 and 100),
  feedback_adjustment int not null default 0 check (feedback_adjustment between -5 and 5),
  final_score int not null check (final_score between 0 and 100),
  strategy jsonb not null default '{}', strategy_key text not null,
  decision text not null check (decision in ('selected','rejected','reserve','pending_contact')),
  decision_reason text not null, subject text, body text,
  review_status text not null default 'needs_review' check (review_status in ('needs_review','ready','rejected')),
  draft_version int not null default 1, approved_version int,
  status text not null default 'candidate' check (status in ('candidate','approved','contacted','replied','meeting_proposed','meeting_confirmed','closed','do_not_contact')),
  next_action text, next_action_at timestamptz, contacted_at timestamptz,
  meeting_confirmed_at timestamptz, created_at timestamptz not null default now(),
  unique (run_id,identity_key), unique (id,user_id),
  foreign key (run_id,user_id) references public.repme_runs(id,user_id)
);
create table if not exists public.repme_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null, opportunity_id uuid not null,
  request_key text not null,
  scenario text not null check (scenario in ('live','demo')),
  kind text not null check (kind in ('exported','contacted','reply','meeting_confirmed','closed','do_not_contact','no_reply_eligible','followup_confirmed')),
  payload jsonb not null default '{}', created_at timestamptz not null default now(),
  unique (user_id,request_key),
  foreign key (opportunity_id,user_id) references public.repme_opportunities(id,user_id) on delete cascade
);
create index if not exists repme_events_lookup on public.repme_events(user_id,scenario,opportunity_id,created_at);
alter table public.repme_profiles add column if not exists avatar_path text;
alter table public.repme_profiles enable row level security;
alter table public.repme_runs enable row level security;
alter table public.repme_opportunities enable row level security;
alter table public.repme_events enable row level security;
drop policy if exists read_profile on public.repme_profiles; create policy read_profile on public.repme_profiles for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists read_run on public.repme_runs; create policy read_run on public.repme_runs for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists read_opp on public.repme_opportunities; create policy read_opp on public.repme_opportunities for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists read_event on public.repme_events; create policy read_event on public.repme_events for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.repme_profiles,public.repme_runs,public.repme_opportunities,public.repme_events from anon,authenticated;
grant select on public.repme_profiles,public.repme_runs,public.repme_opportunities,public.repme_events to authenticated;
grant all on public.repme_profiles,public.repme_runs,public.repme_opportunities,public.repme_events to service_role;

-- Supabase Storage: bucket privado de avatares, carpeta = UUID del dueño
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('avatars','avatars',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists avatars_select on storage.objects;
drop policy if exists avatars_insert on storage.objects;
drop policy if exists avatars_update on storage.objects;
drop policy if exists avatars_delete on storage.objects;
create policy avatars_select on storage.objects for select to authenticated using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy avatars_insert on storage.objects for insert to authenticated with check (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy avatars_update on storage.objects for update to authenticated using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy avatars_delete on storage.objects for delete to authenticated using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
