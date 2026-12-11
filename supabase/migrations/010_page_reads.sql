-- 010 Page reader quota (docs/PLAN-SCRAPING-CONTACTO.md): on-demand reads of a person's public pages count as 'page_read'
-- (20 per user per day, enforced by src/lib/access.ts pageReadQuota). Idempotent.
alter table public.repme_usage drop constraint if exists repme_usage_kind_check;
alter table public.repme_usage add constraint repme_usage_kind_check check (kind in ('run','cv','invite','page_read'));
