-- Ciudad de búsqueda de cada persona recomendada (para mostrarla como etiqueta en los listados).
alter table public.repme_opportunities add column if not exists city text;
update public.repme_opportunities o
   set city = nullif(trim(split_part(coalesce(nullif(r.profile_snapshot->>'search_city', ''), r.profile_snapshot->>'city'), ',', 1)), '')
  from public.repme_runs r
 where r.id = o.run_id and o.city is null;
