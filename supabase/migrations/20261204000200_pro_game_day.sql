-- Pro League game day, matching the NHL side:
--  * a public game center feed (preview, lineups, recap, box score) for Pro games
--  * availability and lineups: players tap positions, management sets one per position;
--    own team sees them right away, everyone else 24 hours before puck drop; locked at puck drop
--  * private match codes and server selection (away veto, home choice), sharing the NHL server list,
--    deadlines and players' saved approximate locations
-- Pro data stays in its own tables; nothing here touches NHL games.

create or replace function public.plg_is_mgmt(p_team bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.plg_rosters where team_id = p_team and user_id = (select auth.uid()) and role in ('owner', 'gm', 'agm')) $$;
create or replace function public.plg_on_team(p_team bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.plg_rosters where team_id = p_team and user_id = (select auth.uid())) $$;
grant execute on function public.plg_is_mgmt(bigint), public.plg_on_team(bigint) to authenticated;

-- a game anyone may look at: published or finished event, visible and not voided (staff see everything)
create or replace function public.plg_game_open(p_game bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.plg_games g join public.plg_events e on e.id = g.event_id where g.id = p_game
        and ((e.status in ('published', 'complete') and g.visible and not g.voided) or public.plg_staff_access() is not null)) $$;
grant execute on function public.plg_game_open(bigint) to anon, authenticated;

