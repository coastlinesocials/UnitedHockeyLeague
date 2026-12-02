-- Source tracking and safe manager forfeit reporting.
create table public.uhl_ea_match_links(
 platform text not null, match_id text not null check(char_length(match_id) between 1 and 120),
 game_id bigint not null references public.games(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(platform,match_id)
);
create table public.uhl_game_report_sources(
 game_id bigint not null references public.games(id) on delete cascade,
 team_id bigint not null references public.teams(id) on delete cascade,
 method text not null check(method in ('ea','screenshot','manual','forfeit')),
 segments jsonb not null default '[]', submitted_by uuid, submitted_at timestamptz not null default now(),
 primary key(game_id,team_id)
);
alter table public.uhl_ea_match_links enable row level security;
alter table public.uhl_game_report_sources enable row level security;
revoke all on public.uhl_ea_match_links,public.uhl_game_report_sources from public,anon,authenticated;
create or replace function public.report_game(gid bigint, tid bigint, hs int, aws int, how text, players jsonb default null, finalize boolean default false)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  g public.games%rowtype; staff boolean := public.is_support(); other bigint; res text; mine int; so int := 0; p jsonb;
  hn text; an text; tk bigint;
begin
  select * into g from public.games where id = gid for update;
  if g.id is null then raise exception 'Game not found'; end if;
  if g.forfeit then raise exception 'This is a forfeit; staff must clear it before entering player stats';end if;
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

create function public.uhl_submit_game_report(gid bigint,tid bigint,hs int,aws int,how text,players jsonb,method text,segments jsonb default '[]') returns text
language plpgsql security definer set search_path='' as $$
declare g public.games;seg jsonb;mid text;plat text;linked bigint;result text;coverage text[];period text;
begin
 select * into g from public.games where id=gid for update;
 if g.id is null or tid is null or tid not in(g.home_id,g.away_id) then raise exception 'Invalid game or team';end if;
 if not public.is_support() and not public.is_team_mgmt(tid) then raise exception 'Only team management or staff may report';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting is unavailable';end if;
 if method not in ('ea','manual','screenshot') or method is null then raise exception 'Invalid source';end if;
 if jsonb_typeof(players) is distinct from 'array' or jsonb_array_length(players)=0 then raise exception 'Select the players who appeared';end if;
 if method='ea' then
 if jsonb_typeof(segments) is distinct from 'array' or jsonb_array_length(segments) not between 1 and 10 then raise exception 'Select one or more EA matches';end if;
 coverage:=array[]::text[];
 for seg in select value from jsonb_array_elements(segments) loop
 mid:=seg->>'match_id';plat:=seg->>'platform';
 if mid is null or mid !~ '^[A-Za-z0-9_-]{1,120}$' or plat is distinct from 'common-gen5' or jsonb_typeof(seg->'periods') is distinct from 'array' or jsonb_array_length(seg->'periods')=0 then raise exception 'Invalid EA match or period selection';end if;
 for period in select value from jsonb_array_elements_text(seg->'periods') loop
 if period not in ('P1','P2','P3','OT1','OT2','OT3','OT4') then raise exception 'Invalid period';end if;
 coverage:=array_append(coverage,period);
 end loop;
 insert into public.uhl_ea_match_links(platform,match_id,game_id) values(plat,mid,gid) on conflict do nothing;
 select l.game_id into linked from public.uhl_ea_match_links l where l.platform=plat and l.match_id=mid;
 if linked is distinct from gid then raise exception 'EA match % already belongs to another official game',mid;end if;
 end loop;
 if not coverage @> array['P1','P2','P3'] then raise exception 'Select all three regulation periods';end if;
 if (select count(distinct x->>'match_id') from jsonb_array_elements(segments)x)<>jsonb_array_length(segments) then raise exception 'Duplicate EA records';end if;
 else segments:='[]'::jsonb;end if;
 result:=public.report_game(gid,tid,hs,aws,how,players,false);
 insert into public.uhl_game_report_sources(game_id,team_id,method,segments,submitted_by) values(gid,tid,method,segments,auth.uid())
 on conflict(game_id,team_id) do update set method=excluded.method,segments=excluded.segments,submitted_by=excluded.submitted_by,submitted_at=now();
 return result;
end $$;
create function public.uhl_report_forfeit(gid bigint,tid bigint) returns void language plpgsql security definer set search_path='' as $$
declare g public.games;other bigint;
begin
 select * into g from public.games where id=gid for update;
 if g.id is null or tid is null or tid not in(g.home_id,g.away_id) then raise exception 'Invalid game or team';end if;
 if not public.is_support() and not public.is_team_mgmt(tid) then raise exception 'Only winning management or staff may report';end if;
 if g.status<>'scheduled' or now()<g.starts_at or g.locked or exists(select 1 from public.game_players p where p.game_id=gid) then raise exception 'Only unreported started games can be recorded as forfeits; contact staff otherwise';end if;
 other:=case when tid=g.home_id then g.away_id else g.home_id end;
 update public.games set status='final',forfeit=true,home_score=case when tid=g.home_id then 1 else 0 end,away_score=case when tid=g.away_id then 1 else 0 end,decided='reg',reported_team=tid,reported_by=auth.uid(),reported_at=now(),locked=true,confirmed=false where id=gid;
 insert into public.uhl_game_report_sources(game_id,team_id,method,submitted_by) values(gid,tid,'forfeit',auth.uid()) on conflict(game_id,team_id) do update set method='forfeit',segments='[]',submitted_by=auth.uid(),submitted_at=now();
 if not public.season_is_test(g.season_id) then perform public.notify_team(other,'game','Forfeit result recorded','The other team reported a 1–0 win via forfeit. Contact staff if incorrect.','game.html?id='||gid);end if;
end $$;
revoke execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb),public.uhl_report_forfeit(bigint,bigint) from public,anon,authenticated;
grant execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb),public.uhl_report_forfeit(bigint,bigint) to authenticated;
create or replace function public.staff_game(gid bigint, what text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_support() then raise exception 'Only staff can do this'; end if;
  if what = 'lock' then update public.games set locked = true where id = gid;
  elsif what = 'unlock' then update public.games set locked = false, reported_at = case when reported_at is not null then now() end where id = gid;
  elsif what = 'resolve' then update public.games set disputed = false, locked = true, confirmed = true where id = gid;
  elsif what = 'clear' then
    delete from public.uhl_game_report_sources where game_id=gid;
    delete from public.uhl_ea_match_links where game_id=gid;
    delete from public.game_players where game_id = gid;
    update public.games set status = 'scheduled', forfeit=false, home_score = null, away_score = null, decided = null, reported_team = null, reported_by = null,
      reported_at = null, confirmed = false, locked = false, disputed = false, dispute_note = null where id = gid;
  elsif what = 'forfeit_home' or what = 'forfeit_away' then
    delete from public.game_players where game_id=gid;
    delete from public.uhl_game_report_sources where game_id=gid;
    delete from public.uhl_ea_match_links where game_id=gid;
    update public.games set status = 'final', forfeit = true, decided = 'reg', locked = true, confirmed = true, reported_at = coalesce(reported_at, now()),
      home_score = case when what = 'forfeit_home' then 0 else 1 end, away_score = case when what = 'forfeit_home' then 1 else 0 end where id = gid;
  else raise exception 'Unknown action'; end if;
end $$;
