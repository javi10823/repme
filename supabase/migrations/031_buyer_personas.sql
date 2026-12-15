-- 031 Buyer personas / clientes modelo (docs/PLAN-LEADS-BUYER-PERSONA.md §2, §17). Idempotente. Aplicar a mano en el SQL editor de Supabase.
-- Sin esta migración el resto de la app funciona igual; la sección «Clientes modelo» avisa que falta.
-- Se guarda un PATRÓN, no un expediente: nunca el texto pegado, los documentos, los hilos de Gmail ni páginas completas;
-- solo las afirmaciones con su nivel y, para cada `dato`, la cita corta y la URL que la sostienen. Los ejemplares van sin nombre ni empresa.
create table if not exists public.repme_buyer_personas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.repme_profiles(user_id) on delete cascade,
  codigo text not null check (codigo ~ '^P-[A-Z0-9-]{2,30}$'),
  nombre text not null check (char_length(nombre) between 1 and 120),
  status text not null default 'active' check (status in ('draft','active','archived')),
  puertas jsonb not null default '{}'::jsonb,
  current_version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, codigo)
);
create index if not exists repme_buyer_personas_user on public.repme_buyer_personas(user_id);
alter table public.repme_buyer_personas enable row level security;   -- sin políticas: solo el servidor (service role)

-- Versiones inmutables: ajustar un persona = versión nueva, con motivo.
create table if not exists public.repme_buyer_persona_versions (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.repme_buyer_personas(id) on delete cascade,
  version int not null check (version >= 1),
  profile jsonb not null,
  ejemplares jsonb not null default '[]'::jsonb,
  report jsonb,                      -- conteos del validador (dato / dueño / inferencia / descartados), sin texto de fuentes
  change_reason text not null check (char_length(change_reason) between 1 and 400),
  created_at timestamptz not null default now(),
  unique (persona_id, version)
);
alter table public.repme_buyer_persona_versions enable row level security;   -- sin políticas: solo el servidor
