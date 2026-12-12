-- Affinity preference (docs/PLAN-COMPLEMENTARIOS.md): who to meet — same field, complementary people, or both. Default keeps today's behaviour.
alter table public.repme_profiles add column if not exists affinity_prefs jsonb not null default '{"mode":"same","topics":[]}'::jsonb;
