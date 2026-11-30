-- UHL database, part 18: the draft, free agent bidding, trades and roster requests from team management.
-- Every change goes through a checked function: managers can only act for their own team; staff can act for anyone.

-- ---------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------
create function public.is_team_mgmt(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.team_staff where team_id = tid and user_id = (select auth.uid())) $$;
grant execute on function public.is_team_mgmt(bigint) to authenticated;

create function public.is_lead() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish') $$;
grant execute on function public.is_lead() to authenticated;

create function public.season_visible(sid text) returns boolean language sql stable security definer set search_path = ''
as $$ select public.season_public(sid) or public.my_staff_role() is not null
          or exists (select 1 from public.team_staff s join public.teams t on t.id = s.team_id where t.season_id = sid and s.user_id = (select auth.uid())) $$;
grant execute on function public.season_visible(text) to anon, authenticated;

create function public.season_setting(sid text, k text, dflt boolean) returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select (settings ->> k)::boolean from public.seasons where id = sid), dflt) $$;

create function public.player_name(uid uuid) returns text language sql stable security definer set search_path = ''
as $$ select coalesce((select coalesce(gamertag, discord_name) from public.profiles where id = uid), 'Player') $$;

create function public.notify_team(tid bigint, k text, t text, b text, l text) returns void language sql security definer set search_path = ''
as $$ insert into public.notifications (user_id, kind, title, body, link) select user_id, k, t, b, l from public.team_staff where team_id = tid $$;
revoke execute on function public.notify_team(bigint, text, text, text, text) from public, anon, authenticated;

-- Can this player be drafted or bid on in this season? Test seasons let staff use anyone who isn't banned.
create function public.player_available(sid text, uid uuid, want text) returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.bans where user_id = uid)
     and not exists (select 1 from public.roster_spots where season_id = sid and user_id = uid)
     and (exists (select 1 from public.seasons where id = sid and is_test)
          or exists (select 1 from public.signups where season_id = sid and user_id = uid and status = want))
$$;

-- Bulk moves (trades) skip the one-at-a-time roster max check; the trade checks the final rosters instead
create or replace function public.guard_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; mx smallint; n int;
begin
  select season_id into t from public.teams where id = new.team_id;
  if t.season_id is distinct from new.season_id then raise exception 'That team is not in this season'; end if;
  if exists (select 1 from public.bans where user_id = new.user_id) then raise exception 'That player is banned'; end if;
  if new.status = 'active' and coalesce(current_setting('uhl.bulk', true), '') <> '1' then
    select roster_max into mx from public.seasons where id = new.season_id;
    select count(*) into n from public.roster_spots where team_id = new.team_id and status = 'active' and id is distinct from new.id;
    if n >= mx then raise exception 'That team already has % active players (the max)', mx; end if;
  end if;
  return new;
end $$;

-- Draft, bid and trade moves write their own log lines, so the roster log stays quiet for them
create or replace function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text;
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    if new.acquired not in ('draft', 'bid') then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' added to ' || tn || ' (' || new.acquired || ')');
    end if;
    update public.signups set status = 'signed' where user_id = new.user_id and season_id = new.season_id;
  elsif tg_op = 'DELETE' then
    if coalesce(current_setting('uhl.bulk', true), '') = '1' then return r; end if;
    if tn is not null then
      insert into public.league_log (season_id, subject, kind, detail) values (old.season_id, old.user_id, 'roster', who || ' released by ' || tn);
    end if;
    update public.signups set status = 'bidding_eligible' where user_id = old.user_id and season_id = old.season_id and status = 'signed';
  else
    if new.team_id <> old.team_id and coalesce(current_setting('uhl.bulk', true), '') <> '1' then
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

