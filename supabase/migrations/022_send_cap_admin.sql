-- Tope diario de envíos fijado por el Admin para un usuario (null = el básico de 10). La rampa por salud de la cuenta lo limita en código (src/lib/send-quota.ts).
alter table public.repme_profiles add column if not exists send_cap_admin int check (send_cap_admin is null or send_cap_admin between 1 and 25);
