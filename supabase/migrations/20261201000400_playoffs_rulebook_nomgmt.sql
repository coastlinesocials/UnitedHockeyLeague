-- UHL: playoffs and bracket, the rulebook, and the No Management List screen's helpers.

-- ---------------------------------------------------------------
-- No Management List: adding someone withdraws their pending offers and is logged
-- ---------------------------------------------------------------
create function public.on_no_management() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.offers set status = 'withdrawn', responded_at = now() where user_id = new.user_id and status = 'pending';
    insert into public.league_log (kind, detail) values ('management', public.player_name(new.user_id) || ' added to the No Management List');
  else
    insert into public.league_log (kind, detail) values ('management', public.player_name(old.user_id) || ' taken off the No Management List');
  end if;
  return coalesce(new, old);
end $$;
create trigger no_management_log after insert or delete on public.no_management for each row execute function public.on_no_management();

-- ---------------------------------------------------------------
-- Playoffs: series between two teams, games tied to a series, winners move on automatically
-- ---------------------------------------------------------------
create table public.playoff_series (
  id          bigint generated always as identity primary key,
  season_id   text not null references public.seasons (id) on delete cascade,
  round       smallint not null check (round between 1 and 6),
  slot        smallint not null check (slot >= 0),
  high_id     bigint references public.teams (id),
  low_id      bigint references public.teams (id),
  high_seed   smallint,
  low_seed    smallint,
  wins_needed smallint not null default 2 check (wins_needed between 1 and 4),
  high_wins   smallint not null default 0,
  low_wins    smallint not null default 0,
  winner_id   bigint references public.teams (id),
  created_at  timestamptz not null default now(),
  unique (season_id, round, slot)
);
alter table public.games add column series_id bigint references public.playoff_series (id) on delete set null;
alter table public.seasons add column if not exists playoffs_published boolean not null default false;

alter table public.playoff_series enable row level security;
grant select on public.playoff_series to anon, authenticated;
create policy "Bracket follows the season and its publish switch" on public.playoff_series for select to anon, authenticated
  using (public.season_visible(season_id) and (public.my_staff_role() is not null
         or coalesce((select playoffs_published from public.seasons where id = season_id), false)));

-- Playoff games show once the bracket is published (regular season games follow the schedule switch)
create or replace function public.schedule_visible(sid text) returns boolean language sql stable security definer set search_path = ''
as $$ select public.season_visible(sid) and (public.my_staff_role() is not null
          or coalesce((select schedule_published or playoffs_published from public.seasons where id = sid), false)
          or exists (select 1 from public.team_staff s join public.teams t on t.id = s.team_id where t.season_id = sid and s.user_id = (select auth.uid()))) $$;

