-- 026 Seguimientos: respuestas a los emails enviados (docs/PLAN-SEGUIMIENTOS.md). Idempotente. Aplicar a mano en el SQL editor de Supabase.
-- (a) Link de agenda para reuniones PRESENCIALES (café, misma ciudad). El de videollamada sigue siendo scheduling_url.
--     Sin esta columna el código funciona igual: simplemente no agrega link en los mensajes presenciales.
alter table public.repme_profiles add column if not exists in_person_scheduling_url text;
-- Valor inicial para el dueño (único usuario con plan 'owner' en repme_access); solo si todavía está vacío. Verificalo en Misión → Enlaces.
update public.repme_profiles set in_person_scheduling_url = 'https://calendly.com/javi-devlabs/coffee-with-javi'
  where in_person_scheduling_url is null and user_id in (select user_id from public.repme_access where plan = 'owner');

-- (b) Estado mínimo de cada hilo enviado: SOLO el último mensaje recibido (id, fecha, remitente, extracto corto, clasificación) y el borrador de respuesta.
--     Nunca se guarda el hilo completo ni el cuerpo del mensaje recibido: se vuelve a leer de Gmail cuando hace falta redactar.
create table if not exists public.repme_followups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  opportunity_id uuid not null references public.repme_opportunities(id) on delete cascade,
  thread_id text not null,
  kind text not null check (kind in ('reply','bounce')),
  message_id text not null,            -- id Gmail del último mensaje recibido
  message_id_header text,              -- cabecera Message-ID (para In-Reply-To / References)
  references_header text,
  received_at timestamptz not null,
  from_email text,
  from_name text,
  subject text,
  snippet text,                        -- extracto de máx. ~280 caracteres
  auto_reply boolean not null default false,
  classification text check (classification in ('interested','asks_info','proposes_times','declines','out_of_office','other')),
  wants_meeting boolean,
  reply_subject text,
  reply_body text,
  draft_version int not null default 0,
  answered_at timestamptz,
  dismissed_at timestamptz,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (opportunity_id)
);
create index if not exists repme_followups_user on public.repme_followups(user_id);
alter table public.repme_followups enable row level security;   -- sin políticas: solo el servidor (service role) accede

-- (c) Cupo diario de borradores de respuesta con IA ('followup_draft').
alter table public.repme_usage drop constraint if exists repme_usage_kind_check;
alter table public.repme_usage add constraint repme_usage_kind_check check (kind in ('run','cv','invite','page_read','regen_draft','followup_draft'));
