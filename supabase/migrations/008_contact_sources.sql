-- Multiple contact sources per person (src/lib/contact-points.ts): contact_channels jsonb keeps the typed points; the recommended channel can be any kind.
-- 'profile' stays valid for older rows (legacy manual channel).
alter table public.repme_opportunities drop constraint if exists repme_opportunities_recommended_channel_check;
alter table public.repme_opportunities add constraint repme_opportunities_recommended_channel_check check (
  recommended_channel is null or recommended_channel in ('email','whatsapp','phone','website','contact_form','linkedin','github','x','instagram','calendar','other','profile')
);
