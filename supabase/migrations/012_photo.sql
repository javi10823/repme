-- 012: photo link of a person, taken ONLY from their own website (JSON-LD Person.image, or og:image on the home of a site whose
-- domain carries their name). RepMe stores just the https URL; the browser loads it directly (no referrer) and falls back to
-- initials. The image is never downloaded or copied. Idempotent. Apply BEFORE deploying the code that writes it (the code also
-- tolerates the column being absent: it retries the write without photo_url).
alter table public.repme_opportunities add column if not exists photo_url text;

alter table public.repme_opportunities drop constraint if exists repme_opportunities_photo_url_check;
alter table public.repme_opportunities add constraint repme_opportunities_photo_url_check
  check (photo_url is null or (photo_url like 'https://%' and length(photo_url) <= 500));
