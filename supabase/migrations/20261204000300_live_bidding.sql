-- Live free agent bidding: an open ascending auction per player, replacing sealed bids for new windows.
--  * Opening bid (default $500k), raises in fixed steps (default $250k). One season contracts.
--  * A player's clock starts at his first bid (default 12 hours) and never resets, except a bid in the last
--    X minutes (default 15) pushes the clock out to Y minutes (default 15) from that bid.
--  * The window has an overall end: no new players get a first bid after it; running clocks finish.
--  * No withdrawals. You can't bid against yourself. Committed money = active roster cap hit plus bids you lead,
--    and it can't go past the cap plus the bidding allowance ($1M). Leading bids also count against roster space.
--  * When a clock hits zero the player signs to the leader right away (cron every minute, plus on every read).
--  * Bid history is public (amounts and times, never teams). Outbid teams get a notification.
-- Old sealed windows keep working exactly as before.

alter table public.bid_windows
  add column live boolean not null default false,
  add column increment integer not null default 250000 check (increment > 0),
  add column clock_minutes integer not null default 720 check (clock_minutes between 5 and 10080),
  add column snipe_minutes integer not null default 15 check (snipe_minutes between 0 and 1440),
  add column reset_minutes integer not null default 15 check (reset_minutes between 1 and 1440);