-- ---------- availability and lineups ----------
create table public.plg_game_availability (
  game_id    bigint not null references public.plg_games (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  team_id    bigint not null references public.plg_teams (id) on delete cascade,
  positions  text[] not null default '{}' check (positions <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[]),
  updated_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create table public.plg_game_lineups (
  game_id bigint not null references public.plg_games (id) on delete cascade,
  team_id bigint not null references public.plg_teams (id) on delete cascade,
  pos     text not null check (pos in ('C', 'LW', 'RW', 'LD', 'RD', 'G')),
  user_id uuid not null references public.profiles (id) on delete cascade,
  set_by  uuid references public.profiles (id) on delete set null,
  set_at  timestamptz not null default now(),
  primary key (game_id, team_id, pos),
  unique (game_id, user_id)
);
alter table public.plg_game_availability enable row level security;
alter table public.plg_game_lineups enable row level security;
revoke all on public.plg_game_availability, public.plg_game_lineups from public, anon, authenticated;

create or replace function public.plg_set_availability(p_game bigint, p_positions text[], p_cant boolean default false) returns void language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; tid bigint; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into g from public.plg_games where id = p_game;
  if g.id is null or not public.plg_game_open(p_game) then raise exception 'Game not found'; end if;
  if g.finalized_at is not null or g.voided then raise exception 'This game is over'; end if;
  if now() >= g.starts_at then raise exception 'This game has started. Lineups are locked.'; end if;
  select team_id into tid from public.plg_rosters where event_id = g.event_id and user_id = me and team_id in (g.home_id, g.away_id);
  if tid is null then raise exception 'You''re not on either team''s roster for this game'; end if;
  p_positions := case when p_cant then '{}' else coalesce(p_positions, '{}') end;
  if not p_cant and cardinality(p_positions) = 0 then delete from public.plg_game_availability where game_id = p_game and user_id = me; return; end if;
  if not p_positions <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[] then raise exception 'Unknown position'; end if;
  insert into public.plg_game_availability (game_id, user_id, team_id, positions, updated_at) values (p_game, me, tid, p_positions, now())
    on conflict (game_id, user_id) do update set positions = excluded.positions, team_id = excluded.team_id, updated_at = now();
  if p_cant then delete from public.plg_game_lineups where game_id = p_game and user_id = me; end if;
end $$;

create or replace function public.plg_set_lineup(p_game bigint, p_team bigint, p_slots jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; k text; uid uuid; staff boolean := public.plg_staff_access() is not null;
begin
  select * into g from public.plg_games where id = p_game;
  if g.id is null or not public.plg_game_open(p_game) then raise exception 'Game not found'; end if;
  if p_team not in (g.home_id, g.away_id) then raise exception 'That team isn''t in this game'; end if;
  if not staff and not public.plg_is_mgmt(p_team) then raise exception 'Only this team''s owner, GM or AGM can set the lineup'; end if;
  if not staff and now() >= g.starts_at then raise exception 'Lineups lock at puck drop'; end if;
  if not staff and (g.finalized_at is not null or g.voided) then raise exception 'This game is over'; end if;
  delete from public.plg_game_lineups where game_id = p_game and team_id = p_team;
  for k in select jsonb_object_keys(coalesce(p_slots, '{}'::jsonb)) loop
    continue when p_slots ->> k is null or p_slots ->> k = '';
    if k not in ('C', 'LW', 'RW', 'LD', 'RD', 'G') then raise exception 'Unknown position %', k; end if;
    uid := (p_slots ->> k)::uuid;
    if not exists (select 1 from public.plg_rosters where team_id = p_team and user_id = uid) then raise exception '% isn''t on this roster', public.player_name(uid); end if;
    if exists (select 1 from public.plg_game_lineups where game_id = p_game and user_id = uid) then raise exception '% is in the lineup twice', public.player_name(uid); end if;
    insert into public.plg_game_lineups (game_id, team_id, pos, user_id, set_by) values (p_game, p_team, k, uid, auth.uid());
  end loop;
end $$;

create or replace function public.plg_team_availability(p_game bigint, p_team bigint)
returns table (user_id uuid, gamertag text, avatar_url text, primary_pos text, secondary_pos text[], role text, answered boolean, positions text[])
language sql stable security definer set search_path = ''
as $$
  select r.user_id, public.player_name(r.user_id), p.avatar_url, coalesce(en.primary_pos, p.primary_pos), p.secondary_pos, r.role, a.user_id is not null, coalesce(a.positions, '{}')
    from public.plg_games g
    join public.plg_rosters r on r.team_id = p_team and r.event_id = g.event_id
    join public.profiles p on p.id = r.user_id
    left join public.plg_entries en on en.event_id = r.event_id and en.user_id = r.user_id
    left join public.plg_game_availability a on a.game_id = g.id and a.user_id = r.user_id
   where g.id = p_game and p_team in (g.home_id, g.away_id) and (public.plg_is_mgmt(p_team) or public.plg_staff_access() is not null)
   order by public.player_name(r.user_id)
$$;

-- Lineups for one game as the viewer may see them: own team now, everyone 24 hours before puck drop, staff always.
create or replace function public.plg_visible_lineups(p_game bigint) returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('game_id', l.game_id, 'team_id', l.team_id, 'pos', l.pos, 'user_id', l.user_id, 'set_at', l.set_at,
           'profiles', jsonb_build_object('id', p.id, 'gamertag', public.player_name(p.id), 'avatar_url', p.avatar_url, 'jersey', p.jersey, 'discord_name', p.discord_name))), '[]')
    from public.plg_game_lineups l join public.plg_games g on g.id = l.game_id join public.profiles p on p.id = l.user_id
   where l.game_id = p_game and public.plg_game_open(p_game)
     and (now() >= g.starts_at - interval '24 hours' or public.plg_staff_access() is not null or public.plg_on_team(l.team_id))
$$;

-- My upcoming Pro games (for the Pro Lineups page): availability, my team's lineup so far.
create or replace function public.plg_my_games() returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'event_id', g.event_id, 'event', e.name, 'starts_at', g.starts_at, 'home_id', g.home_id, 'away_id', g.away_id,
      'team_id', r.team_id, 'role', r.role,
      'home', jsonb_build_object('id', h.id, 'name', h.name, 'abbr', h.abbr, 'logo_path', h.logo_path),
      'away', jsonb_build_object('id', a.id, 'name', a.name, 'abbr', a.abbr, 'logo_path', a.logo_path),
      'positions', (select av.positions from public.plg_game_availability av where av.game_id = g.id and av.user_id = r.user_id),
      'lineup', public.plg_visible_lineups(g.id)) order by g.starts_at, g.id), '[]')
    from public.plg_rosters r
    join public.plg_events e on e.id = r.event_id and e.status = 'published'
    join public.plg_games g on g.event_id = r.event_id and r.team_id in (g.home_id, g.away_id) and g.visible and not g.voided and g.finalized_at is null
      and g.starts_at > now() - interval '3 hours' and g.starts_at < now() + interval '15 days'
    join public.plg_teams h on h.id = g.home_id join public.plg_teams a on a.id = g.away_id
   where r.user_id = auth.uid()
$$;

