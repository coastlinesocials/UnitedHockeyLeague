-- Main NHL league compliance only. No changes to plg_*.
alter table public.seasons alter column roster_max set default 15;
update public.seasons set roster_max=15 where id='s9' and league='nhl';
create function public.uhl_compliance_config(sid text) returns jsonb language sql stable security definer set search_path='' as $$
 select '{"roster_min":12,"ir_max":3,"ir_weeks":2,"weekly_min":3,"weekly_max":6,"ecu_max":3,"bid_buffer":1000000,"owner_salary":0,"gm_salary":0,"agm_salary":5000000,"trade_weeks_remaining":2,"waiver_weeks_remaining":1,"trade_cutoff":"12:00","conditional_submit":"00:00"}'::jsonb || coalesce(s.settings->'compliance','{}'::jsonb)
 from public.seasons s where s.id=sid
$$;
create function public.uhl_main(sid text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select league='nhl' from public.seasons where id=sid),false)
$$;
create function public.uhl_week_start(sid text,wk int) returns timestamptz language sql stable security definer set search_path='' as $$
 select min(g.starts_at) from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk and g.status<>'cancelled'
$$;
create function public.uhl_deadlines(sid text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.seasons;c jsonb;tr timestamptz;lk timestamptz;d date;w int;cut time;first_game timestamptz;prior int;opened boolean:=false;
begin
 select * into s from public.seasons where id=sid;
 if s.id is null then raise exception 'Season not found';end if;
 c:=public.uhl_compliance_config(sid);cut:=(c->>'trade_cutoff')::time;
 tr:=public.uhl_week_start(sid,greatest(1,s.weeks-(c->>'trade_weeks_remaining')::int+1));
 lk:=public.uhl_week_start(sid,greatest(1,s.weeks-(c->>'waiver_weeks_remaining')::int+1));
 if tr is not null then tr:=(((tr at time zone 'America/New_York')::date+cut) at time zone 'America/New_York');end if;
 if lk is not null then lk:=(((lk at time zone 'America/New_York')::date+cut) at time zone 'America/New_York');end if;
 select min(g.week) into w from public.games g where g.season_id=sid and g.kind='regular' and g.status not in ('cancelled','final') and g.week is not null;
 if w is not null then
 first_game:=public.uhl_week_start(sid,w);
 if first_game is not null then
 d:=(first_game at time zone 'America/New_York')::date;
 opened:=now()<(d+cut) at time zone 'America/New_York' and not exists(select 1 from public.games g where g.season_id=sid and g.kind='regular' and g.week<w and g.status not in ('cancelled','final'));
 end if;
 elsif s.phase in ('setup','signups','preseason') then opened:=true;
 end if;
 if s.phase in ('playoffs','complete') or (tr is not null and now()>=tr) then opened:=false;end if;
 return jsonb_build_object('trade_deadline',tr,'trade_open',opened,'regular_waiver_submit',lk-interval '48 hours','regular_waiver_resolve',lk-interval '24 hours','conditional_submit',case when lk is null then null else (((lk at time zone 'America/New_York')::date+(c->>'conditional_submit')::time) at time zone 'America/New_York') end,'roster_lock',lk,'locked',s.phase in ('playoffs','complete') or (lk is not null and now()>=lk));
end $$;
create function public.uhl_cap(tid bigint) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(r.contract_amount),0) from public.roster_spots r where r.team_id=tid and r.status='active'
$$;
create function public.uhl_lock_season(sid text) returns void language plpgsql security definer set search_path='' as $$
begin perform pg_advisory_xact_lock(hashtextextended('uhl-compliance:'||sid,0));end $$;
create function public.uhl_assert_unlocked(sid text) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.uhl_main(sid) and ((public.uhl_deadlines(sid)->>'locked')::boolean or now()>=(public.uhl_deadlines(sid)->>'regular_waiver_submit')::timestamptz) and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.conditional_resolve',true),'')<>'1' then raise exception 'Season roster lock is in effect';end if;
end $$;
create table public.uhl_roster_history(
 id bigint generated always as identity primary key, season_id text not null references public.seasons(id) on delete cascade,
 user_id uuid not null, team_id bigint, status text, amount int, recorded_at timestamptz not null default clock_timestamp()
);
create index uhl_roster_history_lookup on public.uhl_roster_history(season_id,user_id,recorded_at desc,id desc);
create table public.uhl_compliance_audit(id bigint generated always as identity primary key,season_id text not null references public.seasons(id) on delete cascade,actor uuid,action text not null,reason text not null,detail jsonb not null default '{}',created_at timestamptz not null default now());
create table public.uhl_ir_requests(
 id bigint generated always as identity primary key, season_id text not null references public.seasons(id) on delete cascade,team_id bigint not null references public.teams(id) on delete cascade,user_id uuid not null references public.profiles(id),replacement_id uuid references public.profiles(id),
 start_week int not null check(start_week>0),weeks int not null check(weeks between 1 and 2),starts_at timestamptz not null,ends_at timestamptz not null,reason text not null check(length(trim(reason)) between 1 and 2000),evidence text not null check(length(trim(evidence)) between 1 and 4000),
 status text not null default 'pending' check(status in ('pending','approved','declined','ended','cancelled')),requested_by uuid,reviewed_by uuid,review_note text,created_at timestamptz not null default now(),reviewed_at timestamptz,check(replacement_id is distinct from user_id),check(ends_at>starts_at)
);
create table public.uhl_game_compliance(game_id bigint not null references public.games(id) on delete cascade,team_id bigint not null references public.teams(id) on delete cascade,as_of timestamptz not null,recorded_at timestamptz not null default now(),data jsonb not null,primary key(game_id,team_id));
create table public.uhl_compliance_baseline(season_id text primary key references public.seasons(id) on delete cascade,recorded_at timestamptz not null default clock_timestamp());
insert into public.uhl_compliance_baseline(season_id) select id from public.seasons where league='nhl';
insert into public.uhl_roster_history(season_id,user_id,team_id,status,amount,recorded_at)
 select r.season_id,r.user_id,r.team_id,r.status,r.contract_amount,b.recorded_at from public.roster_spots r join public.uhl_compliance_baseline b on b.season_id=r.season_id;
alter table public.uhl_roster_history enable row level security;
alter table public.uhl_compliance_audit enable row level security;
alter table public.uhl_ir_requests enable row level security;
alter table public.uhl_game_compliance enable row level security;
alter table public.uhl_compliance_baseline enable row level security;
revoke all on public.uhl_roster_history,public.uhl_compliance_audit,public.uhl_ir_requests,public.uhl_game_compliance,public.uhl_compliance_baseline from public,anon,authenticated;
create function public.uhl_record_roster() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.roster_spots;
begin
 r:=coalesce(new,old);
 if not public.uhl_main(r.season_id) or not exists(select 1 from public.seasons where id=r.season_id) then return r;end if;
 if tg_op='UPDATE' and (new.team_id,new.status,new.contract_amount) is not distinct from (old.team_id,old.status,old.contract_amount) then return new;end if;
 insert into public.uhl_compliance_baseline(season_id) values(r.season_id) on conflict do nothing;
 insert into public.uhl_roster_history(season_id,user_id,team_id,status,amount) values(r.season_id,r.user_id,case when tg_op='DELETE' then null else r.team_id end,case when tg_op='DELETE' then null else r.status end,case when tg_op='DELETE' then null else r.contract_amount end);
 return r;