create table public.auction_lots (
  window_id  bigint not null references public.bid_windows (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  amount     integer not null,
  leader     bigint references public.teams (id) on delete set null,
  bids       integer not null default 1,
  last_bid_at timestamptz not null default now(),
  status     text not null default 'live' check (status in ('live', 'signed', 'void')),
  signed_at  timestamptz,
  primary key (window_id, user_id)
);
create table public.auction_bids (
  id         bigint generated always as identity primary key,
  window_id  bigint not null references public.bid_windows (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  team_id    bigint not null references public.teams (id) on delete cascade,
  amount     integer not null,
  placed_by  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index auction_bids_lot on public.auction_bids (window_id, user_id, created_at);
alter table public.auction_lots enable row level security;
alter table public.auction_bids enable row level security;
revoke all on public.auction_lots, public.auction_bids from public, anon, authenticated;

create or replace function public.auction_money(n bigint) returns text language sql immutable set search_path = ''
as $$ select '$' || to_char(n, 'FM999,999,999') $$;

-- Committed money and roster spots for a team: active roster plus bids it currently leads.
create or replace function public.auction_commitment(tid bigint) returns table (roster_cap bigint, lead_total bigint, leading_count int, roster_count int)
language sql stable security definer set search_path = ''
as $$
  select public.uhl_cap(tid)::bigint,
    coalesce((select sum(l.amount) from public.auction_lots l where l.leader = tid and l.status = 'live'), 0)::bigint,
    (select count(*) from public.auction_lots l where l.leader = tid and l.status = 'live')::int,
    (select count(*) from public.roster_spots r where r.team_id = tid and r.status = 'active')::int
$$;

-- Staff open a live window. Leadership in real seasons; any league staff in a test season.
create or replace function public.open_live_bidding(sid text, wname text, opening integer, step integer, clock_mins integer, snipe_mins integer, reset_mins integer, ends timestamptz)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare wid bigint; s record; t record; nm text := coalesce(nullif(btrim(wname), ''), 'Free agent bidding');
begin
  select * into s from public.seasons where id = sid;
  if s.id is null then raise exception 'Season not found'; end if;
  if not (public.is_lead() or (s.is_test and coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff'))) then raise exception 'Leadership only'; end if;
  if exists (select 1 from public.bid_windows where season_id = sid and status in ('open', 'closed')) then raise exception 'A bidding window is already running for this season'; end if;
  if ends is null or ends <= now() + interval '10 minutes' then raise exception 'Pick an end time at least 10 minutes from now'; end if;
  if coalesce(opening, 0) < 0 or coalesce(step, 0) <= 0 then raise exception 'Check the opening bid and the bid step'; end if;
  if coalesce(reset_mins, 0) < 1 or coalesce(clock_mins, 0) < 5 or coalesce(snipe_mins, -1) < 0 then raise exception 'Check the clock settings'; end if;
  insert into public.bid_windows (season_id, name, min_bid, closes_at, live, increment, clock_minutes, snipe_minutes, reset_minutes)
    values (sid, nm, opening, ends, true, step, clock_mins, snipe_mins, reset_mins) returning id into wid;
  insert into public.league_log (season_id, kind, detail) values (sid, 'bid', nm || ' is live');
  if not s.is_test then
    for t in select id from public.teams where season_id = sid and active loop
      perform public.notify_team(t.id, 'bid', nm || ' is live', 'Opening bid ' || public.auction_money(opening) || '. First bids close ' || to_char(ends at time zone 'America/New_York', 'Dy Mon DD, HH12:MI AM') || ' ET.', 'manager.html#bids');
    end loop;
  end if;
  return wid;
end $$;

-- Sign every player whose clock has run out; finish the window once its end has passed and nothing is live.
create or replace function public.auction_settle(wid bigint) returns int language plpgsql security definer set search_path = ''
as $$
declare w record; l record; tn text; n int := 0; s record;
begin
  select * into w from public.bid_windows where id = wid and live for update;
  if w.id is null or w.status = 'processed' then return 0; end if;
  select * into s from public.seasons where id = w.season_id;
  for l in select * from public.auction_lots where window_id = wid and status = 'live' and ends_at <= now() order by ends_at for update loop
    if l.leader is null or exists (select 1 from public.roster_spots where season_id = w.season_id and user_id = l.user_id) then
      update public.auction_lots set status = 'void' where window_id = wid and user_id = l.user_id;
      continue;
    end if;
    perform set_config('uhl.compliance_override', '1', true);
    insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons)
      values (w.season_id, l.leader, l.user_id, 'active', 'bid', l.amount, 1);
    perform set_config('uhl.compliance_override', '', true);
    update public.signups set status = 'signed' where season_id = w.season_id and user_id = l.user_id and status in ('pending', 'draft_eligible', 'bidding_eligible');
    update public.auction_lots set status = 'signed', signed_at = now() where window_id = wid and user_id = l.user_id;
    select name into tn from public.teams where id = l.leader;
    insert into public.league_log (season_id, subject, kind, detail) values (w.season_id, l.user_id, 'bid',
      public.player_name(l.user_id) || ' signed by ' || tn || ' in live bidding: ' || public.auction_money(l.amount) || ' for 1 season');
    if not s.is_test then
      perform public.notify_team(l.leader, 'bid', 'Signed: ' || public.player_name(l.user_id), public.auction_money(l.amount) || ' for 1 season. The clock ran out with you on top.', 'manager.html#bids');
      perform public.notify_team(b.team_id, 'bid', 'Bidding over: ' || public.player_name(l.user_id), 'He signed elsewhere for ' || public.auction_money(l.amount) || '.', 'manager.html#bids')
        from (select distinct team_id from public.auction_bids where window_id = wid and user_id = l.user_id and team_id <> l.leader) b;
    end if;
    n := n + 1;
  end loop;
  if now() >= w.closes_at and not exists (select 1 from public.auction_lots where window_id = wid and status = 'live') then
    update public.bid_windows set status = 'processed', processed_at = now() where id = wid;
    insert into public.league_log (season_id, kind, detail) values (w.season_id, 'bid', w.name || ' is over. Players without a bid stay free agents.');
  end if;
  return n;
end $$;

create or replace function public.auction_tick() returns void language plpgsql security definer set search_path = ''
as $$ declare w record; begin for w in select id from public.bid_windows where live and status in ('open', 'closed') order by id loop perform public.auction_settle(w.id); end loop; end $$;

-- Place a bid. amt must be the opening bid (first bid) or the current bid plus one or more steps.
create or replace function public.auction_bid(wid bigint, tid bigint, uid uuid, amt integer) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare w record; s record; l record; c record; base int; prev bigint; buffer bigint; new_end timestamptz; first boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform public.auction_settle(wid);
  select * into w from public.bid_windows where id = wid and live for update;
  if w.id is null or w.status = 'processed' then raise exception 'This bidding window is over'; end if;
  if not public.is_team_mgmt(tid) then raise exception 'Only that team''s owner, GM or AGM can bid for it'; end if;
  if not exists (select 1 from public.teams where id = tid and season_id = w.season_id and active) then raise exception 'That team isn''t in this season'; end if;
  select * into s from public.seasons where id = w.season_id;
  if public.uhl_main(w.season_id) then perform public.uhl_lock_season(w.season_id); perform public.uhl_assert_unlocked(w.season_id); end if;
  select * into l from public.auction_lots where window_id = wid and user_id = uid for update;
  first := l.window_id is null;
  if first then
    if now() >= w.closes_at or w.status <> 'open' then raise exception 'First bids closed at the end of the window'; end if;
    if not public.player_available(w.season_id, uid, 'bidding_eligible')
       or exists (select 1 from public.test_players tp where tp.user_id = uid and tp.season_id <> w.season_id) then raise exception 'That player isn''t available in bidding'; end if;
    base := w.min_bid;
    if amt < base or (amt - base) % w.increment <> 0 then raise exception 'Opening bids start at % and go up in steps of %', public.auction_money(base), public.auction_money(w.increment); end if;
  else
    if l.status <> 'live' or l.ends_at <= now() then raise exception 'Bidding on this player is over'; end if;
    if l.leader = tid then raise exception 'You''re already leading on this player'; end if;
    base := l.amount + w.increment;
    if amt < base or (amt - l.amount) % w.increment <> 0 then raise exception 'The next bid is % (steps of %)', public.auction_money(base), public.auction_money(w.increment); end if;
  end if;
  -- cap plus allowance, and roster room, counting bids this team already leads
  select * into c from public.auction_commitment(tid);
  prev := coalesce((select sum(b.amount) from public.bids b join public.bid_windows bw on bw.id = b.window_id where b.team_id = tid and b.status = 'active' and bw.status in ('open', 'closed') and not bw.live), 0);
  if s.salary_cap is not null then
    buffer := coalesce((public.uhl_compliance_config(w.season_id) ->> 'bid_buffer')::bigint, 1000000);
    if c.roster_cap + c.lead_total + prev + amt > s.salary_cap + buffer then
      raise exception 'That would put you past the cap plus the bidding allowance (% committed of % + %)', public.auction_money(c.roster_cap + c.lead_total + prev), public.auction_money(s.salary_cap), public.auction_money(buffer);
    end if;
  end if;
  if s.roster_max is not null and c.roster_count + c.leading_count + 1 > s.roster_max then raise exception 'No roster room: % on the roster plus % bids you lead (max %)', c.roster_count, c.leading_count, s.roster_max; end if;
  insert into public.auction_bids (window_id, user_id, team_id, amount, placed_by) values (wid, uid, tid, amt, auth.uid());
  if first then
    insert into public.auction_lots (window_id, user_id, ends_at, amount, leader) values (wid, uid, now() + make_interval(mins => w.clock_minutes), amt, tid);
  else
    new_end := l.ends_at;
    if now() >= l.ends_at - make_interval(mins => w.snipe_minutes) then new_end := greatest(l.ends_at, now() + make_interval(mins => w.reset_minutes)); end if;
    update public.auction_lots set amount = amt, leader = tid, bids = bids + 1, last_bid_at = now(), ends_at = new_end where window_id = wid and user_id = uid;
    if not s.is_test and l.leader is not null then
      perform public.notify_team(l.leader, 'bid', 'Outbid: ' || public.player_name(uid), 'New high bid ' || public.auction_money(amt) || '. Clock ends ' || to_char(new_end at time zone 'America/New_York', 'Dy HH12:MI AM') || ' ET.', 'manager.html#bids');
    end if;
  end if;
  if not s.is_test then
    perform public.discord_enqueue_player_dm(w.season_id, uid, 'bid_interest', 'Bidding interest received', 'A team has bid on you in live bidding. This is not a confirmed signing. Follow it on the Bidding page.', '[]'::jsonb, 'bidding.html', 'live-bid-' || wid || '-' || uid || '-' || tid);
  end if;
  return (select to_jsonb(x) from public.auction_lots x where window_id = wid and user_id = uid);
end $$;

-- The public board: every player in the pool and every player with bids. Teams are never shown for live bids;
-- p_team (optional, a team the viewer manages) adds "leading" / "outbid" for that team.
create or replace function public.auction_board(wid bigint, p_team bigint default null) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare w record; mine bigint;
begin
  select * into w from public.bid_windows where id = wid and live;
  if w.id is null or not public.season_visible(w.season_id) then return null; end if;
  perform public.auction_settle(wid);
  select * into w from public.bid_windows where id = wid;
  if p_team is not null and public.is_team_mgmt(p_team) then mine := p_team; end if;
  return jsonb_build_object('window', to_jsonb(w), 'now', now(), 'team', mine,
    'lots', (select coalesce(jsonb_agg(jsonb_build_object('user_id', l.user_id, 'name', public.player_name(l.user_id), 'avatar_url', p.avatar_url, 'pos', p.primary_pos, 'secondary', p.secondary_pos, 'platform', p.platform,
        'amount', l.amount, 'bids', l.bids, 'last_bid_at', l.last_bid_at, 'started_at', l.started_at, 'ends_at', l.ends_at, 'status', l.status,
        'signed_team', case when l.status = 'signed' then (select jsonb_build_object('id', t.id, 'name', t.name, 'abbr', t.abbr) from public.teams t where t.id = l.leader) end,
        'mine', case when mine is null then null when l.leader = mine then 'leading' when exists (select 1 from public.auction_bids b where b.window_id = wid and b.user_id = l.user_id and b.team_id = mine) then 'outbid' end)), '[]')
      from public.auction_lots l join public.profiles p on p.id = l.user_id where l.window_id = wid),
    'pool', case when w.status = 'open' and now() < w.closes_at then (select coalesce(jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.gamertag, 'avatar_url', b.avatar_url, 'pos', b.primary_pos, 'secondary', b.secondary_pos, 'platform', b.platform)), '[]')
      from public.bid_pool(wid) b where not exists (select 1 from public.auction_lots l where l.window_id = wid and l.user_id = b.user_id)) else '[]'::jsonb end);
end $$;

-- One player: bid history (amounts and times only) and his live UHL seasons for the career snapshot.
create or replace function public.auction_player(wid bigint, uid uuid) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  select * into w from public.bid_windows where id = wid and live;
  if w.id is null or not public.season_visible(w.season_id) then return null; end if;
  return jsonb_build_object(
    'history', (select coalesce(jsonb_agg(jsonb_build_object('amount', b.amount, 'at', b.created_at) order by b.created_at desc), '[]') from public.auction_bids b where b.window_id = wid and b.user_id = uid),
    'legacy', (select id from public.legacy_players where claimed_by = uid limit 1),
    'seasons', (select coalesce(jsonb_agg(x order by x.created_at), '[]') from (
        select se.id, se.name, se.created_at, t.name as team, gp.pos = 'G' as goalie, count(*) as gp, sum(gp.g) as g, sum(gp.a) as a, sum(gp.sa) as sa, sum(gp.ga) as ga,
          count(*) filter (where (gp.team_id = g.home_id and g.home_score > g.away_score) or (gp.team_id = g.away_id and g.away_score > g.home_score)) as w,
          count(*) filter (where coalesce(g.decided, 'reg') = 'reg' and ((gp.team_id = g.home_id and g.home_score < g.away_score) or (gp.team_id = g.away_id and g.away_score < g.home_score))) as l,
          count(*) filter (where coalesce(g.decided, 'reg') <> 'reg' and ((gp.team_id = g.home_id and g.home_score < g.away_score) or (gp.team_id = g.away_id and g.away_score < g.home_score))) as otl
        from public.game_players gp join public.games g on g.id = gp.game_id join public.seasons se on se.id = g.season_id join public.teams t on t.id = gp.team_id
        where gp.user_id = uid and g.status = 'final' and g.kind = 'regular' and not coalesce(g.forfeit, false) and not se.is_test
        group by se.id, se.name, se.created_at, t.name, gp.pos = 'G') x));
end $$;

-- A team's bidding picture for the Manager hub.
create or replace function public.auction_team(wid bigint, tid bigint) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare w record; s record; c record; buffer bigint;
begin
  if not public.is_team_mgmt(tid) then raise exception 'Only that team''s management can see this'; end if;
  select * into w from public.bid_windows where id = wid and live;
  if w.id is null then return null; end if;
  perform public.auction_settle(wid);
  select * into s from public.seasons where id = w.season_id;
  select * into c from public.auction_commitment(tid);
  buffer := coalesce((public.uhl_compliance_config(w.season_id) ->> 'bid_buffer')::bigint, 1000000);
  return jsonb_build_object('cap', s.salary_cap, 'buffer', buffer, 'roster_cap', c.roster_cap, 'leading', c.lead_total, 'leading_count', c.leading_count,
    'roster_count', c.roster_count, 'roster_max', s.roster_max,
    'room', case when s.salary_cap is null then null else s.salary_cap + buffer - c.roster_cap - c.lead_total end,
    'roster', (select coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'name', public.player_name(r.user_id), 'pos', p.primary_pos, 'amount', r.contract_amount, 'acquired', r.acquired) order by r.contract_amount desc nulls last), '[]')
      from public.roster_spots r join public.profiles p on p.id = r.user_id where r.team_id = tid and r.status = 'active'));