-- ---------- public game center feed ----------
create or replace function public.plg_game_center(p_game bigint) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare g public.plg_games; e public.plg_events; staff boolean := public.plg_staff_access() is not null;
begin
  select * into g from public.plg_games where id = p_game;
  if g.id is null or not public.plg_game_open(p_game) then return null; end if;
  select * into e from public.plg_events where id = g.event_id;
  return jsonb_build_object(
    'event', jsonb_build_object('id', e.id, 'name', e.name, 'status', e.status, 'competition', e.competition),
    'game', to_jsonb(g),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'abbr', t.abbr, 'logo_path', t.logo_path, 'club_name', t.club_name)), '[]') from public.plg_teams t where t.event_id = e.id),
    'games', (select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at, x.id), '[]') from public.plg_games x where x.event_id = e.id and not x.voided and (x.visible or staff)),
    'box', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('profiles', jsonb_build_object('id', p.id, 'gamertag', public.player_name(p.id), 'avatar_url', p.avatar_url, 'jersey', p.jersey, 'discord_name', p.discord_name))), '[]')
            from public.plg_game_players b join public.profiles p on p.id = b.user_id where b.game_id = g.id and g.finalized_at is not null),
    'lineups', public.plg_visible_lineups(g.id),
    'team_box', (select coalesce(jsonb_agg(jsonb_build_object('team_id', b.team_id, 'game_id', b.game_id, 'sog', b.sog, 'hits', b.hits, 'pim', b.pim, 'g', b.g)), '[]')
            from public.plg_game_players b join public.plg_games x on x.id = b.game_id
           where x.event_id = e.id and x.finalized_at is not null and not x.voided and x.visible and x.kind = 'regular' and b.team_id in (g.home_id, g.away_id)),
    'stats', public.plg_player_stats(e.id, g.kind, null),
    'prior', public.plg_player_stats(e.id, g.kind, g.starts_at),
    'mine', (select coalesce(jsonb_agg(r.team_id), '[]') from public.plg_rosters r where r.user_id = auth.uid() and r.role in ('owner', 'gm', 'agm') and r.team_id in (g.home_id, g.away_id)),
    'staff', staff);
end $$;

-- Player totals for an event in the same shape as the NHL player_stats (team_id, goalie, gp, g, a, pts ...).
-- p_before limits it to games before a time (for "entering this game" lines).
create or replace function public.plg_player_stats(p_event bigint, p_kind text, p_before timestamptz) returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(s)), '[]') from (
    select b.user_id, public.player_name(b.user_id) as gamertag, p.avatar_url, b.team_id, t.abbr as team_abbr, max(b.pos) as pos, b.pos = 'G' as goalie,
      count(*)::int as gp, sum(b.g)::int as g, sum(b.a)::int as a, sum(b.g + b.a)::int as pts, sum(b.pm)::int as pm, sum(b.sog)::int as sog, sum(b.hits)::int as hits, sum(b.pim)::int as pim,
      count(*) filter (where (b.team_id = x.home_id and x.home_score > x.away_score) or (b.team_id = x.away_id and x.away_score > x.home_score))::int as w,
      count(*) filter (where not coalesce(x.overtime, false) and ((b.team_id = x.home_id and x.home_score < x.away_score) or (b.team_id = x.away_id and x.away_score < x.home_score)))::int as l,
      count(*) filter (where coalesce(x.overtime, false) and ((b.team_id = x.home_id and x.home_score < x.away_score) or (b.team_id = x.away_id and x.away_score < x.home_score)))::int as otl,
      sum(b.sa)::int as sa, sum(b.ga)::int as ga, count(*) filter (where b.pos = 'G' and b.ga = 0)::int as so
    from public.plg_game_players b
    join public.plg_games x on x.id = b.game_id
    join public.plg_events e on e.id = x.event_id
    join public.plg_teams t on t.id = b.team_id
    join public.profiles p on p.id = b.user_id
    where x.event_id = p_event and e.status in ('published', 'complete') and x.visible and not x.voided and x.finalized_at is not null
      and x.kind = coalesce(p_kind, 'regular') and (p_before is null or x.starts_at < p_before)
    group by b.user_id, p.avatar_url, b.team_id, t.abbr, b.pos = 'G') s
$$;

-- Matchups and home: player totals plus which teams have a lineup in (not who is in it).
create or replace function public.plg_matchups(p_event bigint) returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('stats', public.plg_player_stats(p_event, 'regular', null),
    'lineups', (select coalesce(jsonb_agg(distinct jsonb_build_object('game_id', l.game_id, 'team_id', l.team_id)), '[]')
                  from public.plg_game_lineups l join public.plg_games g on g.id = l.game_id where g.event_id = p_event and public.plg_game_open(g.id)))
  where exists (select 1 from public.plg_events where id = p_event and (status in ('published', 'complete') or public.plg_staff_access() is not null))
