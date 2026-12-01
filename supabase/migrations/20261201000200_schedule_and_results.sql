-- UHL: schedule, results, box scores, standings and stats.
-- Staff build the schedule from the season's nights and times (Eastern), edit it and publish it.
-- Team management report scores and their own players' box score. Either side can fix their report
-- for 12 hours after the first report, then it locks. A different score from the other team opens a dispute ticket.

alter table public.seasons add column if not exists schedule_published boolean not null default false;

create table public.games (
  id             bigint generated always as identity primary key,
  season_id      text not null references public.seasons (id) on delete cascade,
  kind           text not null default 'regular' check (kind in ('preseason', 'regular', 'playoff')),
  week           smallint,
  starts_at      timestamptz not null,
  home_id        bigint not null references public.teams (id),
  away_id        bigint not null references public.teams (id),
  status         text not null default 'scheduled' check (status in ('scheduled', 'final', 'postponed', 'cancelled')),
  home_score     smallint check (home_score between 0 and 99),
  away_score     smallint check (away_score between 0 and 99),
  decided        text check (decided in ('reg', 'ot', 'so')),
  forfeit        boolean not null default false,
  reported_team  bigint references public.teams (id) on delete set null,
  reported_by    uuid references public.profiles (id) on delete set null,
  reported_at    timestamptz,
  confirmed      boolean not null default false,
  locked         boolean not null default false,
  disputed       boolean not null default false,
  dispute_note   text check (char_length(dispute_note) <= 1000),
  dispute_ticket bigint references public.tickets (id) on delete set null,
  note           text check (char_length(note) <= 300),
  created_at     timestamptz not null default now(),
  check (home_id <> away_id)
);
create index games_season_time on public.games (season_id, starts_at);
create index games_home on public.games (home_id);
create index games_away on public.games (away_id);

create table public.game_players (
  game_id   bigint not null references public.games (id) on delete cascade,
  team_id   bigint not null references public.teams (id),
  user_id   uuid not null references public.profiles (id) on delete cascade,
  pos       text not null check (pos in ('C', 'LW', 'RW', 'LD', 'RD', 'G')),
  g         smallint not null default 0 check (g between 0 and 30),
  a         smallint not null default 0 check (a between 0 and 30),
  pm        smallint not null default 0 check (pm between -30 and 30),
  sog       smallint not null default 0 check (sog between 0 and 99),
  hits      smallint not null default 0 check (hits between 0 and 99),
  pim       smallint not null default 0 check (pim between 0 and 99),
  sa        smallint not null default 0 check (sa between 0 and 99),
  ga        smallint not null default 0 check (ga between 0 and 99),
  primary key (game_id, user_id)
);
create index game_players_user on public.game_players (user_id);

-- Who can see a game: the season is visible to them, and the schedule is published (or they're staff or management in it)
create function public.schedule_visible(sid text) returns boolean language sql stable security definer set search_path = ''
as $$ select public.season_visible(sid) and (public.my_staff_role() is not null
          or coalesce((select schedule_published from public.seasons where id = sid), false)
          or exists (select 1 from public.team_staff s join public.teams t on t.id = s.team_id where t.season_id = sid and s.user_id = (select auth.uid()))) $$;
grant execute on function public.schedule_visible(text) to anon, authenticated;

alter table public.games enable row level security;
alter table public.game_players enable row level security;
grant select on public.games, public.game_players to anon, authenticated;
create policy "Games follow the season and schedule" on public.games for select to anon, authenticated using (public.schedule_visible(season_id));
create policy "Box scores follow their game" on public.game_players for select to anon, authenticated
  using (exists (select 1 from public.games g where g.id = game_id and public.schedule_visible(g.season_id)));

-- A team that has played or been scheduled can't be deleted, only retired. Deleting a whole test season still works.
create function public.guard_team_delete() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.seasons where id = old.season_id)
     and exists (select 1 from public.games where home_id = old.id or away_id = old.id) then
    raise exception 'This team is on the schedule. Retire it instead of deleting it.';
  end if;
  return old;