end $$;
create trigger uhl_roster_history_write after insert or update or delete on public.roster_spots for each row execute function public.uhl_record_roster();
-- Allow temporary roster overages; guard IR and post-lock mutations centrally.
create or replace function public.guard_roster() returns trigger language plpgsql security definer set search_path='' as $$
declare t record;mx smallint;n int;
begin
 select season_id into t from public.teams where id=new.team_id;
 if t.season_id is distinct from new.season_id then raise exception 'That team is not in this season';end if;
 if exists(select 1 from public.bans where user_id=new.user_id) then raise exception 'That player is banned';end if;
 if public.uhl_main(new.season_id) then
 perform public.uhl_lock_season(new.season_id);
 if tg_op='INSERT' or (new.team_id,new.status,new.contract_amount,new.contract_seasons) is distinct from (old.team_id,old.status,old.contract_amount,old.contract_seasons) then
 perform public.uhl_assert_unlocked(new.season_id);
 if coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and (new.status='ir' or (tg_op='UPDATE' and old.status='ir')) then raise exception 'Use the approved IR workflow';end if;
 if tg_op='UPDATE' and old.status='active' and new.status='camp' and coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' then raise exception 'Active players must pass through waivers';end if;
 if tg_op='UPDATE' and coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and exists(select 1 from public.uhl_ir_requests q where q.season_id=new.season_id and q.status='approved' and (q.user_id=new.user_id or q.replacement_id=new.user_id)) then raise exception 'Player is in an approved IR period';end if;
 end if;
 elsif new.status='active' and coalesce(current_setting('uhl.bulk',true),'')<>'1' then
 select roster_max into mx from public.seasons where id=new.season_id;
 select count(*) into n from public.roster_spots where team_id=new.team_id and status='active' and id is distinct from new.id;
 if n>=mx then raise exception 'That team already has % active players (the max)',mx;end if;
 end if;
 return new;
end $$;
create function public.uhl_guard_delete() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.uhl_main(old.season_id) and exists(select 1 from public.teams where id=old.team_id) and exists(select 1 from public.profiles where id=old.user_id) then
 perform public.uhl_lock_season(old.season_id);perform public.uhl_assert_unlocked(old.season_id);
 if coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and exists(select 1 from public.uhl_ir_requests q where q.season_id=old.season_id and q.status='approved' and (q.user_id=old.user_id or q.replacement_id=old.user_id)) then raise exception 'Player is in an approved IR period';end if;
 end if;return old;
end $$;
create trigger uhl_roster_lock_delete before delete on public.roster_spots for each row execute function public.uhl_guard_delete();
create function public.uhl_assign_management_salary() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text;c jsonb;
begin
 select season_id into sid from public.teams where id=new.team_id;
 if not public.uhl_main(sid) then return new;end if;
 perform public.uhl_lock_season(sid);perform public.uhl_assert_unlocked(sid);c:=public.uhl_compliance_config(sid);
 update public.roster_spots set contract_amount=(c->>(new.role||'_salary'))::int where season_id=sid and team_id=new.team_id and user_id=new.user_id;
 return new;
end $$;
-- Alphabetical ordering after team_staff_roster ensures roster exists.
create trigger zz_uhl_management_salary after insert or update of role on public.team_staff for each row execute function public.uhl_assign_management_salary();
create or replace function public.mgmt_to_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare sid text; mx smallint; n int; cur record;
begin
  select season_id into sid from public.teams where id = new.team_id;
  select * into cur from public.roster_spots where season_id = sid and user_id = new.user_id;
  if cur.id is not null and cur.team_id = new.team_id then return new; end if;
  select roster_max into mx from public.seasons where id = sid;
  select count(*) into n from public.roster_spots where team_id = new.team_id and status = 'active';
  if cur.id is null then
    insert into public.roster_spots (season_id, team_id, user_id, status, acquired)
      values (sid, new.team_id, new.user_id, case when not public.uhl_main(sid) and n >= mx then 'camp' else 'active' end, 'staff');
  else
    update public.roster_spots set team_id = new.team_id, status = case when not public.uhl_main(sid) and n >= mx then 'camp' else 'active' end where id = cur.id;
  end if;
  return new;