$$;

-- ---------- private match codes and server selection ----------
create table public.plg_game_day_private (
  game_id bigint primary key references public.plg_games (id) on delete cascade,
  code text not null check (code ~ '^PRO[0-9]{4}$'),
  veto_id bigint references public.game_day_servers (id),
  chosen_id bigint references public.game_day_servers (id),
  veto_closed boolean not null default false,
  check (veto_id is null or chosen_id is null or veto_id <> chosen_id)
);
create table public.plg_game_day_audit (
  id bigint generated always as identity primary key,
  game_id bigint not null references public.plg_games (id) on delete cascade,
  actor uuid references public.profiles (id) on delete set null,
  action text not null,
  server_id bigint references public.game_day_servers (id),
  created_at timestamptz not null default now()
);
alter table public.plg_game_day_private enable row level security;
alter table public.plg_game_day_audit enable row level security;
revoke all on public.plg_game_day_private, public.plg_game_day_audit from public, anon, authenticated;

create or replace function public.plg_gd_allocate(p_game bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; c text; seed int;
begin
  select * into g from public.plg_games where id = p_game;
  if g.id is null then return; end if;
  perform pg_advisory_xact_lock(817206::bigint);
  if exists (select 1 from public.plg_game_day_private where game_id = p_game) then return; end if;
  seed := floor(random() * 10000)::int;
  for i in 0..9999 loop
    c := 'PRO' || lpad(((seed + i) % 10000)::text, 4, '0');
    if not exists (select 1 from public.plg_game_day_private p join public.plg_games x on x.id = p.game_id
       where p.code = c and x.starts_at between g.starts_at - interval '24 hours' and g.starts_at + interval '24 hours') then
      insert into public.plg_game_day_private (game_id, code) values (p_game, c); return;
    end if;
  end loop;
  raise exception 'No available game code';
end $$;
create or replace function public.plg_gd_game_trigger() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then perform public.plg_gd_allocate(new.id);
  elsif new.starts_at is distinct from old.starts_at then
    update public.plg_game_day_private set veto_id = null, chosen_id = null, veto_closed = false where game_id = new.id;
    insert into public.plg_game_day_audit (game_id, actor, action) values (new.id, auth.uid(), 'rescheduled');
  end if;
  return new;
end $$;
create trigger plg_gd_game after insert or update of starts_at on public.plg_games for each row execute function public.plg_gd_game_trigger();
do $$ declare g record; begin for g in select id from public.plg_games order by id loop perform public.plg_gd_allocate(g.id); end loop; end $$;

create or replace function public.plg_gd_rank_internal(p_game bigint) returns table(server_id bigint, name text, priority integer, away_km integer, home_km integer, overall_km integer, away_count bigint, home_count bigint, raw_overall_km double precision)
language sql stable security definer set search_path = ''
as $$
  with distances as (
    select s.id, s.name, s.priority, l.team_id,
      case when s.lat is not null and p.user_id is not null then
      6371 * acos(greatest(-1::double precision, least(1::double precision,
        sin(radians(p.lat)) * sin(radians(s.lat)) + cos(radians(p.lat)) * cos(radians(s.lat)) * cos(radians(p.lon - s.lon)))))
      end km, p.user_id located
    from public.game_day_servers s cross join public.plg_games g
    left join public.plg_game_lineups l on l.game_id = g.id and l.team_id in (g.away_id, g.home_id)
    left join public.game_day_location p on p.user_id = l.user_id and p.updated_at > now() - interval '90 days'
    where g.id = p_game and s.enabled
  ), ag as (
    select d.id, d.name, d.priority,
      avg(km) filter (where team_id = g.away_id) av, avg(km) filter (where team_id = g.home_id) hv, avg(km) ov,
      count(located) filter (where team_id = g.away_id) ac, count(located) filter (where team_id = g.home_id) hc
    from distances d cross join public.plg_games g where g.id = p_game group by d.id, d.name, d.priority
  )
  select id, name, priority, case when ac >= 3 then (round(av / 5) * 5)::int end,
   case when hc >= 3 then (round(hv / 5) * 5)::int end,
   case when ac >= 3 and hc >= 3 then (round(ov / 5) * 5)::int end, ac, hc, case when ac >= 3 and hc >= 3 then ov end from ag
$$;

create or replace function public.plg_gd_finalize(p_game bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; p public.plg_game_day_private; cfg public.game_day_settings; choice bigint;
begin
  select * into g from public.plg_games where id = p_game for update;
  if g.id is null or g.finalized_at is not null or g.voided then return; end if;
  select * into cfg from public.game_day_settings;
  select * into p from public.plg_game_day_private where game_id = p_game for update;
  if p.game_id is null or p.chosen_id is not null then return; end if;
  if not p.veto_closed and now() >= g.starts_at - make_interval(mins => cfg.veto_minutes) then
    update public.plg_game_day_private set veto_closed = true where game_id = p_game;
    insert into public.plg_game_day_audit (game_id, action) values (p_game, 'veto expired');
  end if;
  if now() >= g.starts_at - make_interval(mins => cfg.choice_minutes) then
    select r.server_id into choice from public.plg_gd_rank_internal(p_game) r where r.server_id is distinct from p.veto_id
      order by r.raw_overall_km nulls last, r.priority, r.server_id limit 1;
    if choice is not null then
      update public.plg_game_day_private set chosen_id = choice, veto_closed = true where game_id = p_game;
      insert into public.plg_game_day_audit (game_id, action, server_id) values (p_game, 'automatic selection', choice);
    end if;
  end if;
end $$;

create or replace function public.plg_gd_get(p_game bigint) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; p public.plg_game_day_private; cfg public.game_day_settings; member boolean; staff boolean; opened boolean; rows jsonb; phase text;
begin
  if auth.uid() is null then return null; end if;
  select * into g from public.plg_games where id = p_game;
  if g.id is null or not public.plg_game_open(p_game) then return null; end if;
  member := public.plg_on_team(g.home_id) or public.plg_on_team(g.away_id);
  staff := public.plg_staff_access() is not null;
  if not (member or staff) then return null; end if;
  perform public.plg_gd_allocate(p_game);
  perform public.plg_gd_finalize(p_game);
  select * into p from public.plg_game_day_private where game_id = p_game;
  select * into cfg from public.game_day_settings;
  opened := now() >= g.starts_at - make_interval(mins => cfg.open_minutes);
  phase := case when g.finalized_at is not null or g.voided then 'closed' when p.chosen_id is not null then 'finalized'
    when not opened then 'not open' when now() >= g.starts_at then 'closed'
    when p.veto_closed then 'home selection' else 'away veto' end;
  if opened then
    select coalesce(jsonb_agg(jsonb_build_object('server_id', r.server_id, 'name', r.name, 'priority', r.priority, 'away_km', r.away_km, 'home_km', r.home_km, 'overall_km', r.overall_km, 'away_count', r.away_count, 'home_count', r.home_count)
      order by r.raw_overall_km nulls last, r.priority, r.server_id), '[]'::jsonb) into rows from public.plg_gd_rank_internal(p_game) r;
  else
    select coalesce(jsonb_agg(jsonb_build_object('server_id', id, 'name', name, 'priority', priority) order by priority, id), '[]'::jsonb) into rows from public.game_day_servers where enabled;
  end if;
  return jsonb_build_object('code', case when member or staff then p.code end, 'phase', phase,
    'veto_id', p.veto_id, 'chosen_id', p.chosen_id,
    'veto_name', (select name from public.game_day_servers where id = p.veto_id),
    'chosen_name', (select name from public.game_day_servers where id = p.chosen_id),
    'servers', rows, 'can_veto', phase = 'away veto' and public.plg_is_mgmt(g.away_id),
    'can_choose', phase = 'home selection' and public.plg_is_mgmt(g.home_id) and now() < g.starts_at - make_interval(mins => cfg.choice_minutes),
    'staff', staff, 'member', member, 'has_location', exists (select 1 from public.game_day_location where user_id = auth.uid()),
    'opens_at', g.starts_at - make_interval(mins => cfg.open_minutes), 'veto_at', g.starts_at - make_interval(mins => cfg.veto_minutes),
    'choice_at', g.starts_at - make_interval(mins => cfg.choice_minutes),
    'audit', case when staff then (select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'server', s.name, 'at', a.created_at) order by a.id desc), '[]'::jsonb)
      from public.plg_game_day_audit a left join public.game_day_servers s on s.id = a.server_id where a.game_id = p_game) end);