end $$;
create trigger teams_guard_delete before delete on public.teams for each row execute function public.guard_team_delete();

-- Season settings are in Eastern time
create function public.season_tz(sid text) returns text language sql stable security definer set search_path = ''
as $$ select coalesce((select settings ->> 'tz' from public.seasons where id = sid), 'America/New_York') $$;

-- ---------------------------------------------------------------
-- Build the schedule
-- Every active team plays in every time slot on every game night (a round robin, round after round).
-- rebuild = true keeps anything already played or reported and refills the rest.
-- ---------------------------------------------------------------
create function public.generate_schedule(sid text, first_day date, nweeks int, rebuild boolean default false)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  s record; ids bigint[]; n int; m int; rounds int; k int := 0; made int := 0;
  d date; t text; at timestamptz; r int; i int; a bigint; b bigint; arr bigint[]; tz text;
  dn text[] := array['sun','mon','tue','wed','thu','fri','sat'];
begin
  if not public.is_lead() then raise exception 'Only league leadership can build the schedule'; end if;
  select * into s from public.seasons where id = sid;
  if s.id is null then raise exception 'Season not found'; end if;
  if nweeks is null or nweeks < 1 or nweeks > 40 then raise exception 'Weeks should be 1 to 40'; end if;
  if first_day is null then raise exception 'Pick a start date'; end if;
  select array_agg(id order by id) into ids from public.teams where season_id = sid and active;
  n := coalesce(array_length(ids, 1), 0);
  if n < 2 then raise exception 'Add at least two active teams first'; end if;
  if coalesce(array_length(s.game_nights, 1), 0) = 0 or coalesce(array_length(s.game_times, 1), 0) = 0 then raise exception 'Set game nights and times in the season settings first'; end if;
  tz := public.season_tz(sid);

  if rebuild then
    delete from public.games where season_id = sid and kind = 'regular' and reported_at is null and status <> 'final' and starts_at > now();
  elsif exists (select 1 from public.games where season_id = sid and kind = 'regular') then
    raise exception 'This season already has a schedule. Use Rebuild to refill the games that haven''t been played.';
  end if;

  if n % 2 = 1 then ids := ids || array[null::bigint]; end if;
  m := array_length(ids, 1); rounds := m - 1;

  for day_i in 0 .. nweeks * 7 - 1 loop
    d := first_day + day_i;
    continue when not (dn[extract(dow from d)::int + 1] = any (s.game_nights));
    for t in select x from unnest(s.game_times) x order by x loop
      at := (d + t::time) at time zone tz;
      r := k % rounds;
      if not (rebuild and (at <= now() or exists (select 1 from public.games where season_id = sid and kind = 'regular' and starts_at = at))) then
        -- circle method: the first team stays put, everyone else rotates one place per round
        arr := array[ids[1]];
        for i in 0 .. m - 2 loop arr := arr || ids[2 + ((i + r) % (m - 1))]; end loop;
        for i in 1 .. m / 2 loop
          a := arr[i]; b := arr[m + 1 - i];
          continue when a is null or b is null;
          if (i + k) % 2 = 0 then
            insert into public.games (season_id, kind, week, starts_at, home_id, away_id) values (sid, 'regular', day_i / 7 + 1, at, a, b);
          else
            insert into public.games (season_id, kind, week, starts_at, home_id, away_id) values (sid, 'regular', day_i / 7 + 1, at, b, a);
          end if;
          made := made + 1;
        end loop;
      end if;
      k := k + 1;
    end loop;
  end loop;

  update public.seasons set start_date = first_day, weeks = nweeks where id = sid;
  insert into public.league_log (season_id, kind, detail) values (sid, 'schedule',
    case when rebuild then 'Schedule rebuilt: ' else 'Schedule built: ' end || made || ' games over ' || nweeks || ' weeks starting ' || to_char(first_day, 'Mon DD'));
  return made;
