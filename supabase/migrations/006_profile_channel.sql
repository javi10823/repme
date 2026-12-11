-- A verified person without a published email/WhatsApp can be recommended with their public profile as a manual channel (the user writes to them by hand).
alter table public.repme_opportunities drop constraint if exists repme_opportunities_recommended_channel_check;
alter table public.repme_opportunities add constraint repme_opportunities_recommended_channel_check check (recommended_channel in ('email','whatsapp','profile'));