end $$;

create or replace function public.plg_gd_action(p_game bigint, p_action text, p_server bigint default null) returns void language plpgsql security definer set search_path = ''
as $$
declare g public.plg_games; p public.plg_game_day_private; cfg public.game_day_settings;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into g from public.plg_games where id = p_game for update;
  if g.id is null or not public.plg_game_open(p_game) then raise exception 'Game unavailable'; end if;
  perform public.plg_gd_allocate(p_game);
  perform public.plg_gd_finalize(p_game);
  select * into p from public.plg_game_day_private where game_id = p_game for update;
  select * into cfg from public.game_day_settings;
  if p_action in ('override', 'reset') then
    if public.plg_staff_access() is null then raise exception 'Pro League staff only'; end if;
    if p_action = 'reset' then
      if g.finalized_at is not null or g.voided or now() >= g.starts_at - make_interval(mins => cfg.choice_minutes) then raise exception 'Selection deadline passed'; end if;
      update public.plg_game_day_private set chosen_id = null, veto_id = null, veto_closed = false where game_id = p_game;
    else
      if not exists (select 1 from public.game_day_servers where id = p_server and enabled) then raise exception 'Invalid server'; end if;
      update public.plg_game_day_private set chosen_id = p_server, veto_closed = true, veto_id = case when veto_id = p_server then null else veto_id end where game_id = p_game;
    end if;
  else
    if g.finalized_at is not null or g.voided or now() < g.starts_at - make_interval(mins => cfg.open_minutes) or p.chosen_id is not null then raise exception 'Selection unavailable'; end if;
    if not exists (select 1 from public.game_day_servers where id = p_server and enabled) then raise exception 'Invalid server'; end if;
    if p_action = 'veto' then
      if not public.plg_is_mgmt(g.away_id) or p.veto_closed or now() >= g.starts_at - make_interval(mins => cfg.veto_minutes) then raise exception 'Away veto unavailable'; end if;
      if (select count(*) from public.game_day_servers where enabled) < 2 then raise exception 'At least two servers required'; end if;
      update public.plg_game_day_private set veto_id = p_server, veto_closed = true where game_id = p_game;
    elsif p_action = 'choose' then
      if not public.plg_is_mgmt(g.home_id) or not p.veto_closed or p_server = p.veto_id or now() >= g.starts_at - make_interval(mins => cfg.choice_minutes) then raise exception 'Home selection unavailable'; end if;
      update public.plg_game_day_private set chosen_id = p_server where game_id = p_game;
    else raise exception 'Unknown action';
    end if;
  end if;
  insert into public.plg_game_day_audit (game_id, actor, action, server_id) values (p_game, auth.uid(), p_action, p_server);
