-- 014: viables y seleccionadas por fuente de descubrimiento (suma sin tocar el contador de corridas).
create or replace function public.bump_source_outcomes(p_day date, p_source text, p_user uuid, p_viable int, p_selected int)
returns void language sql security definer set search_path = public as $$
  insert into public.repme_source_stats_daily as s (day, source_id, user_id, viable_new, selected) values (p_day, p_source, p_user, p_viable, p_selected)
  on conflict (day, source_id, user_id) do update set viable_new = s.viable_new + excluded.viable_new, selected = s.selected + excluded.selected;
$$;
revoke all on function public.bump_source_outcomes(date, text, uuid, int, int) from public, anon, authenticated;
grant execute on function public.bump_source_outcomes(date, text, uuid, int, int) to service_role;
