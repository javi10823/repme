-- Verificación de emails de pago (ZeroBounce): caché por hash del email (no se guarda la dirección) y fila de control de la fuente con tope mensual.
create table if not exists public.repme_email_checks (
  email_hash text primary key,
  domain text not null,
  status text not null,            -- valid | invalid | catch-all | unknown | spamtrap | abuse | do_not_mail
  sub_status text,
  checked_at timestamptz not null default now()
);
alter table public.repme_email_checks enable row level security;
revoke all on public.repme_email_checks from anon, authenticated;
insert into public.repme_source_settings (source_id, mode, monthly_cap_usd) values ('email_verify', 'shadow', 2.00) on conflict (source_id) do nothing;