create or replace function public.notify_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare tn text;
begin
  if public.season_is_test(coalesce(new.season_id, old.season_id)) then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster', 'You''re on the ' || tn, case new.acquired when 'draft' then 'Drafted.' when 'bid' then 'Signed in free agent bidding.' when 'trade' then 'Acquired in a trade.' else 'Added to the roster.' end, 'profile.html#' || new.user_id);
  elsif tg_op = 'DELETE' then
    if coalesce(current_setting('uhl.bulk', true), '') = '1' then return old; end if;
    select name into tn from public.teams where id = old.team_id;
    if tn is not null then perform public.notify(old.user_id, 'roster', 'Released by the ' || tn, 'You''re back in the free agent pool.', 'profile.html#' || old.user_id); end if;
  elsif new.team_id <> old.team_id then
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster', case when coalesce(current_setting('uhl.bulk', true), '') = '1' then 'You''ve been traded to the ' else 'You''ve moved to the ' end || tn, null, 'profile.html#' || new.user_id);
  end if;
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------
-- Draft
-- ---------------------------------------------------------------
create table public.drafts (
  id              bigint generated always as identity primary key,
  season_id       text not null references public.seasons (id) on delete cascade,
  name            text not null default 'Entry draft' check (char_length(name) between 2 and 60),
  status          text not null default 'setup' check (status in ('setup', 'live', 'paused', 'done')),
  rounds          smallint not null default 12 check (rounds between 1 and 30),
  snake           boolean not null default false,
  current_overall integer,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create table public.draft_picks (
  id               bigint generated always as identity primary key,
  draft_id         bigint not null references public.drafts (id) on delete cascade,
  overall          integer not null,
  round            smallint not null,
  pick             smallint not null,
  team_id          bigint not null references public.teams (id) on delete cascade,
  original_team_id bigint references public.teams (id) on delete set null,
  user_id          uuid references public.profiles (id) on delete set null,
  picked_at        timestamptz,
  picked_by        uuid references public.profiles (id) on delete set null,
  unique (draft_id, overall)
);
create unique index draft_picks_player on public.draft_picks (draft_id, user_id) where user_id is not null;

grant select on public.drafts, public.draft_picks to anon, authenticated;
alter table public.drafts enable row level security;
alter table public.draft_picks enable row level security;
create policy "Drafts follow their season" on public.drafts for select to anon, authenticated using (public.season_visible(season_id));
create policy "Picks follow their draft" on public.draft_picks for select to anon, authenticated
  using (exists (select 1 from public.drafts d where d.id = draft_id and public.season_visible(d.season_id)));

-- Leadership sets the order: team ids in first round order, how many rounds, and snake or straight
create function public.draft_setup(sid text, team_order bigint[], nrounds integer, is_snake boolean, dname text default 'Entry draft')
returns bigint language plpgsql security definer set search_path = ''
as $$
declare did bigint; r int; i int; n int; ov int := 0; ord bigint[];
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  n := coalesce(array_length(team_order, 1), 0);
  if n < 2 then raise exception 'Pick at least two teams for the draft order'; end if;
  if (select count(distinct x) from unnest(team_order) x) <> n then raise exception 'A team is in the order twice'; end if;
  if exists (select 1 from unnest(team_order) x where not exists (select 1 from public.teams t where t.id = x and t.season_id = sid)) then raise exception 'Every team in the order must be in this season'; end if;
  select id into did from public.drafts where season_id = sid order by id desc limit 1;
  if did is not null and exists (select 1 from public.draft_picks where draft_id = did and user_id is not null) then
    raise exception 'Picks have already been made. Undo them first, or finish this draft';
  end if;
  if did is null then
    insert into public.drafts (season_id, name, rounds, snake) values (sid, coalesce(dname, 'Entry draft'), nrounds, is_snake) returning id into did;
  else
    update public.drafts set name = coalesce(dname, name), rounds = nrounds, snake = is_snake, status = 'setup', current_overall = null, updated_at = now() where id = did;
    delete from public.draft_picks where draft_id = did;
  end if;
  for r in 1..nrounds loop
    ord := case when is_snake and r % 2 = 0 then array(select team_order[k] from generate_subscripts(team_order, 1) k order by k desc) else team_order end;
    for i in 1..n loop
      ov := ov + 1;
      insert into public.draft_picks (draft_id, overall, round, pick, team_id, original_team_id) values (did, ov, r, i, ord[i], ord[i]);
    end loop;
  end loop;
  return did;
end $$;

create function public.draft_next(did bigint, after_overall integer) returns integer language sql stable security definer set search_path = ''
as $$ select coalesce((select min(overall) from public.draft_picks where draft_id = did and user_id is null and overall > after_overall),
                      (select min(overall) from public.draft_picks where draft_id = did and user_id is null)) $$;

create function public.draft_control(did bigint, act text)
returns text language plpgsql security definer set search_path = ''
as $$
declare d record; lp record; nxt int;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into d from public.drafts where id = did for update;
  if d.id is null then raise exception 'Draft not found'; end if;
  if act in ('start', 'resume') then
    if d.status = 'done' then raise exception 'This draft is finished'; end if;
    nxt := coalesce(d.current_overall, public.draft_next(did, 0));
    if nxt is null then update public.drafts set status = 'done', current_overall = null, updated_at = now() where id = did; return 'done'; end if;
    update public.drafts set status = 'live', current_overall = nxt, updated_at = now() where id = did;
    if act = 'start' and d.status = 'setup' then
      insert into public.league_log (season_id, kind, detail) values (d.season_id, 'draft', d.name || ' is live');
    end if;
    return 'live';
  elsif act = 'pause' then
    update public.drafts set status = 'paused', updated_at = now() where id = did and status = 'live'; return 'paused';
  elsif act = 'skip' then
    if d.current_overall is null then raise exception 'No pick is on the clock'; end if;
    nxt := (select min(overall) from public.draft_picks where draft_id = did and user_id is null and overall > d.current_overall);
    if nxt is null then raise exception 'That''s the last open pick'; end if;
    update public.drafts set current_overall = nxt, updated_at = now() where id = did; return 'skipped';
  elsif act = 'undo' then
    select * into lp from public.draft_picks where draft_id = did and user_id is not null order by picked_at desc, overall desc limit 1;
    if lp.id is null then raise exception 'No picks to undo'; end if;
    perform set_config('uhl.bulk', '1', true);
    delete from public.roster_spots where season_id = d.season_id and user_id = lp.user_id and acquired = 'draft';
    perform set_config('uhl.bulk', '', true);
    update public.signups set status = 'draft_eligible' where season_id = d.season_id and user_id = lp.user_id and status in ('signed', 'bidding_eligible');
    insert into public.league_log (season_id, subject, kind, detail) values (d.season_id, lp.user_id, 'draft', 'Pick ' || lp.overall || ' undone: ' || public.player_name(lp.user_id) || ' back in the pool');
    update public.draft_picks set user_id = null, picked_at = null, picked_by = null where id = lp.id;
    update public.drafts set current_overall = lp.overall, status = case when status = 'done' then 'paused' else status end, updated_at = now() where id = did;
    return 'undone';
  elsif act = 'finish' then
    update public.drafts set status = 'done', current_overall = null, updated_at = now() where id = did;
    insert into public.league_log (season_id, kind, detail) values (d.season_id, 'draft', d.name || ' is complete');
    return 'done';
  end if;
  raise exception 'Unknown action';
end $$;

-- Make a pick: management of the team on the clock, or staff for any open pick
create function public.draft_pick(pid bigint, uid uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare p record; d record; tn text; mx smallint; n int; is_staff boolean; nxt int;
begin
  select * into p from public.draft_picks where id = pid for update;
  if p.id is null then raise exception 'Pick not found'; end if;
  select * into d from public.drafts where id = p.draft_id for update;
  is_staff := coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff');
  if not is_staff and not public.is_team_mgmt(p.team_id) then raise exception 'Only that team''s management can make this pick'; end if;
  if d.status <> 'live' and not is_staff then raise exception 'The draft isn''t live right now'; end if;
  if d.status = 'done' then raise exception 'This draft is finished'; end if;
  if p.user_id is not null then raise exception 'That pick has already been made'; end if;
  if not is_staff and p.overall is distinct from d.current_overall then raise exception 'You''re not on the clock yet'; end if;
  if not public.player_available(d.season_id, uid, 'draft_eligible') then raise exception 'That player isn''t available in the draft'; end if;
  select name into tn from public.teams where id = p.team_id;
  select roster_max into mx from public.seasons where id = d.season_id;
  select count(*) into n from public.roster_spots where team_id = p.team_id and status = 'active';
  insert into public.roster_spots (season_id, team_id, user_id, status, acquired) values (d.season_id, p.team_id, uid, case when n >= mx then 'camp' else 'active' end, 'draft');
  update public.draft_picks set user_id = uid, picked_at = now(), picked_by = (select auth.uid()) where id = pid;
  insert into public.league_log (season_id, subject, kind, detail) values (d.season_id, uid, 'draft',
    public.player_name(uid) || ' drafted by ' || tn || ', round ' || p.round || ' pick ' || p.pick || ' (' || p.overall || ' overall)');
  if p.overall = d.current_overall then
    nxt := public.draft_next(d.id, p.overall);
    if nxt is null then update public.drafts set status = 'done', current_overall = null, updated_at = now() where id = d.id;
    else update public.drafts set current_overall = nxt, updated_at = now() where id = d.id;
      perform public.notify_team((select team_id from public.draft_picks where draft_id = d.id and overall = nxt), 'draft', 'You''re on the clock', 'Pick ' || nxt || ' overall in the ' || d.name || '.', 'manager.html#draft');
    end if;
  end if;
  return 'picked';
end $$;

-- Who can still be drafted
create function public.draft_pool(did bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.gamertag, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, s.nights
  from public.drafts d
  join public.seasons se on se.id = d.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = d.season_id and s.user_id = p.id
  where d.id = did and public.season_visible(d.season_id)
    and (s.status = 'draft_eligible' or (se.is_test and p.gamertag is not null))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = d.season_id and r.user_id = p.id)
  order by p.gamertag limit 500
$$;

-- ---------------------------------------------------------------
-- Free agent bidding
-- ---------------------------------------------------------------
create table public.bid_windows (
  id            bigint generated always as identity primary key,
  season_id     text not null references public.seasons (id) on delete cascade,
  name          text not null default 'Free agent bidding' check (char_length(name) between 2 and 60),
  status        text not null default 'open' check (status in ('open', 'closed', 'processed')),
  min_bid       integer not null default 500000 check (min_bid >= 0),
  closes_at     timestamptz,
  created_at    timestamptz not null default now(),
  processed_at  timestamptz
);
create table public.bids (
  id          bigint generated always as identity primary key,
  window_id   bigint not null references public.bid_windows (id) on delete cascade,
  team_id     bigint not null references public.teams (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  amount      integer not null check (amount > 0),
  seasons     smallint not null default 1 check (seasons between 1 and 5),
  status      text not null default 'active' check (status in ('active', 'won', 'lost', 'withdrawn')),
  placed_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index bids_one_active on public.bids (window_id, team_id, user_id) where status = 'active';

grant select on public.bid_windows, public.bids to authenticated;
grant select on public.bid_windows to anon;
alter table public.bid_windows enable row level security;
alter table public.bids enable row level security;
create policy "Bid windows follow their season" on public.bid_windows for select to anon, authenticated using (public.season_visible(season_id));
create policy "Bids are private to the team and staff" on public.bids for select to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff') or public.is_team_mgmt(team_id));

create function public.open_bid_window(sid text, wname text, minimum integer, closes timestamptz)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare wid bigint;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  if exists (select 1 from public.bid_windows where season_id = sid and status = 'open') then raise exception 'A bidding window is already open for this season'; end if;
  insert into public.bid_windows (season_id, name, min_bid, closes_at) values (sid, coalesce(nullif(wname, ''), 'Free agent bidding'), coalesce(minimum, 0), closes) returning id into wid;
  insert into public.league_log (season_id, kind, detail) values (sid, 'bid', coalesce(nullif(wname, ''), 'Free agent bidding') || ' is open');
  perform public.notify_team(t.id, 'bid', 'Bidding is open', coalesce(nullif(wname, ''), 'Free agent bidding') || case when closes is not null then ', closes ' || to_char(closes at time zone 'America/New_York', 'Mon DD at HH12:MI AM') || ' ET' else '' end, 'manager.html#bids')
    from public.teams t where t.season_id = sid;
  return wid;
end $$;

create function public.place_bid(wid bigint, tid bigint, uid uuid, amt integer, nseasons smallint default 1)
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
  if s.salary_cap is not null then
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

create function public.withdraw_bid(bid bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare b record;
begin
  select * into b from public.bids where id = bid;
  if b.id is null then raise exception 'Bid not found'; end if;
  if not (public.is_team_mgmt(b.team_id) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Not your bid'; end if;
  if not exists (select 1 from public.bid_windows where id = b.window_id and status = 'open') then raise exception 'This bidding window is closed'; end if;
  update public.bids set status = 'withdrawn', updated_at = now() where id = bid and status = 'active';
end $$;

create function public.close_bid_window(wid bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  update public.bid_windows set status = 'closed' where id = wid and status = 'open';
end $$;

-- Highest bid wins (earliest bid breaks a tie). If the top team has no room, the next highest bid gets the player.
create function public.process_bids(wid bigint)
returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; pl record; b record; mx smallint; n int; signed int := 0; won boolean; tn text;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into w from public.bid_windows where id = wid for update;
  if w.id is null or w.status = 'processed' then raise exception 'Already processed'; end if;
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
      if n >= mx then
        update public.bids set status = 'lost', updated_at = now() where id = b.id;
        perform public.notify_team(b.team_id, 'bid', 'Bid lost: ' || public.player_name(b.user_id), 'Your roster was full when bids were processed.', 'manager.html#bids');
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

-- ---------------------------------------------------------------
-- Trades
-- ---------------------------------------------------------------
create table public.trades (
  id           bigint generated always as identity primary key,
  season_id    text not null references public.seasons (id) on delete cascade,
  from_team    bigint not null references public.teams (id) on delete cascade,
  to_team      bigint not null references public.teams (id) on delete cascade,
  status       text not null default 'proposed' check (status in ('proposed', 'accepted', 'completed', 'declined', 'cancelled', 'vetoed')),
  note         text check (char_length(note) <= 500),
  review_note  text check (char_length(review_note) <= 500),
  proposed_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  reviewed_at  timestamptz
);
create table public.trade_items (
  id         bigint generated always as identity primary key,
  trade_id   bigint not null references public.trades (id) on delete cascade,
  from_team  bigint not null references public.teams (id) on delete cascade,
  user_id    uuid references public.profiles (id) on delete cascade,
  pick_id    bigint references public.draft_picks (id) on delete cascade,
  check ((user_id is null) <> (pick_id is null))
);

grant select on public.trades, public.trade_items to anon, authenticated;
alter table public.trades enable row level security;
alter table public.trade_items enable row level security;
create policy "Trades: the two teams and staff; completed trades are public" on public.trades for select to anon, authenticated
  using (public.my_staff_role() is not null or public.is_team_mgmt(from_team) or public.is_team_mgmt(to_team) or (status = 'completed' and public.season_visible(season_id)));
create policy "Trade items follow their trade" on public.trade_items for select to anon, authenticated
  using (exists (select 1 from public.trades t where t.id = trade_id));

create function public.trade_summary(trid bigint) returns text language sql stable security definer set search_path = ''
as $$
  select string_agg(case when i.user_id is not null then public.player_name(i.user_id)
                         else 'Round ' || p.round || ' pick' || ' (' || p.overall || ' overall)' end, ', ' order by i.id)
  from public.trade_items i left join public.draft_picks p on p.id = i.pick_id where i.trade_id = trid
$$;

create function public.propose_trade(from_tid bigint, to_tid bigint, give_players uuid[], get_players uuid[], give_picks bigint[], get_picks bigint[], msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare a record; b record; trid bigint; x uuid; y bigint;
begin
  select * into a from public.teams where id = from_tid;
  select * into b from public.teams where id = to_tid;
  if a.id is null or b.id is null or a.season_id <> b.season_id or a.id = b.id then raise exception 'Pick two different teams in the same season'; end if;
  if not (public.is_team_mgmt(from_tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only that team''s management can propose its trades'; end if;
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

create function public.execute_trade(trid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare t record; i record; other bigint; mx smallint; tname text; oname text; bad text;
begin
  select * into t from public.trades where id = trid for update;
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
  if bad is not null then raise exception 'This trade would put % over the % player roster max. Move someone to camp or IR first', bad, mx; end if;
  perform set_config('uhl.bulk', '', true);
  update public.trades set status = 'completed' where id = trid;
  perform public.notify_team(t.from_team, 'trade', 'Trade completed', public.trade_summary(trid), 'manager.html#trades');
  perform public.notify_team(t.to_team, 'trade', 'Trade completed', public.trade_summary(trid), 'manager.html#trades');
end $$;
revoke execute on function public.execute_trade(bigint) from public, anon, authenticated;

create function public.respond_trade(trid bigint, accept boolean)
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
  perform public.execute_trade(trid);
  return 'completed';
end $$;

create function public.review_trade(trid bigint, approve boolean, why text)
returns text language plpgsql security definer set search_path = ''
as $$
declare t record;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into t from public.trades where id = trid for update;
  if t.status <> 'accepted' then raise exception 'Only accepted trades wait for review'; end if;
  update public.trades set reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(why, '') where id = trid;
  if not approve then
    update public.trades set status = 'vetoed' where id = trid;
    perform public.notify_team(t.from_team, 'trade', 'Trade not approved by staff', coalesce(nullif(why, ''), public.trade_summary(trid)), 'manager.html#trades');
    perform public.notify_team(t.to_team, 'trade', 'Trade not approved by staff', coalesce(nullif(why, ''), public.trade_summary(trid)), 'manager.html#trades');
    return 'vetoed';
  end if;
  perform public.execute_trade(trid);
  return 'completed';
end $$;

create function public.cancel_trade(trid bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare t record;
begin
  select * into t from public.trades where id = trid for update;
  if not (public.is_team_mgmt(t.from_team) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only the proposing team can cancel'; end if;
  if t.status not in ('proposed', 'accepted') then raise exception 'This trade is no longer open'; end if;
  update public.trades set status = 'cancelled' where id = trid;
  perform public.notify_team(t.to_team, 'trade', 'Trade offer withdrawn by the ' || (select name from public.teams where id = t.from_team), public.trade_summary(trid), 'manager.html#trades');
end $$;

-- ---------------------------------------------------------------
-- Roster requests (release, IR, activate, camp) from team management, decided by staff
-- ---------------------------------------------------------------
create table public.roster_requests (
  id           bigint generated always as identity primary key,
  team_id      bigint not null references public.teams (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('release', 'ir', 'activate', 'camp', 'other')),
  note         text check (char_length(note) <= 500),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  requested_by uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_by  uuid references public.profiles (id) on delete set null,
  review_note  text check (char_length(review_note) <= 500),
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz
);
grant select on public.roster_requests to authenticated;
alter table public.roster_requests enable row level security;
create policy "Roster requests: the team and staff" on public.roster_requests for select to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff') or public.is_team_mgmt(team_id));

create function public.request_roster_move(tid bigint, uid uuid, what text, msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare rid bigint;
begin
  if not public.is_team_mgmt(tid) then raise exception 'Only that team''s management can send requests'; end if;
  if not exists (select 1 from public.roster_spots where team_id = tid and user_id = uid) then raise exception 'That player isn''t on your roster'; end if;
  if exists (select 1 from public.roster_requests where team_id = tid and user_id = uid and status = 'pending') then raise exception 'There''s already a request waiting for that player'; end if;
  insert into public.roster_requests (team_id, user_id, kind, note) values (tid, uid, what, nullif(msg, '')) returning id into rid;
  return rid;
end $$;

create function public.review_roster_request(rid bigint, approve boolean, why text)
returns text language plpgsql security definer set search_path = ''
as $$
declare q record; label text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into q from public.roster_requests where id = rid for update;
  if q.id is null or q.status <> 'pending' then raise exception 'This request is no longer open'; end if;
  label := case q.kind when 'release' then 'Release' when 'ir' then 'IR' when 'activate' then 'Activation' when 'camp' then 'Move to camp' else 'Request' end;
  if approve then
    if q.kind = 'release' then delete from public.roster_spots where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'ir' then update public.roster_spots set status = 'ir' where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'activate' then update public.roster_spots set status = 'active' where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'camp' then update public.roster_spots set status = 'camp' where team_id = q.team_id and user_id = q.user_id;
    end if;
  end if;
  update public.roster_requests set status = case when approve then 'approved' else 'declined' end, reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(why, '') where id = rid;
  perform public.notify_team(q.team_id, 'roster', label || ' for ' || public.player_name(q.user_id) || case when approve then ' approved' else ' declined' end, nullif(why, ''), 'manager.html#roster');
  return case when approve then 'approved' else 'declined' end;
end $$;

create function public.cancel_roster_request(rid bigint) returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.roster_requests set status = 'cancelled' where id = rid and status = 'pending' and public.is_team_mgmt(team_id);
end $$;

-- Functions are for signed in people only
revoke execute on function public.draft_setup(text, bigint[], integer, boolean, text), public.draft_control(bigint, text), public.draft_pick(bigint, uuid),
  public.open_bid_window(text, text, integer, timestamptz), public.place_bid(bigint, bigint, uuid, integer, smallint), public.withdraw_bid(bigint), public.close_bid_window(bigint), public.process_bids(bigint),
  public.propose_trade(bigint, bigint, uuid[], uuid[], bigint[], bigint[], text), public.respond_trade(bigint, boolean), public.review_trade(bigint, boolean, text), public.cancel_trade(bigint),
  public.request_roster_move(bigint, uuid, text, text), public.review_roster_request(bigint, boolean, text), public.cancel_roster_request(bigint) from public, anon;
grant execute on function public.draft_setup(text, bigint[], integer, boolean, text), public.draft_control(bigint, text), public.draft_pick(bigint, uuid),
  public.open_bid_window(text, text, integer, timestamptz), public.place_bid(bigint, bigint, uuid, integer, smallint), public.withdraw_bid(bigint), public.close_bid_window(bigint), public.process_bids(bigint),
  public.propose_trade(bigint, bigint, uuid[], uuid[], bigint[], bigint[], text), public.respond_trade(bigint, boolean), public.review_trade(bigint, boolean, text), public.cancel_trade(bigint),
  public.request_roster_move(bigint, uuid, text, text), public.review_roster_request(bigint, boolean, text), public.cancel_roster_request(bigint) to authenticated;
grant execute on function public.draft_pool(bigint), public.trade_summary(bigint) to anon, authenticated;

-- My teams: for the manager panel
create function public.my_teams()
returns table (team_id bigint, team_name text, abbr text, role text, season_id text, season_name text, is_test boolean)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.abbr, s.role, se.id, se.name, se.is_test
  from public.team_staff s join public.teams t on t.id = s.team_id join public.seasons se on se.id = t.season_id
  where s.user_id = (select auth.uid()) order by se.created_at desc, t.name
$$;
grant execute on function public.my_teams() to authenticated;

-- Who can be bid on in a window
create function public.bid_pool(wid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.gamertag, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, s.nights
  from public.bid_windows w
  join public.seasons se on se.id = w.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = w.season_id and s.user_id = p.id
  where w.id = wid and public.season_visible(w.season_id)
    and (s.status = 'bidding_eligible' or (se.is_test and p.gamertag is not null))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = w.season_id and r.user_id = p.id)
  order by p.gamertag limit 500
$$;
grant execute on function public.bid_pool(bigint) to authenticated;

-- Team management can always see their own season, its teams, management and rosters, even before it's published
drop policy "Seasons are public, test seasons are staff only" on public.seasons;
create policy "Seasons: public, test seasons for staff and their teams" on public.seasons for select to anon, authenticated
  using (not is_test or public.my_staff_role() is not null
         or exists (select 1 from public.team_staff s join public.teams t on t.id = s.team_id where t.season_id = seasons.id and s.user_id = (select auth.uid())));
drop policy "Teams are public once published, staff see all" on public.teams;
create policy "Teams follow their season" on public.teams for select to anon, authenticated using (public.season_visible(season_id));
drop policy "Management is public once published, staff see all" on public.team_staff;
create policy "Management follows its season" on public.team_staff for select to anon, authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.teams t where t.id = team_id and public.season_visible(t.season_id)));
drop policy "Rosters are public once published, staff see all" on public.roster_spots;
create policy "Rosters follow their season" on public.roster_spots for select to anon, authenticated using (public.season_visible(season_id));
