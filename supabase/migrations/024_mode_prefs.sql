-- Preferences per mode (docs/PLAN-LEADS.md, stage E1). Today empty for everyone; Lead generation will store its offer, ideal customer and exclusions under mode_prefs.business.
-- No backfill, no indexes (nothing queries it yet). The per-mode column of the usage log is added when callAI starts writing it (stage E2).
alter table public.repme_profiles add column if not exists mode_prefs jsonb not null default '{}'::jsonb;