end $$;

create or replace function public.plg_gd_tick() returns void language plpgsql security definer set search_path = ''
as $$
declare g record;
begin
  for g in select x.id from public.plg_games x join public.plg_game_day_private p on p.game_id = x.id cross join public.game_day_settings c
    where x.finalized_at is null and not x.voided and p.chosen_id is null and x.starts_at <= now() + make_interval(mins => c.veto_minutes)
    and x.starts_at >= now() - interval '1 day' order by x.id
  loop perform public.plg_gd_finalize(g.id); end loop;
end $$;

revoke execute on function public.plg_gd_allocate(bigint), public.plg_gd_game_trigger(), public.plg_gd_rank_internal(bigint), public.plg_gd_finalize(bigint), public.plg_gd_tick() from public, anon, authenticated;
revoke execute on function public.plg_gd_get(bigint), public.plg_gd_action(bigint, text, bigint), public.plg_set_availability(bigint, text[], boolean), public.plg_set_lineup(bigint, bigint, jsonb),
  public.plg_team_availability(bigint, bigint), public.plg_my_games() from public, anon;
grant execute on function public.plg_gd_get(bigint), public.plg_gd_action(bigint, text, bigint), public.plg_set_availability(bigint, text[], boolean), public.plg_set_lineup(bigint, bigint, jsonb),
  public.plg_team_availability(bigint, bigint), public.plg_my_games() to authenticated;
revoke execute on function public.plg_visible_lineups(bigint), public.plg_player_stats(bigint, text, timestamptz) from public;
grant execute on function public.plg_visible_lineups(bigint), public.plg_player_stats(bigint, text, timestamptz), public.plg_game_center(bigint), public.plg_matchups(bigint) to anon, authenticated;

-- Supabase Cron is optional; deadline processing also runs whenever someone opens the game day panel.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('uhl-pro-game-day-deadlines', '* * * * *', 'select public.plg_gd_tick()');
exception when others then raise notice 'Pro game day cron not configured: %', sqlerrm; end $$;