end $$;
grant execute on function public.generate_schedule(text, date, int, boolean) to authenticated;

-- Remove every unplayed regular season game (to start over)
create function public.clear_schedule(sid text) returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not public.is_lead() then raise exception 'Only league leadership can clear the schedule'; end if;
  delete from public.games where season_id = sid and kind = 'regular' and reported_at is null and status <> 'final';
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.clear_schedule(text) to authenticated;

-- Add or edit a single game. Date and time are Eastern.
create function public.save_game(gid bigint, sid text, d date, t text, home bigint, away bigint, st text default 'scheduled', k text default 'regular', wk int default null, msg text default null)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare g record; at timestamptz; season text;
begin
  if not public.is_support() then raise exception 'Only staff can edit the schedule'; end if;
  if gid is not null then
    select * into g from public.games where id = gid;
    if g.id is null then raise exception 'Game not found'; end if;
    season := g.season_id;
  else
    season := sid;
  end if;
  if not exists (select 1 from public.teams where id = home and season_id = season) or not exists (select 1 from public.teams where id = away and season_id = season) then
    raise exception 'Pick two teams from this season';
  end if;
  if home = away then raise exception 'A team can''t play itself'; end if;
  if t !~ '^[0-9]{1,2}:[0-9]{2}$' then raise exception 'Time should look like 21:30'; end if;
  at := (d + t::time) at time zone public.season_tz(season);
  if st not in ('scheduled', 'postponed', 'cancelled') then st := 'scheduled'; end if;
  if gid is null then
    insert into public.games (season_id, kind, week, starts_at, home_id, away_id, status, note)
      values (season, coalesce(k, 'regular'), wk, at, home, away, st, nullif(trim(msg), '')) returning id into gid;
  else
    if g.status = 'final' and (home <> g.home_id or away <> g.away_id) then raise exception 'This game has a result. Clear the result before changing teams.'; end if;
    update public.games set starts_at = at, home_id = home, away_id = away, note = nullif(trim(msg), ''),
      status = case when g.status = 'final' then 'final' else st end, week = coalesce(wk, week), kind = coalesce(k, kind)
     where id = gid;
    if g.status <> 'final' and (at <> g.starts_at or st <> g.status) and not public.season_is_test(season) then
      perform public.notify_team(x, 'schedule', 'Game ' || case when st = 'postponed' then 'postponed' when st = 'cancelled' then 'cancelled' else 'moved' end,
        (select abbr from public.teams where id = away) || ' at ' || (select abbr from public.teams where id = home) || ' · now ' || to_char(at at time zone 'America/New_York', 'Dy Mon DD HH12:MI AM') || ' ET', 'game.html?id=' || gid)
      from unnest(array[home, away]) x;
    end if;
  end if;
  return gid;
end $$;
grant execute on function public.save_game(bigint, text, date, text, bigint, bigint, text, text, int, text) to authenticated;

create function public.delete_game(gid bigint) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_support() then raise exception 'Only staff can edit the schedule'; end if;
  if exists (select 1 from public.games where id = gid and (status = 'final' or reported_at is not null)) and not public.is_lead() then
    raise exception 'This game has a result. Leadership can clear it first.';
  end if;
  delete from public.games where id = gid;
end $$;
grant execute on function public.delete_game(bigint) to authenticated;

-- ---------------------------------------------------------------
-- Results
-- ---------------------------------------------------------------
create function public.game_window_open(g public.games) returns boolean language sql stable
as $$ select not g.locked and (g.reported_at is null or now() < g.reported_at + interval '12 hours') $$;

-- Report or fix a result for one side. tid is the team reporting. Staff can pass tid = null to set the score only.
-- players: [{user_id, pos, g, a, pm, sog, hits, pim, sa, ga}] for tid's players.
create function public.report_game(gid bigint, tid bigint, hs int, aws int, how text, players jsonb default null, finalize boolean default false)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  g public.games%rowtype; staff boolean := public.is_support(); other bigint; res text; mine int; so int := 0; p jsonb;
  hn text; an text; tk bigint;