end $$;

-- Staff: stop first bids now (running clocks still finish).
create or replace function public.auction_end_now(wid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  select * into w from public.bid_windows where id = wid and live for update;
  if w.id is null then raise exception 'Window not found'; end if;
  if not (public.is_lead() or (public.season_is_test(w.season_id) and coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff'))) then raise exception 'Leadership only'; end if;
  update public.bid_windows set closes_at = least(closes_at, now()) where id = wid;
  perform public.auction_settle(wid);
end $$;

-- Staff, test seasons only: run every clock out now, to see signings happen.
create or replace function public.auction_finish_test(wid bigint) returns int language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  select * into w from public.bid_windows where id = wid and live for update;
  if w.id is null or not public.season_is_test(w.season_id) then raise exception 'Test seasons only'; end if;
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  update public.auction_lots set ends_at = now() - interval '1 second' where window_id = wid and status = 'live';
  update public.bid_windows set closes_at = least(closes_at, now()) where id = wid;
  return public.auction_settle(wid);
end $$;

-- Staff see the full picture (with teams) for a live window.
create or replace function public.auction_staff(wid bigint) returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  perform public.auction_settle(wid);
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id', l.user_id, 'name', public.player_name(l.user_id), 'amount', l.amount, 'status', l.status, 'ends_at', l.ends_at, 'bids', l.bids,
      'leader', (select jsonb_build_object('id', t.id, 'name', t.name, 'abbr', t.abbr) from public.teams t where t.id = l.leader),
      'history', (select jsonb_agg(jsonb_build_object('amount', b.amount, 'at', b.created_at, 'team', t.abbr) order by b.created_at desc) from public.auction_bids b join public.teams t on t.id = b.team_id where b.window_id = wid and b.user_id = l.user_id))
    order by l.status = 'live' desc, l.ends_at), '[]') from public.auction_lots l where l.window_id = wid);
