-- Seguimientos: el dueño abrió WhatsApp con el número que la persona dejó en su respuesta (el payload no lleva el número).
alter table public.repme_events drop constraint if exists repme_events_kind_check;
alter table public.repme_events add constraint repme_events_kind_check
  check (kind in ('exported','sent','contacted','reply','meeting_confirmed','closed','do_not_contact','no_reply_eligible','followup_confirmed','bad_recommendation','outcome','bounced','whatsapp_opened'));
