-- Ajustes: "mandar el link de agenda solo en reuniones por videollamada". Default apagado: nadie cambia de comportamiento hasta activarlo.
alter table public.repme_profiles add column if not exists scheduling_online_only boolean not null default false;
