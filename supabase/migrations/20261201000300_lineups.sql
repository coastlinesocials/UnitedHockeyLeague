-- UHL: game availability and lineups.
-- Players tap the positions they can play for each game (or say they can't make it).
-- The owner, GM or AGM sets one player per position. Their own team sees the lines right away,
-- everyone else 24 hours before puck drop. Lineups lock at puck drop. Suspended players can't be added.

create table public.game_availability (
  game_id     bigint not null references public.games (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  team_id     bigint not null references public.teams (id) on delete cascade,
  positions   text[] not null default '{}' check (positions <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[]),
  updated_at  timestamptz not null default now(),
  primary key (game_id, user_id)
);
create table public.game_lineups (
  game_id     bigint not null references public.games (id) on delete cascade,
  team_id     bigint not null references public.teams (id) on delete cascade,
  pos         text not null check (pos in ('C', 'LW', 'RW', 'LD', 'RD', 'G')),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  set_by      uuid references public.profiles (id) on delete set null,
  set_at      timestamptz not null default now(),
  primary key (game_id, team_id, pos),
  unique (game_id, user_id)
);

create function public.on_team(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.roster_spots where team_id = tid and user_id = (select auth.uid()) and status in ('active', 'camp', 'ir'))
          or public.is_team_mgmt(tid) $$;
grant execute on function public.on_team(bigint) to authenticated;

-- Is this player sitting out a suspension for this game? Returns the reason, or null.
create function public.suspended_for(uid uuid, gid bigint) returns text language plpgsql stable security definer set search_path = ''
as $$
declare g record; d record; tid bigint; served int;
begin
  select * into g from public.games where id = gid;
  for d in select * from public.discipline where user_id = uid and kind in ('suspension', 'ban') and lifted_at is null and created_at < g.starts_at loop
    if d.kind = 'ban' then return 'Banned from the league'; end if;
    if d.until_date is not null and (g.starts_at at time zone 'America/New_York')::date <= d.until_date then return 'Suspended until ' || to_char(d.until_date, 'Mon DD'); end if;
    if d.games is not null then
      select team_id into tid from public.roster_spots where user_id = uid and season_id = g.season_id;
      select count(*) into served from public.games x where x.season_id = g.season_id and x.status = 'final' and x.starts_at > d.created_at and x.starts_at < g.starts_at
        and (x.home_id = tid or x.away_id = tid);
      if served < d.games then return 'Suspended: ' || (d.games - served) || ' of ' || d.games || ' games left'; end if;
    end if;
  end loop;
  return null;
end $$;
grant execute on function public.suspended_for(uuid, bigint) to authenticated;

alter table public.game_availability enable row level security;
alter table public.game_lineups enable row level security;
grant select on public.game_availability to authenticated;
grant select on public.game_lineups to anon, authenticated;

create policy "Players see their own, their team sees the team's" on public.game_availability for select to authenticated
  using (user_id = (select auth.uid()) or public.is_team_mgmt(team_id) or public.is_support());

create policy "Own team now, everyone 24 hours before puck drop" on public.game_lineups for select to anon, authenticated
  using (exists (select 1 from public.games g where g.id = game_id and public.schedule_visible(g.season_id)
                 and (now() >= g.starts_at - interval '24 hours' or public.my_staff_role() is not null or public.on_team(team_id))));

-- A player says which positions they can play for a game. cant = true means they can't make it;
-- clearing every position without that just takes their answer back.
create function public.set_availability(gid bigint, wants text[], cant boolean default false) returns void language plpgsql security definer set search_path = ''
as $$
declare g record; tid bigint; me uuid := auth.uid();
begin
  select * into g from public.games where id = gid;
  if g.id is null then raise exception 'Game not found'; end if;
  if now() >= g.starts_at then raise exception 'This game has started. Lineups are locked.'; end if;
  select team_id into tid from public.roster_spots where user_id = me and team_id in (g.home_id, g.away_id) and status in ('active', 'camp');
  if tid is null then raise exception 'You''re not on either team''s roster for this game'; end if;
  wants := case when cant then '{}' else coalesce(wants, '{}') end;
  if not cant and cardinality(wants) = 0 then delete from public.game_availability where game_id = gid and user_id = me; return; end if;
  if not wants <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[] then raise exception 'Unknown position'; end if;
  insert into public.game_availability (game_id, user_id, team_id, positions, updated_at) values (gid, me, tid, wants, now())
    on conflict (game_id, user_id) do update set positions = excluded.positions, team_id = excluded.team_id, updated_at = now();
  -- saying you can't make it takes you out of a lineup you were in
  if cant and exists (select 1 from public.game_lineups where game_id = gid and user_id = me) then
    delete from public.game_lineups where game_id = gid and user_id = me;
    if not public.season_is_test(g.season_id) then
      perform public.notify_team(tid, 'lineup', public.player_name(me) || ' can''t make a game', 'They were in your lineup. Pick someone else before puck drop.', 'manager.html#lineups');
    end if;
  end if;
end $$;
grant execute on function public.set_availability(bigint, text[], boolean) to authenticated;

-- Management sets the lineup: {"C": uid, "LW": uid, ...}. Missing or null positions are left open.
create function public.set_lineup(gid bigint, tid bigint, slots jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare g record; k text; uid uuid; why text; staff boolean := public.is_support(); before uuid[]; opp text; at text;
begin
  select * into g from public.games where id = gid;
  if g.id is null then raise exception 'Game not found'; end if;
  if tid not in (g.home_id, g.away_id) then raise exception 'That team isn''t in this game'; end if;
  if not staff and not public.is_team_mgmt(tid) then raise exception 'Only this team''s owner, GM or AGM can set the lineup'; end if;
  if not staff and now() >= g.starts_at then raise exception 'Lineups lock at puck drop'; end if;
  if g.status in ('final', 'cancelled') and not staff then raise exception 'This game is over'; end if;
  select array_agg(user_id) into before from public.game_lineups where game_id = gid and team_id = tid;
  delete from public.game_lineups where game_id = gid and team_id = tid;
  for k in select jsonb_object_keys(coalesce(slots, '{}'::jsonb)) loop
    continue when slots ->> k is null or slots ->> k = '';
    if k not in ('C', 'LW', 'RW', 'LD', 'RD', 'G') then raise exception 'Unknown position %', k; end if;
    uid := (slots ->> k)::uuid;
    if not exists (select 1 from public.roster_spots where team_id = tid and user_id = uid and status in ('active', 'camp')) then
      raise exception '% isn''t on the active roster', public.player_name(uid);
    end if;
    why := public.suspended_for(uid, gid);
    if why is not null then raise exception '% can''t play: %', public.player_name(uid), why; end if;
    if exists (select 1 from public.game_lineups where game_id = gid and user_id = uid) then raise exception '% is in the lineup twice', public.player_name(uid); end if;
    insert into public.game_lineups (game_id, team_id, pos, user_id, set_by) values (gid, tid, k, uid, auth.uid());
  end loop;
  if not public.season_is_test(g.season_id) then
    select abbr into opp from public.teams where id = case when tid = g.home_id then g.away_id else g.home_id end;
    at := to_char(g.starts_at at time zone 'America/New_York', 'Dy Mon DD, HH12:MI AM') || ' ET';
    perform public.notify(l.user_id, 'lineup', 'You''re in the lineup at ' || l.pos, case when tid = g.home_id then 'vs ' else 'at ' end || opp || ' · ' || at, 'lineups.html')
      from public.game_lineups l where l.game_id = gid and l.team_id = tid and not (l.user_id = any (coalesce(before, '{}')));
  end if;
end $$;
grant execute on function public.set_lineup(bigint, bigint, jsonb) to authenticated;

-- Players on a team see who's available for their team's games (for the lineup screen)
create function public.team_availability(gid bigint, tid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, primary_pos text, secondary_pos text[], status text, answered boolean, positions text[], suspended text)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, p.gamertag, p.avatar_url, p.primary_pos, p.secondary_pos, r.status, a.user_id is not null, coalesce(a.positions, '{}'), public.suspended_for(r.user_id, gid)
    from public.roster_spots r join public.profiles p on p.id = r.user_id
    left join public.game_availability a on a.game_id = gid and a.user_id = r.user_id
   where r.team_id = tid and r.status in ('active', 'camp') and (public.is_team_mgmt(tid) or public.is_support())
$$;
grant execute on function public.team_availability(bigint, bigint) to authenticated;
