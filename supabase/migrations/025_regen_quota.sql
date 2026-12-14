-- 025 "Rewrite with AI" quota: regenerate_draft counts as 'regen_draft' (10 per user per day, 150 per month; src/lib/access.ts regenDraftQuota). Idempotent.
-- Until this is applied the server falls back to counting repme_usage_log rows (approximate cap), so the button works either way.
alter table public.repme_usage drop constraint if exists repme_usage_kind_check;
alter table public.repme_usage add constraint repme_usage_kind_check check (kind in ('run','cv','invite','page_read','regen_draft'));