end $$;
create or replace function public.place_bid(wid bigint, tid bigint, uid uuid, amt integer, nseasons smallint default 1)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare w record; s record; used bigint; bid bigint;
begin
  select * into w from public.bid_windows where id = wid;
  if w.id is null or w.status <> 'open' then raise exception 'This bidding window is closed'; end if;
  if not (public.is_team_mgmt(tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only that team''s management can bid for it'; end if;
  if not exists (select 1 from public.teams where id = tid and season_id = w.season_id) then raise exception 'That team isn''t in this season'; end if;
  if not public.player_available(w.season_id, uid, 'bidding_eligible') then raise exception 'That player isn''t available in bidding'; end if;
  if amt < w.min_bid then raise exception 'The minimum bid is $%', to_char(w.min_bid, 'FM999,999,999'); end if;
  if nseasons < 1 or nseasons > 5 then raise exception 'Contracts run 1 to 5 seasons'; end if;
  select * into s from public.seasons where id = w.season_id;
  if public.uhl_main(w.season_id) then
    perform public.uhl_lock_season(w.season_id);perform public.uhl_assert_unlocked(w.season_id);
    if s.salary_cap is not null then
      select public.uhl_cap(tid)+coalesce(sum(b.amount),0) into used from public.bids b join public.bid_windows bw on bw.id=b.window_id where b.team_id=tid and bw.season_id=w.season_id and b.status='active' and bw.status in ('open','closed') and not(b.window_id=wid and b.user_id=uid);
      if used+amt>s.salary_cap+(public.uhl_compliance_config(w.season_id)->>'bid_buffer')::int then raise exception 'Outstanding bids exceed available cap plus bidding allowance';end if;
    end if;
  elsif s.salary_cap is not null then
    select coalesce(sum(contract_amount), 0) into used from public.roster_spots where team_id = tid and status <> 'camp';
    if used + amt > s.salary_cap then raise exception 'That bid would put the team over the cap ($% of $% used)', to_char(used, 'FM999,999,999'), to_char(s.salary_cap, 'FM999,999,999'); end if;
  end if;
  update public.bids set amount = amt, seasons = nseasons, placed_by = (select auth.uid()), updated_at = now()
    where window_id = wid and team_id = tid and user_id = uid and status = 'active' returning id into bid;
  if bid is null then
    insert into public.bids (window_id, team_id, user_id, amount, seasons) values (wid, tid, uid, amt, nseasons) returning id into bid;
  end if;
  return bid;
end $$;
create or replace function public.process_bids(wid bigint)
returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; pl record; b record; mx smallint; n int; signed int := 0; won boolean; tn text;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into w from public.bid_windows where id = wid for update;
  if w.id is null or w.status = 'processed' then raise exception 'Already processed'; end if;
  if public.uhl_main(w.season_id) then perform public.uhl_lock_season(w.season_id);perform public.uhl_assert_unlocked(w.season_id);end if;
  select roster_max into mx from public.seasons where id = w.season_id;
  for pl in select user_id, max(amount) top from public.bids where window_id = wid and status = 'active' group by user_id order by max(amount) desc loop
    won := false;
    for b in select * from public.bids where window_id = wid and user_id = pl.user_id and status = 'active' order by amount desc, created_at asc loop
      if won or exists (select 1 from public.roster_spots where season_id = w.season_id and user_id = pl.user_id) then
        update public.bids set status = 'lost', updated_at = now() where id = b.id;
        select name into tn from public.teams where id = b.team_id;
        perform public.notify_team(b.team_id, 'bid', 'Bid lost: ' || public.player_name(b.user_id), 'Another team won with a higher bid.', 'manager.html#bids');
        continue;
      end if;
      select count(*) into n from public.roster_spots where team_id = b.team_id and status = 'active';
      if n >= mx or (public.uhl_main(w.season_id) and exists(select 1 from public.seasons s where s.id=w.season_id and s.salary_cap is not null and public.uhl_cap(b.team_id)+b.amount>s.salary_cap+(public.uhl_compliance_config(w.season_id)->>'bid_buffer')::int)) then
        update public.bids set status = 'lost', updated_at = now() where id = b.id;
        perform public.notify_team(b.team_id, 'bid', 'Bid lost: ' || public.player_name(b.user_id), 'Your roster or cap allowance was insufficient when bids were processed.', 'manager.html#bids');
        continue;
      end if;
      select name into tn from public.teams where id = b.team_id;
      insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons) values (w.season_id, b.team_id, b.user_id, 'active', 'bid', b.amount, b.seasons);
      update public.bids set status = 'won', updated_at = now() where id = b.id;
      insert into public.league_log (season_id, subject, kind, detail) values (w.season_id, b.user_id, 'bid',
        public.player_name(b.user_id) || ' signed by ' || tn || ' in bidding: $' || to_char(b.amount, 'FM999,999,999') || ' for ' || b.seasons || ' season' || case when b.seasons > 1 then 's' else '' end);
      perform public.notify_team(b.team_id, 'bid', 'Bid won: ' || public.player_name(b.user_id), '$' || to_char(b.amount, 'FM999,999,999') || ' for ' || b.seasons || ' season' || case when b.seasons > 1 then 's' else '' end || '. They''re on your roster.', 'manager.html#bids');
      won := true; signed := signed + 1;
    end loop;
  end loop;
  update public.bid_windows set status = 'processed', processed_at = now() where id = wid;
  insert into public.league_log (season_id, kind, detail) values (w.season_id, 'bid', w.name || ' processed: ' || signed || ' player' || case when signed = 1 then '' else 's' end || ' signed');
  return signed;
end $$;
alter table public.trades add column approved_for_processing boolean not null default false;
create or replace function public.execute_trade(trid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare t record; i record; other bigint; mx smallint; tname text; oname text; bad text;
begin
  select * into t from public.trades where id = trid for update;
  if public.uhl_main(t.season_id) then
    perform public.uhl_lock_season(t.season_id);perform public.uhl_assert_unlocked(t.season_id);
    if not t.approved_for_processing or t.status<>'accepted' or not (public.uhl_deadlines(t.season_id)->>'trade_open')::boolean then raise exception 'Trade is not approved or the processing window is closed';end if;
    if exists(select 1 from public.trade_items i join public.roster_spots r on r.user_id=i.user_id and r.season_id=t.season_id where i.trade_id=trid and r.status in ('ir','waivers')) then raise exception 'IR or waived players cannot be traded';end if;
  end if;
  perform set_config('uhl.bulk', '1', true);
  for i in select * from public.trade_items where trade_id = trid loop
    other := case when i.from_team = t.from_team then t.to_team else t.from_team end;
    select name into tname from public.teams where id = i.from_team;
    select name into oname from public.teams where id = other;
    if i.user_id is not null then
      update public.roster_spots set team_id = other, acquired = 'trade' where team_id = i.from_team and user_id = i.user_id;
      if not found then raise exception '% is no longer on the % roster', public.player_name(i.user_id), tname; end if;
      insert into public.league_log (season_id, subject, kind, detail) values (t.season_id, i.user_id, 'trade', public.player_name(i.user_id) || ' traded from ' || tname || ' to ' || oname);
    else
      update public.draft_picks set team_id = other where id = i.pick_id and team_id = i.from_team and user_id is null;
      if not found then raise exception 'A pick in this trade has been used or moved'; end if;
      insert into public.league_log (season_id, kind, detail) select t.season_id, 'trade', tname || ' traded their round ' || p.round || ' pick (' || p.overall || ' overall) to ' || oname from public.draft_picks p where p.id = i.pick_id;
    end if;
  end loop;
  select roster_max into mx from public.seasons where id = t.season_id;
  select string_agg(tm.name, ' and ') into bad from public.teams tm where tm.id in (t.from_team, t.to_team)
    and (select count(*) from public.roster_spots r where r.team_id = tm.id and r.status = 'active') > mx;
  if not public.uhl_main(t.season_id) and bad is not null then raise exception 'This trade would put % over the % player roster max. Move someone to camp or IR first', bad, mx; end if;
  perform set_config('uhl.bulk', '', true);
  update public.trades set status = 'completed' where id = trid;
  perform public.notify_team(t.from_team, 'trade', 'Trade completed', public.trade_summary(trid), 'manager.html#trades');
  perform public.notify_team(t.to_team, 'trade', 'Trade completed', public.trade_summary(trid), 'manager.html#trades');
end $$;
create or replace function public.respond_trade(trid bigint, accept boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare t record;
begin
  select * into t from public.trades where id = trid for update;
  if t.id is null then raise exception 'Trade not found'; end if;
  if not (public.is_team_mgmt(t.to_team) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only the other team can answer this trade'; end if;
  if t.status <> 'proposed' then raise exception 'This trade is no longer open'; end if;
  if not accept then
    update public.trades set status = 'declined', responded_at = now() where id = trid;
    perform public.notify_team(t.from_team, 'trade', 'Trade declined by the ' || (select name from public.teams where id = t.to_team), public.trade_summary(trid), 'manager.html#trades');
    return 'declined';
  end if;
  update public.trades set status = 'accepted', responded_at = now() where id = trid;
  if public.season_setting(t.season_id, 'approve', true) then
    perform public.notify_team(t.from_team, 'trade', 'Trade accepted, waiting on staff approval', public.trade_summary(trid), 'manager.html#trades');
    return 'accepted';
  end if;
  if public.uhl_main(t.season_id) then
    update public.trades set approved_for_processing=true where id=trid;
    return 'accepted';
  end if;
  perform public.execute_trade(trid);
  return 'completed';
end $$;
create or replace function public.review_trade(trid bigint, approve boolean, why text)
returns text language plpgsql security definer set search_path = ''
as $$
declare t record;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into t from public.trades where id = trid for update;
  if t.status <> 'accepted' or (public.uhl_main(t.season_id) and t.approved_for_processing) then raise exception 'Only unapproved accepted trades wait for review'; end if;
  update public.trades set reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(why, '') where id = trid;
  if not approve then
    update public.trades set status = 'vetoed' where id = trid;
    perform public.notify_team(t.from_team, 'trade', 'Trade not approved by staff', coalesce(nullif(why, ''), public.trade_summary(trid)), 'manager.html#trades');
    perform public.notify_team(t.to_team, 'trade', 'Trade not approved by staff', coalesce(nullif(why, ''), public.trade_summary(trid)), 'manager.html#trades');
    return 'vetoed';
  end if;
  if public.uhl_main(t.season_id) then
    update public.trades set approved_for_processing=true where id=trid;
    perform public.notify_team(t.from_team,'trade','Trade approved — pending processing',public.trade_summary(trid),'manager.html#trades');
    perform public.notify_team(t.to_team,'trade','Trade approved — pending processing',public.trade_summary(trid),'manager.html#trades');
    return 'accepted';
  end if;
  perform public.execute_trade(trid);
  return 'completed';
end $$;

create function public.uhl_process_trade(trid bigint) returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_lead() then raise exception 'Leadership only';end if;perform public.execute_trade(trid);end $$;

alter table public.waivers add column conditional boolean not null default false;
create function public.uhl_conditional_room(tid bigint,amount int) returns boolean language sql stable security definer set search_path='' as $$
 select (select count(*) from public.roster_spots r where r.team_id=t.id and r.status='active')<s.roster_max and (s.salary_cap is null or public.uhl_cap(t.id)+coalesce(amount,0)<=s.salary_cap)
 from public.teams t join public.seasons s on s.id=t.season_id where t.id=tid
$$;
create function public.uhl_waiver_mode(tid bigint) returns text language plpgsql stable security definer set search_path='' as $$
declare sid text;d jsonb;mx int;n int;wins int;used int;
begin
 select t.season_id,s.roster_max into sid,mx from public.teams t join public.seasons s on s.id=t.season_id where t.id=tid;
 if not public.uhl_main(sid) then return 'regular';end if;
 d:=public.uhl_deadlines(sid);
 if (d->>'locked')::boolean then return 'closed';end if;
 if d->>'regular_waiver_submit' is null or now()<(d->>'regular_waiver_submit')::timestamptz then return 'regular';end if;
 if now()<(d->>'regular_waiver_resolve')::timestamptz or now()>=(d->>'conditional_submit')::timestamptz then return 'closed';end if;
 if exists(select 1 from public.waivers w where w.season_id=sid and not w.conditional and w.status='on' ) then return 'closed';end if;
 select count(*) into n from public.roster_spots where team_id=tid and status='active';
 select count(*) into wins from public.waivers w where w.season_id=sid and not w.conditional and w.status='claimed' and w.claimed_by=tid and w.processed_at>=(d->>'regular_waiver_submit')::timestamptz;
 select count(*) into used from public.waivers w where w.season_id=sid and w.conditional and w.from_team=tid and w.status<>'cancelled';
 if n>mx and wins>used then return 'conditional';end if;
 return 'closed';
end $$;
create or replace function public.place_on_waivers(tid bigint, uid uuid, hrs integer default 24) returns bigint language plpgsql security definer set search_path = ''
as $$
declare r record; tn text; wid bigint; h integer := greatest(1, least(coalesce(hrs, 24), 168)); mode text; expiry timestamptz; d jsonb;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into r from public.roster_spots where team_id = tid and user_id = uid;
  if r.id is null then raise exception 'That player isn''t on that roster'; end if;
  if public.uhl_main(r.season_id) then
    perform public.uhl_lock_season(r.season_id);
    mode:=public.uhl_waiver_mode(tid);d:=public.uhl_deadlines(r.season_id);
    if mode='closed' then raise exception 'Waiver submissions are closed or team is not eligible for conditional waivers';end if;
    if r.status<>'active' then raise exception 'Only active roster players may be waived';end if;
    h:=24;
    expiry:=case when mode='conditional' then (d->>'roster_lock')::timestamptz else now()+interval '24 hours' end;
    if mode='regular' and d->>'regular_waiver_resolve' is not null and expiry>(d->>'regular_waiver_resolve')::timestamptz then raise exception 'Regular claim window would pass final waiver cutoff';end if;
  else mode:='regular';expiry:=now()+make_interval(hours=>h);end if;
  if r.status = 'waivers' then raise exception 'Already on waivers'; end if;
  if r.status = 'camp' then raise exception 'That player is already in training camp'; end if;
  select name into tn from public.teams where id = tid;
  perform set_config('uhl.bulk', '1', true);
  if public.uhl_main(r.season_id) then perform set_config('uhl.conditional_resolve','1',true);end if;
  update public.roster_spots set status = 'waivers' where id = r.id;
  perform set_config('uhl.conditional_resolve','',true);
  perform set_config('uhl.bulk', '', true);
  insert into public.waivers (season_id, user_id, from_team, contract_amount, contract_seasons, prev_status, expires_at,conditional)
    values (r.season_id, uid, tid, r.contract_amount, r.contract_seasons, r.status, expiry,mode='conditional') returning id into wid;
  insert into public.league_log (season_id, subject, kind, detail) values (r.season_id, uid, 'waiver', public.player_name(uid) || ' placed on waivers by ' || tn || ' on the way to training camp');
  if not public.season_is_test(r.season_id) then
    perform public.notify(uid, 'waiver', 'You''re on waivers', 'The ' || tn || ' are moving you to training camp. Other teams have ' || h || ' hours to claim you first.', 'profile.html#' || uid);
  end if;
  perform public.notify_team(t.id, 'waiver', 'On waivers: ' || public.player_name(uid), 'Claim from the Waivers tab before ' || to_char(expiry at time zone 'America/New_York', 'Mon DD at HH12:MI AM') || ' ET.', 'manager.html#waivers')
    from public.teams t where t.season_id = r.season_id and t.id <> tid;
  return wid;
end $$;
create or replace function public.claim_waiver(wid bigint, tid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  select * into w from public.waivers where id = wid;
  if w.id is null or w.status <> 'on' then raise exception 'That player is no longer on waivers'; end if;
  if w.expires_at <= now() then raise exception 'The claim window has closed'; end if;
  if not (public.is_team_mgmt(tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only that team''s management can claim'; end if;
  if w.from_team = tid then raise exception 'You can''t claim a player you put on waivers'; end if;
  if not exists (select 1 from public.teams where id = tid and season_id = w.season_id) then raise exception 'That team isn''t in this season'; end if;
  if public.uhl_main(w.season_id) then
    perform public.uhl_lock_season(w.season_id);
    if w.conditional and not public.uhl_conditional_room(tid,w.contract_amount) then raise exception 'Conditional claim requires both roster and cap space';end if;
    if (public.uhl_deadlines(w.season_id)->>'locked')::boolean then raise exception 'Roster lock is in effect';end if;
  end if;
  insert into public.waiver_claims (waiver_id, team_id) values (wid, tid) on conflict do nothing;
end $$;
create or replace function public.process_waivers(sid text, all_now boolean default false) returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; c record; ord bigint[]; mx smallint; n int; done int := 0; won boolean; tn text; fn text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  if public.uhl_main(sid) then perform public.uhl_lock_season(sid);end if;
  select roster_max into mx from public.seasons where id = sid;
  for w in select * from public.waivers where season_id = sid and status = 'on' and (expires_at <= now() or (all_now and not public.uhl_main(sid))) order by placed_at, id for update loop
    if not exists(select 1 from public.roster_spots r where r.season_id=sid and r.user_id=w.user_id and r.team_id=w.from_team and r.status='waivers') then
      update public.waivers set status='cancelled',processed_at=now() where id=w.id;
      done := done+1; continue;
    end if;
    ord := public.waiver_order(sid); won := false;
    select name into fn from public.teams where id = w.from_team;
    for c in select wc.team_id from public.waiver_claims wc where wc.waiver_id = w.id order by array_position(ord, wc.team_id) nulls last, wc.created_at loop
      select count(*) into n from public.roster_spots where team_id = c.team_id and status = 'active';
      if (not public.uhl_main(sid) and n >= mx) or (public.uhl_main(sid) and w.conditional and not public.uhl_conditional_room(c.team_id,w.contract_amount)) then continue; end if;
      if public.uhl_main(sid) then perform set_config('uhl.conditional_resolve','1',true);end if;
      select name into tn from public.teams where id = c.team_id;
      perform set_config('uhl.bulk', '1', true); perform set_config('uhl.waiver', '1', true);
      update public.roster_spots set team_id = c.team_id, status = 'active', acquired = 'waiver' where season_id = sid and user_id = w.user_id;
      if not found then
        insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons) values (sid, c.team_id, w.user_id, 'active', 'waiver', w.contract_amount, w.contract_seasons);
      end if;
      perform set_config('uhl.bulk', '', true); perform set_config('uhl.waiver', '', true);perform set_config('uhl.conditional_resolve','',true);
      update public.waivers set status = 'claimed', claimed_by = c.team_id, processed_at = now() where id = w.id;
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' claimed off waivers by ' || tn || ' from ' || coalesce(fn, 'another team'));
      perform public.notify_team(c.team_id, 'waiver', 'Waiver claim won: ' || public.player_name(w.user_id), 'They''re on your active roster.', 'manager.html#roster');
      perform public.notify_team(w.from_team, 'waiver', public.player_name(w.user_id) || ' was claimed by the ' || tn, null, 'manager.html#roster');
      perform public.notify_team(x.team_id, 'waiver', 'Waiver claim lost: ' || public.player_name(w.user_id), tn || ' had higher priority.', 'manager.html#waivers') from public.waiver_claims x where x.waiver_id = w.id and x.team_id <> c.team_id;
      update public.seasons set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('waiver_order', to_jsonb(array_remove(ord, c.team_id) || c.team_id)) where id = sid;
      won := true; done := done + 1; exit;
    end loop;
    if not won then
      if public.uhl_main(sid) then perform set_config('uhl.conditional_resolve','1',true);end if;
      perform set_config('uhl.bulk', '1', true);
      update public.roster_spots set status = 'camp' where season_id = sid and user_id = w.user_id and team_id = w.from_team;
      perform set_config('uhl.bulk', '', true);
      perform set_config('uhl.conditional_resolve','',true);
      update public.waivers set status = 'cleared', processed_at = now() where id = w.id;
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' cleared waivers and went to ' || coalesce(fn, 'their team') || ' training camp');
      perform public.notify_team(w.from_team, 'waiver', public.player_name(w.user_id) || ' cleared waivers', 'They''re in your training camp now.', 'manager.html#roster');
      if not public.season_is_test(sid) then perform public.notify(w.user_id, 'waiver', 'You cleared waivers', 'You''re in the ' || coalesce(fn, 'team') || ' training camp.', 'profile.html#' || w.user_id); end if;
      done := done + 1;
    end if;
  end loop;
  return done;
end $$;
create or replace function public.request_roster_move(tid bigint, uid uuid, what text, msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare rid bigint; st text;
begin
  if not public.is_team_mgmt(tid) then raise exception 'Only that team''s management can send requests'; end if;
  select status into st from public.roster_spots where team_id = tid and user_id = uid;
  if public.uhl_main((select season_id from public.teams where id=tid)) then
    if what='ir' then raise exception 'Submit a dedicated IR request with duration and evidence';end if;
    if what<>'camp' then perform public.uhl_assert_unlocked((select season_id from public.teams where id=tid));end if;
    if what='camp' and public.uhl_waiver_mode(tid)='closed' then raise exception 'Waiver submissions are closed';end if;
  end if;
  if st is null then raise exception 'That player isn''t on your roster'; end if;
  if st = 'waivers' then raise exception 'That player is on waivers right now'; end if;
  if what = 'release' and st <> 'camp' then raise exception 'Only training camp players can be released. Send them to training camp first (they pass through waivers)'; end if;
  if what = 'camp' and st = 'camp' then raise exception 'Already in training camp'; end if;
  if exists (select 1 from public.roster_requests where team_id = tid and user_id = uid and status = 'pending') then raise exception 'There''s already a request waiting for that player'; end if;
  insert into public.roster_requests (team_id, user_id, kind, note) values (tid, uid, what, nullif(msg, '')) returning id into rid;
  return rid;
end $$;
create or replace function public.review_roster_request(rid bigint, approve boolean, why text)
returns text language plpgsql security definer set search_path = ''
as $$
declare q record; label text; sid text; st text; waived boolean := false;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into q from public.roster_requests where id = rid for update;
  if q.id is null or q.status <> 'pending' then raise exception 'This request is no longer open'; end if;
  select season_id into sid from public.teams where id = q.team_id;
  select status into st from public.roster_spots where team_id = q.team_id and user_id = q.user_id;
  label := case q.kind when 'release' then 'Release' when 'ir' then 'IR' when 'activate' then 'Activation' when 'camp' then 'Training camp' else 'Request' end;
  if approve then
    if public.uhl_main(sid) then
      perform public.uhl_lock_season(sid);if q.kind<>'camp' then perform public.uhl_assert_unlocked(sid);end if;
      if q.kind='ir' or st='ir' then raise exception 'Use the dedicated IR approval workflow';end if;
      if q.kind='camp' and public.uhl_waiver_mode(q.team_id)='closed' then raise exception 'Waiver submissions are closed';end if;
    end if;
    if st is null then raise exception 'That player is no longer on the roster'; end if;
    if st = 'waivers' then raise exception 'That player is on waivers right now'; end if;
    if q.kind = 'release' then
      if st <> 'camp' then raise exception 'Only training camp players can be released'; end if;
      delete from public.roster_spots where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'camp' then
      if public.uhl_main(sid) or public.season_setting(sid, 'waivers', true) then perform public.place_on_waivers(q.team_id, q.user_id, 24); waived := true;
      else update public.roster_spots set status = 'camp' where team_id = q.team_id and user_id = q.user_id; end if;
    elsif q.kind = 'ir' then update public.roster_spots set status = 'ir' where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'activate' then update public.roster_spots set status = 'active' where team_id = q.team_id and user_id = q.user_id;
    end if;
  end if;
  update public.roster_requests set status = case when approve then 'approved' else 'declined' end, reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(why, '') where id = rid;
  perform public.notify_team(q.team_id, 'roster', label || ' for ' || public.player_name(q.user_id) || case when approve then ' approved' else ' declined' end,
    coalesce(nullif(why, ''), case when waived then 'They''re on waivers for 24 hours. If nobody claims them, they go to your training camp.' when approve and q.kind = 'release' then 'They''re a free agent now.' end), 'manager.html#roster');
  return case when approve then (case when waived then 'waived' else 'approved' end) else 'declined' end;
end $$;

-- IR request period is tied to a published regular week or a playoff calendar week.
create function public.uhl_ir_submit(tid bigint,uid uuid,wk int,duration int,replacement uuid,p_reason text,p_evidence text) returns bigint language plpgsql security definer set search_path='' as $$
declare sid text;s public.seasons;c jsonb;start_at timestamptz;end_at timestamptz;prev_game timestamptz;rid bigint;used int;
begin
 if not public.is_team_mgmt(tid) and not public.is_support() then raise exception 'Team management or staff only';end if;
 select season_id into sid from public.teams where id=tid;select * into s from public.seasons where id=sid;
 if not public.uhl_main(sid) or s.phase='complete' then raise exception 'IR unavailable';end if;
 perform public.uhl_lock_season(sid);c:=public.uhl_compliance_config(sid);
 if duration not between 1 and 2 then raise exception 'Choose one or two full weeks';end if;
 if s.phase='playoffs' then
   -- Playoff week number is ISO calendar week of the next scheduled playoff game.
   select min(g.starts_at) into start_at from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' and extract(week from g.starts_at at time zone 'America/New_York')=wk and g.starts_at>now();
   if start_at is null then raise exception 'Choose the upcoming playoff week';end if;
   if exists(select 1 from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' and date_trunc('week',g.starts_at at time zone 'America/New_York')=date_trunc('week',start_at at time zone 'America/New_York') and g.starts_at<=now()) then raise exception 'IR must be approved before the first game of the week';end if;
   end_at:=(date_trunc('week',start_at at time zone 'America/New_York')+make_interval(weeks=>duration)) at time zone 'America/New_York';
 else
   start_at:=public.uhl_week_start(sid,wk);
   end_at:=public.uhl_week_start(sid,wk+duration);
   if start_at is null or wk+duration-1>s.weeks then raise exception 'Choose valid regular season weeks';end if;
   if end_at is null then end_at:=((date_trunc('week',start_at at time zone 'America/New_York')+make_interval(weeks=>duration)) at time zone 'America/New_York');end if;
   select max(g.starts_at) into prev_game from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk-1 and g.status<>'cancelled';
   if prev_game is not null and (now()<prev_game or exists(select 1 from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk-1 and g.status not in ('final','cancelled'))) then raise exception 'Previous league week must finish first';end if;
 end if;
 if now()>=start_at then raise exception 'IR requests must be approved before the first game';end if;
 if not exists(select 1 from public.roster_spots r where r.team_id=tid and r.user_id=uid and r.status='active') then raise exception 'Player must be active';end if;
 if replacement is not null and not exists(select 1 from public.roster_spots r where r.team_id=tid and r.user_id=replacement and r.status='camp') then raise exception 'Replacement must be in training camp';end if;
 if exists(select 1 from public.uhl_ir_requests q where q.season_id=sid and q.status in ('pending','approved') and (q.user_id in (uid,replacement) or q.replacement_id in (uid,replacement))) then raise exception 'Player already has an IR request or assignment';end if;
 select coalesce(sum(q.weeks),0) into used from public.uhl_ir_requests q where q.season_id=sid and q.user_id=uid and q.status in ('approved','ended');
 if s.phase<>'playoffs' and used+duration>(c->>'ir_weeks')::int then raise exception 'Season IR allowance exceeded';end if;
 insert into public.uhl_ir_requests(season_id,team_id,user_id,replacement_id,start_week,weeks,starts_at,ends_at,reason,evidence,requested_by) values(sid,tid,uid,replacement,wk,duration,start_at,end_at,trim(p_reason),trim(p_evidence),auth.uid()) returning id into rid;
 return rid;
end $$;
create function public.uhl_ir_review(rid bigint,approve boolean,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare q public.uhl_ir_requests;c jsonb;used int;
begin
 if not public.is_support() then raise exception 'Staff only';end if;
 select * into q from public.uhl_ir_requests where id=rid for update;
 if q.id is null or q.status<>'pending' then raise exception 'Request no longer pending';end if;
 perform public.uhl_lock_season(q.season_id);c:=public.uhl_compliance_config(q.season_id);
 if approve then
 if now()>=q.starts_at then raise exception 'IR approval deadline passed';end if;
 if (select count(*) from public.roster_spots where team_id=q.team_id and status='ir')>=(c->>'ir_max')::int then raise exception 'Team IR limit exceeded';end if;
 select coalesce(sum(weeks),0) into used from public.uhl_ir_requests where season_id=q.season_id and user_id=q.user_id and status in ('approved','ended');
 if (select phase from public.seasons where id=q.season_id)<>'playoffs' and used+q.weeks>(c->>'ir_weeks')::int then raise exception 'Season IR allowance exceeded';end if;
 if not exists(select 1 from public.roster_spots where team_id=q.team_id and user_id=q.user_id and status='active') then raise exception 'Player no longer active';end if;
 if q.replacement_id is not null and not exists(select 1 from public.roster_spots where team_id=q.team_id and user_id=q.replacement_id and status='camp') then raise exception 'Replacement unavailable';end if;
 perform set_config('uhl.ir_approved','1',true);
 update public.roster_spots set status='ir' where team_id=q.team_id and user_id=q.user_id;
 if q.replacement_id is not null then update public.roster_spots set status='active' where team_id=q.team_id and user_id=q.replacement_id;end if;
 perform set_config('uhl.ir_approved','',true);
 end if;
 update public.uhl_ir_requests set status=case when approve then 'approved' else 'declined' end,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(p_note),'') where id=rid;
 insert into public.uhl_compliance_audit(season_id,actor,action,reason,detail) values(q.season_id,auth.uid(),case when approve then 'IR approved' else 'IR declined' end,coalesce(nullif(trim(p_note),''),'Staff decision'),jsonb_build_object('request_id',rid));
end $$;
create function public.uhl_ir_expire(sid text) returns int language plpgsql security definer set search_path='' as $$
declare q public.uhl_ir_requests;n int:=0;
begin
 if not public.is_support() then raise exception 'Staff only';end if;
 perform public.uhl_lock_season(sid);
 for q in select * from public.uhl_ir_requests where season_id=sid and status='approved' and ends_at<=now() order by id for update loop
 perform set_config('uhl.ir_approved','1',true);
 if q.replacement_id is not null then update public.roster_spots set status='camp' where team_id=q.team_id and user_id=q.replacement_id and status='active';end if;
 update public.roster_spots set status='active' where team_id=q.team_id and user_id=q.user_id and status='ir' and not exists(select 1 from public.bans b where b.user_id=q.user_id);
 perform set_config('uhl.ir_approved','',true);
 update public.uhl_ir_requests set status='ended' where id=q.id;
 insert into public.uhl_compliance_audit(season_id,actor,action,reason,detail) values(sid,auth.uid(),'IR ended','Approved period expired',jsonb_build_object('request_id',q.id));
 n:=n+1;
 end loop;return n;
end $$;
create function public.uhl_override_roster(tid bigint,uid uuid,p_status text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare sid text;r public.roster_spots;
begin
 if not public.is_lead() then raise exception 'Leadership only';end if;
 if p_reason is null or length(trim(p_reason))<3 then raise exception 'Explain the override';end if;
 select season_id into sid from public.teams where id=tid;
 if not public.uhl_main(sid) then raise exception 'Main UHL only';end if;
 perform public.uhl_lock_season(sid);
 select * into r from public.roster_spots where team_id=tid and user_id=uid for update;
 if r.id is null or r.status='waivers' or p_status not in ('active','camp') then raise exception 'Override supports active/camp changes only; resolve waivers first';end if;
 if exists(select 1 from public.uhl_ir_requests q where q.season_id=sid and q.status='approved' and (q.user_id=uid or q.replacement_id=uid)) then raise exception 'Resolve linked IR request first';end if;
 perform set_config('uhl.compliance_override','1',true);
 perform set_config('uhl.bulk','1',true);
 update public.roster_spots set status=p_status where id=r.id;
 perform set_config('uhl.bulk','',true);perform set_config('uhl.compliance_override','',true);
 insert into public.uhl_compliance_audit(season_id,actor,action,reason,detail) values(sid,auth.uid(),'Roster override',trim(p_reason),jsonb_build_object('team_id',tid,'user_id',uid,'from',r.status,'to',p_status));
end $$;

-- Configuration and reporting endpoints.
create function public.uhl_save_compliance(sid text,p jsonb,p_roster_max int,p_cap int) returns void language plpgsql security definer set search_path='' as $$
declare c jsonb;k text;
begin
 if not public.is_lead() or not public.uhl_main(sid) then raise exception 'Main league leadership only';end if;
 perform public.uhl_lock_season(sid);
 c:=public.uhl_compliance_config(sid)||p;
 foreach k in array array['roster_min','ir_max','ir_weeks','weekly_min','weekly_max','ecu_max','bid_buffer','owner_salary','gm_salary','agm_salary','trade_weeks_remaining','waiver_weeks_remaining'] loop
 if jsonb_typeof(c->k) is distinct from 'number' or (c->>k)!~'^[0-9]+$' then raise exception 'Invalid setting %',k;end if;end loop;
 if p_roster_max not between 6 and 30 or (c->>'roster_min')::int not between 6 and p_roster_max or (c->>'ir_max')::int not between 0 and 30 or (c->>'ir_weeks')::int not between 0 and 40 or (c->>'weekly_min')::int>(c->>'weekly_max')::int or (c->>'weekly_max')::int>30 or (c->>'ecu_max')::int>(c->>'weekly_max')::int or p_cap<0 or (c->>'waiver_weeks_remaining')::int<1 or (c->>'trade_weeks_remaining')::int<(c->>'waiver_weeks_remaining')::int then raise exception 'Invalid compliance limits';end if;
 if (c->>'trade_cutoff')::time<=(c->>'conditional_submit')::time then raise exception 'Conditional submission cutoff must precede final lock';end if;
 update public.seasons set roster_max=p_roster_max,salary_cap=p_cap,settings=jsonb_set(coalesce(settings,'{}'::jsonb),'{compliance}',c) where id=sid;
 insert into public.uhl_compliance_audit(season_id,actor,action,reason,detail) values(sid,auth.uid(),'Settings changed','Leadership saved compliance rules',c);
end $$;
create function public.uhl_roster_at(sid text,at_time timestamptz) returns table(user_id uuid,team_id bigint,status text,amount int) language sql stable security definer set search_path='' as $$
 select q.user_id,q.team_id,q.status,q.amount from (select distinct on(h.user_id) h.user_id,h.team_id,h.status,h.amount from public.uhl_roster_history h where h.season_id=sid and h.recorded_at<=at_time order by h.user_id,h.recorded_at desc,h.id desc) q where q.team_id is not null
$$;
create function public.uhl_game_snapshot(gid bigint) returns void language plpgsql security definer set search_path='' as $$
declare g public.games;s public.seasons;c jsonb;tid bigint;active int;cap bigint;ir int;known boolean;viol text[];bad jsonb;limit_n int;ecu_n int;
begin
 select * into g from public.games where id=gid;
 if g.id is null or g.kind<>'regular' or g.status='cancelled' or g.starts_at>now() or not public.uhl_main(g.season_id) then return;end if;
 select * into s from public.seasons where id=g.season_id;c:=public.uhl_compliance_config(s.id);
 select exists(select 1 from public.uhl_compliance_baseline b where b.season_id=s.id and b.recorded_at<=g.starts_at) into known;
 foreach tid in array array[g.home_id,g.away_id] loop
 if exists(select 1 from public.uhl_game_compliance x where x.game_id=gid and x.team_id=tid) then continue;end if;
 viol:=array[]::text[];
 select count(*) filter(where r.status='active'),coalesce(sum(r.amount) filter(where r.status='active'),0),count(*) filter(where r.status='ir') into active,cap,ir from public.uhl_roster_at(s.id,g.starts_at) r where r.team_id=tid;
 if not known then viol:=array_append(viol,'Historical roster unavailable');
 else
 if active<(c->>'roster_min')::int then viol:=array_append(viol,'Below roster minimum');end if;
 if active>s.roster_max then viol:=array_append(viol,'Above roster maximum');end if;
 if s.salary_cap is not null and cap>s.salary_cap then viol:=array_append(viol,'Over salary cap');end if;
 if ir>(c->>'ir_max')::int then viol:=array_append(viol,'Too many IR players');end if;
 end if;
 -- Actual appearances from finalized box scores, including substitutes, across all teams.
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',public.player_name(p.user_id),'status',coalesce(r.status,'unrostered'),'reason',case when r.team_id is distinct from tid or r.status not in ('active','camp') then 'Ineligible roster status' when public.suspended_for(p.user_id,g.id) is not null then 'Suspended' else 'Weekly maximum exceeded' end)),'[]'::jsonb) into bad
 from public.game_players p left join public.uhl_roster_at(s.id,g.starts_at) r on r.user_id=p.user_id
 where p.game_id=g.id and p.team_id=tid and known and (
 r.team_id is distinct from tid or r.status not in ('active','camp') or public.suspended_for(p.user_id,g.id) is not null or
 (select count(*) from public.game_players pp join public.games gg on gg.id=pp.game_id where pp.user_id=p.user_id and gg.season_id=s.id and gg.kind='regular' and gg.week=g.week and gg.status='final' and not gg.forfeit and gg.starts_at<=g.starts_at)>case when r.status='camp' then (c->>'ecu_max')::int else (c->>'weekly_max')::int end);
 insert into public.uhl_game_compliance(game_id,team_id,as_of,data) values(g.id,tid,g.starts_at,jsonb_build_object('known',known,'active',active,'cap',cap,'ir',ir,'violations',to_jsonb(viol),'player_violations',bad,'rules',c,'roster_max',s.roster_max,'salary_cap',s.salary_cap)) on conflict do nothing;
 end loop;
end $$;
create function public.uhl_capture_final() returns trigger language plpgsql security definer set search_path='' as $$
begin if new.status='final' and new.starts_at<=now() then perform public.uhl_game_snapshot(new.id);end if;return new;end $$;
-- Box scores may be written after game result; capture via explicit audit sweep after finalized reports.
create function public.uhl_capture_games(sid text) returns int language plpgsql security definer set search_path='' as $$
declare g record;n int:=0;
begin
 if not public.is_support() then raise exception 'Staff only';end if;
 for g in select id from public.games where season_id=sid and kind='regular' and status='final' and starts_at<=now() loop
 perform public.uhl_game_snapshot(g.id);n:=n+1;end loop;return n;
end $$;
create function public.uhl_usage(sid text,tid bigint,wk int) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb;first_at timestamptz;last_at timestamptz;rows jsonb;
begin
 if not public.is_support() and not public.is_team_mgmt(tid) then raise exception 'Management or staff only';end if;
 if not public.uhl_main(sid) then return jsonb_build_object('week',wk,'rows','[]'::jsonb);end if;
 if not exists(select 1 from public.teams t where t.id=tid and t.season_id=sid) then raise exception 'Invalid team';end if;
 c:=public.uhl_compliance_config(sid);first_at:=public.uhl_week_start(sid,wk);
 select max(g.starts_at) into last_at from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk and g.status<>'cancelled';
 with roster as (select r.user_id,r.status from public.roster_spots r where r.team_id=tid),
 played as (select p.user_id,count(*) filter(where g.week=wk)::int as played,count(*)::int as season_gp from public.game_players p join public.games g on g.id=p.game_id where g.season_id=sid and g.kind='regular' and g.status='final' and not g.forfeit group by p.user_id),
 upcoming as (select l.user_id,count(*)::int as upcoming from public.game_lineups l join public.games g on g.id=l.game_id where g.season_id=sid and g.kind='regular' and g.week=wk and g.status in ('scheduled','postponed') group by l.user_id)
 select coalesce(jsonb_agg(jsonb_build_object('user_id',r.user_id,'name',public.player_name(r.user_id),'status',r.status,'played',coalesce(p.played,0),'upcoming',coalesce(u.upcoming,0),'season_gp',coalesce(p.season_gp,0),'min',case when r.status='active' then (c->>'weekly_min')::int else 0 end,'max',case when r.status='active' then (c->>'weekly_max')::int when r.status='camp' then (c->>'ecu_max')::int else 0 end,
 'exempt',exists(select 1 from public.uhl_roster_history h where h.season_id=sid and h.user_id=r.user_id and h.recorded_at>=first_at and h.recorded_at<=last_at)) order by public.player_name(r.user_id)),'[]'::jsonb) into rows
 from roster r left join played p on p.user_id=r.user_id left join upcoming u on u.user_id=r.user_id;
 return jsonb_build_object('week',wk,'rows',rows,'complete',last_at is not null and now()>last_at and not exists(select 1 from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk and g.status not in ('final','cancelled')));
end $$;
create function public.uhl_compliance_view(sid text,tid bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=public.is_support();s public.seasons;c jsonb;rows jsonb;irs jsonb;snaps jsonb;weeks jsonb;
begin
 if not staff and (tid is null or not public.is_team_mgmt(tid)) then raise exception 'Management or staff only';end if;
 select * into s from public.seasons where id=sid;
 if s.id is null or not public.uhl_main(sid) then return jsonb_build_object('enabled',false);end if;
 c:=public.uhl_compliance_config(sid);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.name),'[]'::jsonb) into rows from (
 select t.id,t.name,count(r.id) filter(where r.status='active') active,count(r.id) filter(where r.status='ir') ir,count(r.id) filter(where r.status='camp') camp,count(r.id) filter(where r.status='waivers') waived,public.uhl_cap(t.id) cap,
 coalesce((select sum(b.amount) from public.bids b join public.bid_windows bw on bw.id=b.window_id where b.team_id=t.id and b.status='active' and bw.status in ('open','closed')),0) commitments,
 public.uhl_waiver_mode(t.id) waiver_mode
 from public.teams t left join public.roster_spots r on r.team_id=t.id where t.season_id=sid and t.active and (tid is null or t.id=tid) group by t.id
 ) x;
 select coalesce(jsonb_agg((case when staff or q.requested_by=auth.uid() then to_jsonb(q) else to_jsonb(q)-'evidence'-'reason' end)||jsonb_build_object('player_name',public.player_name(q.user_id),'replacement_name',case when q.replacement_id is null then null else public.player_name(q.replacement_id) end) order by q.created_at desc),'[]'::jsonb) into irs from public.uhl_ir_requests q where q.season_id=sid and (tid is null or q.team_id=tid);
 select coalesce(jsonb_agg(to_jsonb(x) order by x.as_of desc),'[]'::jsonb) into snaps from (select sc.*,t.name from public.uhl_game_compliance sc join public.games g on g.id=sc.game_id join public.teams t on t.id=sc.team_id where g.season_id=sid and (tid is null or sc.team_id=tid) order by sc.as_of desc limit 300) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.week),'[]'::jsonb) into weeks from (select g.week,min(g.starts_at) starts_at,max(g.starts_at) ends_at from public.games g where g.season_id=sid and g.kind='regular' and g.week is not null and g.status<>'cancelled' group by g.week)x;
 return jsonb_build_object('enabled',true,'config',c,'roster_max',s.roster_max,'salary_cap',s.salary_cap,'phase',s.phase,'playoff_weeks',coalesce((select jsonb_agg(to_jsonb(y) order by y.starts_at) from (select extract(week from g.starts_at at time zone 'America/New_York')::int week,min(g.starts_at) starts_at from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' group by date_trunc('week',g.starts_at at time zone 'America/New_York'),extract(week from g.starts_at at time zone 'America/New_York')::int)y),'[]'::jsonb),'deadlines',public.uhl_deadlines(sid),'teams',rows,'ir',irs,'snapshots',snaps,'weeks',weeks,'audit',case when staff then coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (select * from public.uhl_compliance_audit where season_id=sid order by created_at desc limit 100)a),'[]') else '[]'::jsonb end);
end $$;
-- Existing management contracts are retained; use staff contract editor before roster lock if necessary.
-- Internal helpers must not be exposed as callable endpoints.
revoke execute on function public.uhl_compliance_config(text),public.uhl_main(text),public.uhl_week_start(text,int),public.uhl_deadlines(text),public.uhl_cap(bigint),public.uhl_lock_season(text),public.uhl_assert_unlocked(text),public.uhl_record_roster(),public.uhl_guard_delete(),public.uhl_assign_management_salary(),public.uhl_conditional_room(bigint,int),public.uhl_waiver_mode(bigint),public.uhl_roster_at(text,timestamptz),public.uhl_game_snapshot(bigint),public.uhl_capture_final() from public,anon,authenticated;
revoke execute on function public.uhl_process_trade(bigint),public.uhl_ir_submit(bigint,uuid,int,int,uuid,text,text),public.uhl_ir_review(bigint,boolean,text),public.uhl_ir_expire(text),public.uhl_override_roster(bigint,uuid,text,text),public.uhl_save_compliance(text,jsonb,int,int),public.uhl_capture_games(text),public.uhl_usage(text,bigint,int),public.uhl_compliance_view(text,bigint) from public,anon,authenticated;
grant execute on function public.uhl_process_trade(bigint),public.uhl_ir_submit(bigint,uuid,int,int,uuid,text,text),public.uhl_ir_review(bigint,boolean,text),public.uhl_ir_expire(text),public.uhl_override_roster(bigint,uuid,text,text),public.uhl_save_compliance(text,jsonb,int,int),public.uhl_capture_games(text),public.uhl_usage(text,bigint,int),public.uhl_compliance_view(text,bigint) to authenticated;

create or replace function public.propose_trade(from_tid bigint, to_tid bigint, give_players uuid[], get_players uuid[], give_picks bigint[], get_picks bigint[], msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare a record; b record; trid bigint; x uuid; y bigint;
begin
  select * into a from public.teams where id = from_tid;
  select * into b from public.teams where id = to_tid;
  if a.id is null or b.id is null or a.season_id <> b.season_id or a.id = b.id then raise exception 'Pick two different teams in the same season'; end if;
  if not (public.is_team_mgmt(from_tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only that team''s management can propose its trades'; end if;
  if public.uhl_main(a.season_id) and ((public.uhl_deadlines(a.season_id)->>'locked')::boolean or now()>=(public.uhl_deadlines(a.season_id)->>'trade_deadline')::timestamptz) then raise exception 'Season trade deadline has passed';end if;
  if coalesce(array_length(give_players, 1), 0) + coalesce(array_length(get_players, 1), 0) + coalesce(array_length(give_picks, 1), 0) + coalesce(array_length(get_picks, 1), 0) = 0 then raise exception 'Add at least one player or pick'; end if;
  if (coalesce(array_length(give_picks, 1), 0) + coalesce(array_length(get_picks, 1), 0)) > 0 and not public.season_setting(a.season_id, 'picks', true) then raise exception 'Draft pick trades are turned off this season'; end if;
  insert into public.trades (season_id, from_team, to_team, note) values (a.season_id, from_tid, to_tid, nullif(msg, '')) returning id into trid;
  foreach x in array coalesce(give_players, '{}') loop
    if not exists (select 1 from public.roster_spots where team_id = from_tid and user_id = x) then raise exception '% isn''t on the % roster', public.player_name(x), a.name; end if;
    insert into public.trade_items (trade_id, from_team, user_id) values (trid, from_tid, x);
  end loop;
  foreach x in array coalesce(get_players, '{}') loop
    if not exists (select 1 from public.roster_spots where team_id = to_tid and user_id = x) then raise exception '% isn''t on the % roster', public.player_name(x), b.name; end if;
    insert into public.trade_items (trade_id, from_team, user_id) values (trid, to_tid, x);
  end loop;
  foreach y in array coalesce(give_picks, '{}') loop
    if not exists (select 1 from public.draft_picks where id = y and team_id = from_tid and user_id is null) then raise exception 'That pick isn''t % to trade', a.name || '''s'; end if;
    insert into public.trade_items (trade_id, from_team, pick_id) values (trid, from_tid, y);
  end loop;
  foreach y in array coalesce(get_picks, '{}') loop
    if not exists (select 1 from public.draft_picks where id = y and team_id = to_tid and user_id is null) then raise exception 'That pick isn''t % to trade', b.name || '''s'; end if;
    insert into public.trade_items (trade_id, from_team, pick_id) values (trid, to_tid, y);
  end loop;
  perform public.notify_team(to_tid, 'trade', 'Trade offer from the ' || a.name, public.trade_summary(trid), 'manager.html#trades');
  return trid;
end $$;
