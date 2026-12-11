-- "Not a good recommendation": short reason chosen by the user (enum code only, never free text) and a new event kind.
alter table public.repme_opportunities add column if not exists feedback_reason text;
alter table public.repme_events drop constraint if exists repme_events_kind_check;
alter table public.repme_events add constraint repme_events_kind_check
  check (kind in ('exported','sent','contacted','reply','meeting_confirmed','closed','do_not_contact','no_reply_eligible','followup_confirmed','bad_recommendation'));