begin
  select * into g from public.games where id = gid for update;
  if g.id is null then raise exception 'Game not found'; end if;
  if g.status = 'cancelled' then raise exception 'This game was cancelled'; end if;
  if tid is not null and tid not in (g.home_id, g.away_id) then raise exception 'That team isn''t in this game'; end if;
  if not staff then
    if tid is null or not public.is_team_mgmt(tid) then raise exception 'Only this team''s management can report it'; end if;
    if now() < g.starts_at - interval '10 minutes' then raise exception 'This game hasn''t started yet'; end if;
    if not public.game_window_open(g) then raise exception 'This result is locked. Open a Game dispute ticket if something is wrong.'; end if;
  end if;
  if hs is null or aws is null or hs < 0 or aws < 0 or hs > 99 or aws > 99 then raise exception 'Enter both scores'; end if;
  if hs = aws then raise exception 'Hockey games can''t end in a tie. Check the score.'; end if;
  how := coalesce(how, 'reg');
  if how not in ('reg', 'ot', 'so') then raise exception 'Pick regulation, overtime or shootout'; end if;
  if how <> 'reg' and abs(hs - aws) <> 1 then raise exception 'Overtime and shootout games are decided by one goal'; end if;
  select abbr into hn from public.teams where id = g.home_id;
  select abbr into an from public.teams where id = g.away_id;
  other := case when tid = g.home_id then g.away_id else g.home_id end;

  if g.status <> 'final' or g.reported_at is null then
    update public.games set status = 'final', home_score = hs, away_score = aws, decided = how, reported_team = tid,
      reported_by = auth.uid(), reported_at = now(), confirmed = staff and tid is null, locked = locked or (staff and finalize)
     where id = gid;
    res := 'reported';
    if tid is not null and not public.season_is_test(g.season_id) then
      perform public.notify_team(other, 'game', 'Result reported: ' || an || ' ' || aws || ', ' || hn || ' ' || hs || case how when 'ot' then ' (OT)' when 'so' then ' (SO)' else '' end,
        'Add your box score. If the score is wrong, report the right one within 12 hours and staff will look at it.', 'manager.html#games');
    end if;
  elsif g.home_score = hs and g.away_score = aws and g.decided = how then
    update public.games set confirmed = confirmed or (tid is distinct from reported_team), locked = locked or (staff and finalize) where id = gid;
    res := case when tid is distinct from g.reported_team then 'confirmed' else 'saved' end;
  elsif staff or tid = g.reported_team then
    update public.games set home_score = hs, away_score = aws, decided = how, confirmed = staff and tid is null,
      locked = locked or (staff and finalize), disputed = case when staff then false else disputed end where id = gid;
    res := 'updated';
  else
    -- the other team says something different: flag it and open a ticket for staff
    if not g.disputed then
      insert into public.tickets (user_id, category, subject) values (auth.uid(), 'dispute', 'Score dispute: ' || an || ' at ' || hn || ', ' || to_char(g.starts_at at time zone 'America/New_York', 'Mon DD HH12:MI AM')) returning id into tk;
      insert into public.ticket_messages (ticket_id, author, body) values (tk, auth.uid(),
        'Reported: ' || an || ' ' || g.away_score || ', ' || hn || ' ' || g.home_score || coalesce(' (' || upper(nullif(g.decided, 'reg')) || ')', '') ||
        E'.\nWe have: ' || an || ' ' || aws || ', ' || hn || ' ' || hs || coalesce(' (' || upper(nullif(how, 'reg')) || ')', '') || E'.\nGame #' || gid);
      update public.games set disputed = true, dispute_ticket = tk,
        dispute_note = an || ' ' || aws || ', ' || hn || ' ' || hs || coalesce(' (' || upper(nullif(how, 'reg')) || ')', '') where id = gid;
      if not public.season_is_test(g.season_id) then
        perform public.notify_team(g.reported_team, 'game', 'Score disputed: ' || an || ' at ' || hn, 'The other team reported a different score. Staff will sort it out.', 'manager.html#games');
      end if;
    end if;
    res := 'disputed';
  end if;

  -- box score for this team's players
  if players is not null and tid is not null then
    select * into g from public.games where id = gid;
    if g.decided = 'so' and ((tid = g.home_id and g.home_score > g.away_score) or (tid = g.away_id and g.away_score > g.home_score)) then so := 1; end if;
    if jsonb_array_length(players) > 0 then
      select coalesce(sum(coalesce((x ->> 'g')::int, 0)), 0) into mine from jsonb_array_elements(players) x;
      if res <> 'disputed' and mine <> (case when tid = g.home_id then g.home_score else g.away_score end) - so then
        raise exception 'Your players'' goals add up to %, but the score says %. Check the box score.', mine, (case when tid = g.home_id then g.home_score else g.away_score end) - so;
      end if;
    end if;
    delete from public.game_players where game_id = gid and team_id = tid;
    for p in select * from jsonb_array_elements(players) loop
      if not staff and not exists (select 1 from public.roster_spots where team_id = tid and user_id = (p ->> 'user_id')::uuid and status in ('active', 'camp')) then
        raise exception '% isn''t on your roster', public.player_name((p ->> 'user_id')::uuid);
      end if;
      insert into public.game_players (game_id, team_id, user_id, pos, g, a, pm, sog, hits, pim, sa, ga) values (gid, tid, (p ->> 'user_id')::uuid, p ->> 'pos',
        coalesce((p ->> 'g')::int, 0), coalesce((p ->> 'a')::int, 0), coalesce((p ->> 'pm')::int, 0), coalesce((p ->> 'sog')::int, 0),
        coalesce((p ->> 'hits')::int, 0), coalesce((p ->> 'pim')::int, 0), coalesce((p ->> 'sa')::int, 0), coalesce((p ->> 'ga')::int, 0));
    end loop;
  end if;
  return res;