end $$;

-- Committed money in the compliance view counts leading live bids too.
create or replace function public.auction_leading(tid bigint) returns bigint language sql stable security definer set search_path = ''
as $$ select coalesce(sum(amount), 0)::bigint from public.auction_lots where leader = tid and status = 'live' $$;

revoke execute on function public.auction_settle(bigint), public.auction_tick(), public.auction_commitment(bigint) from public, anon, authenticated;
revoke execute on function public.open_live_bidding(text, text, integer, integer, integer, integer, integer, timestamptz), public.auction_bid(bigint, bigint, uuid, integer), public.auction_team(bigint, bigint),
  public.auction_end_now(bigint), public.auction_finish_test(bigint), public.auction_staff(bigint) from public, anon;
grant execute on function public.open_live_bidding(text, text, integer, integer, integer, integer, integer, timestamptz), public.auction_bid(bigint, bigint, uuid, integer), public.auction_team(bigint, bigint),
  public.auction_end_now(bigint), public.auction_finish_test(bigint), public.auction_staff(bigint) to authenticated;
grant execute on function public.auction_board(bigint, bigint), public.auction_player(bigint, uuid), public.auction_money(bigint), public.auction_leading(bigint) to anon, authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('uhl-live-bidding', '* * * * *', 'select public.auction_tick()');
exception when others then raise notice 'Live bidding cron not configured: %', sqlerrm; end $$;

