-- UHL database, part 22: public numbers for the home page (counts only, no names)
create function public.public_stats()
returns table (season_name text, start_date date, signups integer, managers_wanted integer, teams integer, accounts integer, careers_linked integer)
language sql stable security definer set search_path = ''
as $$
  select se.name, se.start_date,
    (select count(*)::int from public.signups s where s.season_id = se.id and s.status <> 'withdrawn'),
    (select count(*)::int from public.signups s where s.season_id = se.id and s.status <> 'withdrawn' and s.wants_mgmt),
    (select count(*)::int from public.teams t where t.season_id = se.id and se.published),
    (select count(*)::int from public.profiles),
    (select count(*)::int from public.legacy_players where claimed_by is not null)
  from public.seasons se where not se.is_test
  order by se.signups_open desc, se.created_at desc limit 1
$$;
grant execute on function public.public_stats() to anon, authenticated;