end $$;
grant execute on function public.report_game(bigint, bigint, int, int, text, jsonb, boolean) to authenticated;

-- Raise a dispute without changing the score (box score problems, a missed goal, a disconnect)
create function public.dispute_game(gid bigint, tid bigint, msg text) returns bigint language plpgsql security definer set search_path = ''
as $$
declare g record; tk bigint; hn text; an text;
begin
  select * into g from public.games where id = gid;
  if g.id is null then raise exception 'Game not found'; end if;
  if tid not in (g.home_id, g.away_id) or not public.is_team_mgmt(tid) then raise exception 'Only this game''s management can dispute it'; end if;
  if coalesce(trim(msg), '') = '' then raise exception 'Tell staff what''s wrong'; end if;
  if g.dispute_ticket is not null and exists (select 1 from public.tickets where id = g.dispute_ticket) then
    insert into public.ticket_messages (ticket_id, author, body) values (g.dispute_ticket, auth.uid(), public.player_name(auth.uid()) || ': ' || left(trim(msg), 3800));
    update public.games set disputed = true where id = gid;
    return g.dispute_ticket;
  end if;
  select abbr into hn from public.teams where id = g.home_id; select abbr into an from public.teams where id = g.away_id;
  insert into public.tickets (user_id, category, subject) values (auth.uid(), 'dispute', 'Game dispute: ' || an || ' at ' || hn || ', ' || to_char(g.starts_at at time zone 'America/New_York', 'Mon DD HH12:MI AM')) returning id into tk;
  insert into public.ticket_messages (ticket_id, author, body) values (tk, auth.uid(), left(trim(msg), 3900) || E'\n\nGame #' || gid);
  update public.games set disputed = true, dispute_ticket = tk, dispute_note = left(trim(msg), 1000) where id = gid;
  return tk;
end $$;
grant execute on function public.dispute_game(bigint, bigint, text) to authenticated;

