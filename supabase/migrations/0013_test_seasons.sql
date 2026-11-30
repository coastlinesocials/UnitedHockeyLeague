-- UHL database, part 13: test seasons (staff only sandboxes that never go public and can be deleted cleanly)

alter table public.seasons add column is_test boolean not null default false;

-- A test season is never published and never takes signups, whatever anyone ticks
create function public.guard_test_season()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.is_test <> old.is_test then raise exception 'A season can''t be switched to or from a test season after it''s created'; end if;
  if new.is_test then new.published := false; new.signups_open := false; end if;
  return new;
end $$;
create trigger seasons_test_guard before insert or update on public.seasons
  for each row execute function public.guard_test_season();

-- Only staff can see test seasons
drop policy "Seasons are public" on public.seasons;
create policy "Seasons are public, test seasons are staff only" on public.seasons for select to anon, authenticated
  using (not is_test or public.my_staff_role() is not null);

-- Leadership wipes a test season and everything in it. Real seasons can't be deleted this way.
create function public.delete_test_season(sid text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish') then raise exception 'Leadership only'; end if;
  if not exists (select 1 from public.seasons where id = sid and is_test) then raise exception 'That is not a test season'; end if;
  delete from public.offers where team_id in (select id from public.teams where season_id = sid);
  delete from public.team_staff where team_id in (select id from public.teams where season_id = sid);
  delete from public.roster_spots where season_id = sid;
  delete from public.teams where season_id = sid;
  delete from public.discipline where season_id = sid;
  delete from public.league_log where season_id = sid;
  delete from public.seasons where id = sid;
end $$;
revoke execute on function public.delete_test_season(text) from public, anon;
grant execute on function public.delete_test_season(text) to authenticated;

-- Test season moves never show on public player timelines
create or replace function public.player_timeline(uid uuid)
returns table (at timestamptz, kind text, title text, detail text)
language sql stable security definer set search_path = ''
as $$
  select p.created_at, 'JOINED', 'Joined the new UHL site', null from public.profiles p where p.id = uid
  union all
  select n.changed_at, 'GAMERTAG', 'Changed gamertag', 'Previously ' || n.gamertag from public.profile_names n where n.user_id = uid
  union all
  select s.created_at, 'SIGNED UP', 'Signed up for ' || se.name, null from public.signups s join public.seasons se on se.id = s.season_id where s.user_id = uid and s.status <> 'withdrawn' and not se.is_test
  union all
  select l.claimed_at, 'HISTORY', 'Linked their UHL career as ' || l.name, null from public.legacy_players l where l.claimed_by = uid and l.claimed_at is not null
  union all
  select g.created_at, upper(g.kind), g.detail, null from public.league_log g left join public.seasons se on se.id = g.season_id
    where g.subject = uid and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid') and coalesce(se.published, false) and not coalesce(se.is_test, false)
  union all
  select d.created_at, 'DISCIPLINE', initcap(replace(d.kind, '_', ' ')) ||
      case when d.games is not null then ' (' || d.games || ' games)' else '' end, d.reason
    from public.discipline d left join public.seasons se on se.id = d.season_id where d.user_id = uid and d.is_public and not coalesce(se.is_test, false)
  order by 1 desc
$$;

-- And a player's current season status ignores test seasons
create or replace function public.player_season(uid uuid)
returns table (season_name text, status text, team_name text, roster_status text)
language sql stable security definer set search_path = ''
as $$
  select se.name, s.status, t.name, r.status
  from public.signups s join public.seasons se on se.id = s.season_id
  left join public.roster_spots r on r.user_id = s.user_id and r.season_id = s.season_id
  left join public.teams t on t.id = r.team_id and se.published
  where s.user_id = uid and not se.is_test order by s.created_at desc limit 1
$$;

-- Removing a whole team (Season creator) takes its management and roster with it; skip the per-person log lines
-- for a team that no longer exists instead of failing
create or replace function public.log_team_staff()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; who text; r record;
begin
  r := coalesce(new, old);
  select name, season_id into t from public.teams where id = r.team_id;
  if t.name is null then return r; end if;
  select coalesce(gamertag, discord_name) into who from public.profiles where id = r.user_id;
  insert into public.league_log (season_id, subject, kind, detail) values (t.season_id, r.user_id, 'management',
    case tg_op when 'INSERT' then coalesce(who, 'Player') || ' named ' || upper(new.role) || ' of ' || t.name
               when 'DELETE' then coalesce(who, 'Player') || ' removed as ' || upper(old.role) || ' of ' || t.name
               else coalesce(who, 'Player') || ' changed from ' || upper(old.role) || ' to ' || upper(new.role) || ' of ' || t.name end);
  return r;
end $$;

create or replace function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text;
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' added to ' || tn || ' (' || new.acquired || ')');
    update public.signups set status = 'signed' where user_id = new.user_id and season_id = new.season_id;
  elsif tg_op = 'DELETE' then
    if tn is not null then
      insert into public.league_log (season_id, subject, kind, detail) values (old.season_id, old.user_id, 'roster', who || ' released by ' || tn);
    end if;
    update public.signups set status = 'bidding_eligible' where user_id = old.user_id and season_id = old.season_id and status = 'signed';
  else
    if new.team_id <> old.team_id then
      select name into tn2 from public.teams where id = old.team_id;
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' moved from ' || coalesce(tn2, 'a removed team') || ' to ' || tn);
    end if;
    if new.status <> old.status then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' (' || tn || ') ' || case new.status when 'ir' then 'placed on IR' when 'camp' then 'moved to training camp' else 'activated' end);
    end if;
    if new.contract_amount is distinct from old.contract_amount or new.contract_seasons <> old.contract_seasons then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'contract', who || ' (' || tn || ') contract now ' || coalesce('$' || to_char(new.contract_amount, 'FM999,999,999'), 'unset') || ' for ' || new.contract_seasons || ' season' || case when new.contract_seasons > 1 then 's' else '' end);
    end if;
  end if;
  return r;
end $$;
