-- Seguimientos: números de WhatsApp que la persona dejó escritos en cualquier mensaje del hilo (los lee la revisión de Gmail; no se guarda el texto del mensaje).
alter table public.repme_followups add column if not exists wa_candidates jsonb;
alter table public.repme_followups add column if not exists wa_needs_area text;