-- Roster compliance: bid commitments include leading live bids.
CREATE OR REPLACE FUNCTION public.uhl_compliance_view(sid text, tid bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare staff boolean:=public.is_support();s public.seasons;c jsonb;rows jsonb;irs jsonb;snaps jsonb;weeks jsonb;
begin
 if not staff and (tid is null or not public.is_team_mgmt(tid)) then raise exception 'Management or staff only';end if;
 select * into s from public.seasons where id=sid;
 if s.id is null or not public.uhl_main(sid) then return jsonb_build_object('enabled',false);end if;
 c:=public.uhl_compliance_config(sid);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.name),'[]'::jsonb) into rows from (
 select t.id,t.name,count(r.id) filter(where r.status='active') active,count(r.id) filter(where r.status='ir') ir,count(r.id) filter(where r.status='camp') camp,count(r.id) filter(where r.status='waivers') waived,public.uhl_cap(t.id) cap,
 coalesce((select sum(b.amount) from public.bids b join public.bid_windows bw on bw.id=b.window_id where b.team_id=t.id and b.status='active' and bw.status in ('open','closed') and not bw.live),0)+public.auction_leading(t.id) commitments,
 public.uhl_waiver_mode(t.id) waiver_mode
 from public.teams t left join public.roster_spots r on r.team_id=t.id where t.season_id=sid and t.active and (tid is null or t.id=tid) group by t.id
 ) x;
 select coalesce(jsonb_agg((case when staff or q.requested_by=auth.uid() then to_jsonb(q) else to_jsonb(q)-'evidence'-'reason' end)||jsonb_build_object('player_name',public.player_name(q.user_id),'replacement_name',case when q.replacement_id is null then null else public.player_name(q.replacement_id) end) order by q.created_at desc),'[]'::jsonb) into irs from public.uhl_ir_requests q where q.season_id=sid and (tid is null or q.team_id=tid);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.as_of desc),'[]'::jsonb) into snaps from (select sc.*,t.name from public.uhl_game_compliance sc join public.games g on g.id=sc.game_id join public.teams t on t.id=sc.team_id where g.season_id=sid and (tid is null or sc.team_id=tid) order by sc.as_of desc limit 300) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.week),'[]'::jsonb) into weeks from (select g.week,min(g.starts_at) starts_at,max(g.starts_at) ends_at from public.games g where g.season_id=sid and g.kind='regular' and g.week is not null and g.status<>'cancelled' group by g.week)x;
 return jsonb_build_object('enabled',true,'config',c,'roster_max',s.roster_max,'salary_cap',s.salary_cap,'phase',s.phase,'playoff_weeks',coalesce((select jsonb_agg(to_jsonb(y) order by y.starts_at) from (select extract(week from g.starts_at at time zone 'America/New_York')::int week,min(g.starts_at) starts_at from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' group by date_trunc('week',g.starts_at at time zone 'America/New_York'),extract(week from g.starts_at at time zone 'America/New_York')::int)y),'[]'::jsonb),'deadlines',public.uhl_deadlines(sid),'teams',rows,'ir',irs,'snapshots',snaps,'weeks',weeks,'audit',case when staff then coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (select * from public.uhl_compliance_audit where season_id=sid order by created_at desc limit 100)a),'[]') else '[]'::jsonb end);
end $function$;
