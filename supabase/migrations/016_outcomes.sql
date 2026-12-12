-- Results (docs/PLAN-RESULTADOS.md): how a meeting went (marked by the user), which channel was really used, and which discovery sources proposed the person.
alter table public.repme_opportunities add column if not exists outcome text check (outcome in ('collab','keep_in_touch','no_match'));
alter table public.repme_opportunities add column if not exists discovery_sources text[];
alter table public.repme_events drop constraint if exists repme_events_kind_check;
alter table public.repme_events add constraint repme_events_kind_check
  check (kind in ('exported','sent','contacted','reply','meeting_confirmed','closed','do_not_contact','no_reply_eligible','followup_confirmed','bad_recommendation','outcome'));