-- Staff: lock, unlock, clear a dispute, or wipe a result
create function public.staff_game(gid bigint, what text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_support() then raise exception 'Only staff can do this'; end if;
  if what = 'lock' then update public.games set locked = true where id = gid;
  elsif what = 'unlock' then update public.games set locked = false, reported_at = case when reported_at is not null then now() end where id = gid;
  elsif what = 'resolve' then update public.games set disputed = false, locked = true, confirmed = true where id = gid;
  elsif what = 'clear' then
    delete from public.game_players where game_id = gid;
    update public.games set status = 'scheduled', home_score = null, away_score = null, decided = null, reported_team = null, reported_by = null,
      reported_at = null, confirmed = false, locked = false, disputed = false, dispute_note = null where id = gid;
  elsif what = 'forfeit_home' or what = 'forfeit_away' then
    update public.games set status = 'final', forfeit = true, decided = 'reg', locked = true, confirmed = true, reported_at = coalesce(reported_at, now()),
      home_score = case when what = 'forfeit_home' then 0 else 1 end, away_score = case when what = 'forfeit_home' then 1 else 0 end where id = gid;
  else raise exception 'Unknown action'; end if;
end $$;
grant execute on function public.staff_game(bigint, text) to authenticated;

-- ---------------------------------------------------------------
-- Player stats for a season (regular season or playoffs)
-- ---------------------------------------------------------------
create function public.player_stats(sid text, k text default 'regular')
returns table (user_id uuid, gamertag text, avatar_url text, team_id bigint, team_abbr text, pos text, goalie boolean,
               gp int, g int, a int, pts int, pm int, sog int, hits int, pim int, w int, l int, otl int, sa int, ga int, so int)
language sql stable security definer set search_path = ''
as $$
  with rows as (
    select gp.*, gm.home_id, gm.away_id, gm.home_score, gm.away_score, gm.decided, gm.starts_at,
           (gp.team_id = gm.home_id and gm.home_score > gm.away_score) or (gp.team_id = gm.away_id and gm.away_score > gm.home_score) as won
      from public.game_players gp join public.games gm on gm.id = gp.game_id
     where gm.season_id = sid and gm.kind = k and gm.status = 'final' and not gm.forfeit and public.schedule_visible(sid)
  )
  select r.user_id, pr.gamertag, pr.avatar_url,
         (array_agg(r.team_id order by r.starts_at desc))[1],
         (select abbr from public.teams where id = (array_agg(r.team_id order by r.starts_at desc))[1]),
         mode() within group (order by r.pos), r.pos = 'G',
         count(*)::int, sum(r.g)::int, sum(r.a)::int, sum(r.g + r.a)::int, sum(r.pm)::int, sum(r.sog)::int, sum(r.hits)::int, sum(r.pim)::int,
         count(*) filter (where r.won)::int, count(*) filter (where not r.won and r.decided = 'reg')::int, count(*) filter (where not r.won and r.decided <> 'reg')::int,
         sum(r.sa)::int, sum(r.ga)::int, count(*) filter (where r.pos = 'G' and r.ga = 0 and r.sa > 0)::int
    from rows r join public.profiles pr on pr.id = r.user_id
   group by r.user_id, pr.gamertag, pr.avatar_url, r.pos = 'G'
$$;
grant execute on function public.player_stats(text, text) to anon, authenticated;

-- Deleting a test season clears its games first
create or replace function public.delete_test_season(sid text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish') then raise exception 'Leadership only'; end if;
  if not exists (select 1 from public.seasons where id = sid and is_test) then raise exception 'That is not a test season'; end if;
  delete from public.games where season_id = sid;
  delete from public.offers where team_id in (select id from public.teams where season_id = sid);
  delete from public.team_staff where team_id in (select id from public.teams where season_id = sid);
  delete from public.roster_spots where season_id = sid;
  delete from public.teams where season_id = sid;
  delete from public.discipline where season_id = sid;
  delete from public.league_log where season_id = sid;
  delete from public.seasons where id = sid;
end $$;
