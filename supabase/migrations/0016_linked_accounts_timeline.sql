-- UHL database, part 16: more linked accounts on profiles, and the career timeline knows which season each entry belongs to

alter table public.profiles
  add column xbox_gt  text check (char_length(xbox_gt) <= 32),
  add column psn_id   text check (char_length(psn_id) <= 32),
  add column youtube  text check (char_length(youtube) <= 60),
  add column x_handle text check (char_length(x_handle) <= 40);
grant update (xbox_gt, psn_id, youtube, x_handle) on public.profiles to authenticated;

drop function public.player_timeline(uuid);
create function public.player_timeline(uid uuid)
returns table (at timestamptz, kind text, title text, detail text, season_name text)
language sql stable security definer set search_path = ''
as $$
  select p.created_at, 'JOINED', 'Joined the new UHL site', null::text, null::text from public.profiles p where p.id = uid
  union all
  select n.changed_at, 'GAMERTAG', 'Changed gamertag', 'Previously ' || n.gamertag, null from public.profile_names n where n.user_id = uid
  union all
  select s.created_at, 'SIGNED UP', 'Signed up for ' || se.name, null, se.name from public.signups s join public.seasons se on se.id = s.season_id where s.user_id = uid and s.status <> 'withdrawn' and not se.is_test
  union all
  select l.claimed_at, 'HISTORY', 'Linked their UHL career as ' || l.name, null, null from public.legacy_players l where l.claimed_by = uid and l.claimed_at is not null
  union all
  select g.created_at, upper(g.kind), g.detail, null, se.name from public.league_log g left join public.seasons se on se.id = g.season_id
    where g.subject = uid and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid') and coalesce(se.published, false) and not coalesce(se.is_test, false)
  union all
  select d.created_at, 'DISCIPLINE', initcap(replace(d.kind, '_', ' ')) ||
      case when d.games is not null then ' (' || d.games || ' games)' else '' end, d.reason, se.name
    from public.discipline d left join public.seasons se on se.id = d.season_id where d.user_id = uid and d.is_public and not coalesce(se.is_test, false)
  order by 1 desc
$$;
grant execute on function public.player_timeline(uuid) to anon, authenticated;