-- Recount a series after a playoff result; settle it and fill the next round when someone wins
create function public.update_series(sid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare s record; hw int; lw int; win bigint; sib record; nxt record; aseed int; ateam bigint; bseed int; bteam bigint; nh bigint; nl bigint;
begin
  select * into s from public.playoff_series where id = sid;
  if s.id is null then return; end if;
  select count(*) filter (where (home_id = s.high_id and home_score > away_score) or (away_id = s.high_id and away_score > home_score)),
         count(*) filter (where (home_id = s.low_id and home_score > away_score) or (away_id = s.low_id and away_score > home_score))
    into hw, lw from public.games where series_id = sid and status = 'final';
  win := case when hw >= s.wins_needed then s.high_id when lw >= s.wins_needed then s.low_id end;
  update public.playoff_series set high_wins = hw, low_wins = lw, winner_id = win where id = sid;
  if win is null then
    -- a result was corrected: bring back games that were cancelled because the series looked over
    update public.games set status = 'scheduled', note = null where series_id = sid and status = 'cancelled' and note = 'Not needed';
    return;
  end if;
  update public.games set status = 'cancelled', note = 'Not needed' where series_id = sid and status in ('scheduled', 'postponed') and reported_at is null;
  if s.winner_id is distinct from win and not public.season_is_test(s.season_id) then
    perform public.notify_team(win, 'playoffs', 'Series won!', 'You''re through to the next round.', 'standings.html#playoffs');
  end if;
  -- next round: pair with the sibling series once both are decided (the final has no sibling)
  select * into sib from public.playoff_series where season_id = s.season_id and round = s.round and slot = (s.slot # 1);
  if sib.id is null or sib.winner_id is null then return; end if;
  aseed := coalesce(case when win = s.high_id then s.high_seed else s.low_seed end, 99); ateam := win;
  bseed := coalesce(case when sib.winner_id = sib.high_id then sib.high_seed else sib.low_seed end, 99); bteam := sib.winner_id;
  nh := case when aseed <= bseed then ateam else bteam end; nl := case when aseed <= bseed then bteam else ateam end;
  select * into nxt from public.playoff_series where season_id = s.season_id and round = s.round + 1 and slot = s.slot / 2;
  if nxt.id is null then
    insert into public.playoff_series (season_id, round, slot, high_id, low_id, high_seed, low_seed, wins_needed)
      values (s.season_id, s.round + 1, s.slot / 2, nh, nl, least(aseed, bseed), greatest(aseed, bseed), s.wins_needed);
  elsif (nxt.high_id is distinct from nh or nxt.low_id is distinct from nl)
        and not exists (select 1 from public.games where series_id = nxt.id and (status = 'final' or reported_at is not null)) then
    update public.games set home_id = case when home_id = nxt.high_id then nh else nl end, away_id = case when away_id = nxt.high_id then nh else nl end where series_id = nxt.id;
    update public.playoff_series set high_id = nh, low_id = nl, high_seed = least(aseed, bseed), low_seed = greatest(aseed, bseed) where id = nxt.id;
  end if;
end $$;

create function public.games_series_sync() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(new.series_id, old.series_id) is not null and pg_trigger_depth() < 3 then
    perform public.update_series(coalesce(new.series_id, old.series_id));
  end if;
  return null;
end $$;
create trigger games_series_sync after update of status, home_score, away_score on public.games
  for each row when (new.kind = 'playoff') execute function public.games_series_sync();

-- Build round one from the regular season standings. Ties: points, regulation wins, goal difference, goals for.
create function public.build_bracket(sid text, nteams int default null, wins int default null) returns int language plpgsql security definer set search_path = ''
as $$
declare s record; seeds bigint[]; n int := 0; order_ int[]; i int; hi int; lo int; made int := 0;
begin
  if not public.is_lead() then raise exception 'Only league leadership can build the bracket'; end if;
  select * into s from public.seasons where id = sid;
  if exists (select 1 from public.games where season_id = sid and kind = 'playoff' and (status = 'final' or reported_at is not null)) then
    raise exception 'Playoff games have been played. Edit series one at a time instead.';
  end if;
  nteams := coalesce(nteams, s.playoff_teams, 8);
  if nteams not in (2, 4, 8, 16) then raise exception 'Pick 2, 4, 8 or 16 playoff teams'; end if;
  wins := coalesce(wins, (s.series_length + 1) / 2, 2);
  with t as (
    select tm.id,
      sum(case when (g.home_id = tm.id and g.home_score > g.away_score) or (g.away_id = tm.id and g.away_score > g.home_score) then 2
               when g.decided <> 'reg' then 1 else 0 end) as pts,
      sum(case when g.decided = 'reg' and ((g.home_id = tm.id and g.home_score > g.away_score) or (g.away_id = tm.id and g.away_score > g.home_score)) then 1 else 0 end) as rw,
      sum(case when g.home_id = tm.id then g.home_score - g.away_score else g.away_score - g.home_score end) as diff,
      sum(case when g.home_id = tm.id then g.home_score else g.away_score end) as gf
    from public.teams tm left join public.games g on g.season_id = sid and g.kind = 'regular' and g.status = 'final' and tm.id in (g.home_id, g.away_id)
    where tm.season_id = sid and tm.active
    group by tm.id
  )
  select array_agg(id order by coalesce(pts, 0) desc, coalesce(rw, 0) desc, coalesce(diff, 0) desc, coalesce(gf, 0) desc, id) into seeds from t;
  n := coalesce(array_length(seeds, 1), 0);
  if n < nteams then raise exception 'Only % active teams; pick a smaller bracket', n; end if;
  delete from public.games where season_id = sid and kind = 'playoff';
  delete from public.playoff_series where season_id = sid;
  -- standard bracket order so 1 and 2 can only meet in the final
  order_ := case nteams when 2 then array[1] when 4 then array[1, 2] when 8 then array[1, 4, 3, 2] else array[1, 8, 5, 4, 3, 6, 7, 2] end;
  for i in 1 .. array_length(order_, 1) loop
    hi := order_[i]; lo := nteams + 1 - hi;
    insert into public.playoff_series (season_id, round, slot, high_id, low_id, high_seed, low_seed, wins_needed)
      values (sid, 1, i - 1, seeds[hi], seeds[lo], hi, lo, wins);
    made := made + 1;
  end loop;
  update public.seasons set playoff_teams = nteams, series_length = wins * 2 - 1 where id = sid;
  insert into public.league_log (season_id, kind, detail) values (sid, 'playoffs', 'Playoff bracket built: ' || nteams || ' teams, best of ' || (wins * 2 - 1));
  return made;
end $$;
grant execute on function public.build_bracket(text, int, int) to authenticated;

-- Staff can swap the teams in a series that hasn't started
create function public.edit_series(srid bigint, high bigint, low bigint, hseed int, lseed int) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_lead() then raise exception 'Only league leadership can edit the bracket'; end if;
  if exists (select 1 from public.games where series_id = srid and (status = 'final' or reported_at is not null)) then raise exception 'This series has started'; end if;
  if high = low then raise exception 'Pick two different teams'; end if;
  update public.playoff_series set high_id = high, low_id = low, high_seed = hseed, low_seed = lseed where id = srid;
  delete from public.games where series_id = srid; -- schedule the series again once the teams are right
end $$;
grant execute on function public.edit_series(bigint, bigint, bigint, int, int) to authenticated;

-- Schedule every possible game of a series in back to back slots on game nights, starting from a date (Eastern).
-- Home ice: the higher seed hosts games 1, 2, 5 and 7 (best of 3: games 1 and 3).
create function public.schedule_series(srid bigint, first_day date) returns int language plpgsql security definer set search_path = ''
as $$
declare s record; se record; total int; k int := 0; d date := first_day; t text; at timestamptz; high_home boolean; made int := 0;
  dn text[] := array['sun','mon','tue','wed','thu','fri','sat'];
begin
  if not public.is_support() then raise exception 'Only staff can schedule playoff games'; end if;
  select * into s from public.playoff_series where id = srid;
  if s.high_id is null or s.low_id is null then raise exception 'Both teams have to be set first'; end if;
  select * into se from public.seasons where id = s.season_id;
  if exists (select 1 from public.games where series_id = srid and (status = 'final' or reported_at is not null)) then raise exception 'This series has started'; end if;
  delete from public.games where series_id = srid;
  total := s.wins_needed * 2 - 1;
  while k < total and d < first_day + 60 loop
    if dn[extract(dow from d)::int + 1] = any (se.game_nights) then
      for t in select x from unnest(se.game_times) x order by x loop
        exit when k >= total;
        k := k + 1;
        high_home := case when total = 3 then k in (1, 3) else k in (1, 2, 5, 7) end;
        at := (d + t::time) at time zone public.season_tz(s.season_id);
        insert into public.games (season_id, kind, week, starts_at, home_id, away_id, series_id, note)
          values (s.season_id, 'playoff', s.round, at, case when high_home then s.high_id else s.low_id end, case when high_home then s.low_id else s.high_id end, srid,
                  'Round ' || s.round || ', game ' || k);
        made := made + 1;
      end loop;
    end if;
    d := d + 1;
  end loop;
  return made;
end $$;
grant execute on function public.schedule_series(bigint, date) to authenticated;

create function public.clear_bracket(sid text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_lead() then raise exception 'Only league leadership can clear the bracket'; end if;
  if exists (select 1 from public.games where season_id = sid and kind = 'playoff' and (status = 'final' or reported_at is not null)) then raise exception 'Playoff games have been played'; end if;
  delete from public.games where season_id = sid and kind = 'playoff';
  delete from public.playoff_series where season_id = sid;
end $$;
grant execute on function public.clear_bracket(text) to authenticated;

-- ---------------------------------------------------------------
-- Rulebook: sections staff edit; the public page shows the published ones
-- ---------------------------------------------------------------
create table public.rule_sections (
  id          bigint generated always as identity primary key,
  ord         integer not null default 0,
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null default '' check (char_length(body) <= 30000),
  published   boolean not null default false,
  updated_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.rule_sections enable row level security;
grant select on public.rule_sections to anon, authenticated;
grant insert, update, delete on public.rule_sections to authenticated;
create policy "Published rules are public; staff see drafts" on public.rule_sections for select to anon, authenticated using (published or public.is_support());
create policy "Leadership edits the rulebook" on public.rule_sections for insert to authenticated with check (public.is_lead());
create policy "Leadership updates the rulebook" on public.rule_sections for update to authenticated using (public.is_lead()) with check (public.is_lead());
create policy "Leadership removes rule sections" on public.rule_sections for delete to authenticated using (public.is_lead());
create function public.touch_rule() returns trigger language plpgsql security definer set search_path = ''
as $$ begin new.updated_at := now(); new.updated_by := coalesce((select auth.uid()), new.updated_by); return new; end $$;
create trigger rule_sections_touch before update on public.rule_sections for each row execute function public.touch_rule();
