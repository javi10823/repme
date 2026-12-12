-- Ciudad de búsqueda libre: vacía = se busca en la ciudad donde vive el usuario (profile.city).
alter table public.repme_profiles add column if not exists search_city text;
