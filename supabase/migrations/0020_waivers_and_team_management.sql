-- UHL database, part 20: waivers, owners hiring their own GMs and AGMs, and the No Management List.

-- ---------------------------------------------------------------
-- No Management List: players who can't own, GM or AGM. Staff manage it (screen to follow); it's enforced everywhere now.
-- ---------------------------------------------------------------
create table public.no_management (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  reason     text check (char_length(reason) <= 500),
  added_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.no_management to authenticated;
alter table public.no_management enable row level security;
create policy "Staff see the No Management List" on public.no_management for select to authenticated using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
create policy "Leadership manages the No Management List" on public.no_management for insert to authenticated with check (public.is_lead());
create policy "Leadership removes from the No Management List" on public.no_management for delete to authenticated using (public.is_lead());

create function public.can_manage(uid uuid) returns boolean language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from public.bans where user_id = uid) and not exists (select 1 from public.no_management where user_id = uid) $$;

-- Nobody banned or on the list can be offered a role or named to one, by anyone
create function public.guard_mgmt_person() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.bans where user_id = new.user_id) then raise exception 'That player is banned'; end if;
  if exists (select 1 from public.no_management where user_id = new.user_id) then raise exception 'That player is on the No Management List'; end if;
  return new;
end $$;
create trigger offers_guard_person before insert on public.offers for each row execute function public.guard_mgmt_person();
create trigger team_staff_guard_person before insert on public.team_staff for each row execute function public.guard_mgmt_person();

-- ---------------------------------------------------------------
-- Owners hire their own GM and AGM (leadership can offer any role)
-- ---------------------------------------------------------------
create function public.is_team_owner(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.team_staff where team_id = tid and user_id = (select auth.uid()) and role = 'owner') $$;
grant execute on function public.is_team_owner(bigint) to authenticated;

create policy "Owners see their team's offers" on public.offers for select to authenticated using (public.is_team_owner(team_id));

create function public.send_mgmt_offer(tid bigint, uid uuid, what text, msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare t record; oid bigint;
begin
  select * into t from public.teams where id = tid;
  if t.id is null then raise exception 'Team not found'; end if;
  if not (public.is_lead() or (public.is_team_owner(tid) and what in ('gm', 'agm'))) then raise exception 'Only the team owner (for GM or AGM) or leadership can send offers'; end if;
  if what not in ('owner', 'gm', 'agm') then raise exception 'Pick Owner, GM or AGM'; end if;
  if not public.can_manage(uid) then raise exception 'That player can''t be offered a management role'; end if;
  if exists (select 1 from public.team_staff s join public.teams x on x.id = s.team_id where s.user_id = uid and x.season_id = t.season_id) then raise exception 'That player is already on a team''s management this season'; end if;
  if what in ('owner', 'gm') and exists (select 1 from public.team_staff where team_id = tid and role = what) then raise exception 'Your team already has a %. Remove them first', upper(what); end if;
  insert into public.offers (team_id, user_id, role, note) values (tid, uid, what, nullif(msg, '')) returning id into oid;
  return oid;
end $$;

create function public.withdraw_mgmt_offer(oid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare o record;
begin
  select * into o from public.offers where id = oid;
  if o.id is null or o.status <> 'pending' then raise exception 'That offer is no longer open'; end if;
  if not (public.is_lead() or public.is_team_owner(o.team_id) or o.sent_by = (select auth.uid())) then raise exception 'Not your offer'; end if;
  update public.offers set status = 'withdrawn', responded_at = now() where id = oid;
end $$;

-- Owners remove their GM or AGM; a GM or AGM can step down; leadership can remove anyone
create function public.remove_team_staff(sid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare s record;
begin
  select * into s from public.team_staff where id = sid;
  if s.id is null then raise exception 'Not found'; end if;
  if not (public.is_lead() or (public.is_team_owner(s.team_id) and s.role <> 'owner') or (s.user_id = (select auth.uid()) and s.role <> 'owner')) then
    raise exception 'Owners can remove their GM or AGM, and a GM or AGM can step down. Ask leadership for anything else';
  end if;
  delete from public.team_staff where id = sid;
  if s.user_id <> (select auth.uid()) then
    perform public.notify(s.user_id, 'management', 'You''re no longer ' || upper(s.role) || ' of the ' || (select name from public.teams where id = s.team_id), null, 'profile.html#' || s.user_id);
  end if;
end $$;

-- Owners and GMs set their EA club details
create function public.set_team_ea(tid bigint, cname text, cid text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_lead() or exists (select 1 from public.team_staff where team_id = tid and user_id = (select auth.uid()) and role in ('owner', 'gm'))) then raise exception 'Only the owner or GM can change this'; end if;
  update public.teams set ea_club_name = nullif(trim(cname), ''), ea_club_id = nullif(trim(cid), '') where id = tid;
end $$;

-- ---------------------------------------------------------------
-- Waivers
-- ---------------------------------------------------------------
alter table public.roster_spots drop constraint roster_spots_acquired_check;
alter table public.roster_spots add constraint roster_spots_acquired_check check (acquired in ('draft', 'bid', 'signed', 'trade', 'staff', 'waiver'));

create table public.waivers (
  id               bigint generated always as identity primary key,
  season_id        text not null references public.seasons (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  from_team        bigint references public.teams (id) on delete set null,
  contract_amount  integer,
  contract_seasons smallint not null default 1,
  status           text not null default 'on' check (status in ('on', 'claimed', 'cleared', 'cancelled')),
  claimed_by       bigint references public.teams (id) on delete set null,
  placed_at        timestamptz not null default now(),
  expires_at       timestamptz not null,
  processed_at     timestamptz
);
create unique index waivers_one_open on public.waivers (season_id, user_id) where status = 'on';
create table public.waiver_claims (
  id         bigint generated always as identity primary key,
  waiver_id  bigint not null references public.waivers (id) on delete cascade,
  team_id    bigint not null references public.teams (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (waiver_id, team_id)
);
grant select on public.waivers to anon, authenticated;
grant select on public.waiver_claims to authenticated;
alter table public.waivers enable row level security;
alter table public.waiver_claims enable row level security;
create policy "Waivers follow their season" on public.waivers for select to anon, authenticated using (public.season_visible(season_id));
create policy "Claims: the claiming team and staff" on public.waiver_claims for select to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff') or public.is_team_mgmt(team_id));

-- Waiver priority: the order staff set in League settings, then any other teams by name. A successful claim drops a team to the bottom.
create function public.waiver_order(sid text) returns bigint[] language sql stable security definer set search_path = ''
as $$
  select array(
    select t.id from public.teams t
    left join lateral (select ord from jsonb_array_elements_text(coalesce((select settings -> 'waiver_order' from public.seasons where id = sid), '[]'::jsonb)) with ordinality as x(v, ord) where x.v::bigint = t.id) o on true
    where t.season_id = sid order by o.ord nulls last, t.name)
$$;
grant execute on function public.waiver_order(text) to anon, authenticated;

create function public.set_waiver_order(sid text, team_order bigint[]) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  update public.seasons set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('waiver_order', to_jsonb(team_order)) where id = sid;
end $$;

-- Put a rostered player on waivers (used by releases when waivers are on, and by staff)
create function public.place_on_waivers(tid bigint, uid uuid, hrs integer default 24) returns bigint language plpgsql security definer set search_path = ''
as $$
declare r record; tn text; wid bigint;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into r from public.roster_spots where team_id = tid and user_id = uid;
  if r.id is null then raise exception 'That player isn''t on that roster'; end if;
  select name into tn from public.teams where id = tid;
  perform set_config('uhl.bulk', '1', true);
  delete from public.roster_spots where id = r.id;
  perform set_config('uhl.bulk', '', true);
  insert into public.waivers (season_id, user_id, from_team, contract_amount, contract_seasons, expires_at)
    values (r.season_id, uid, tid, r.contract_amount, r.contract_seasons, now() + make_interval(hours => greatest(1, least(coalesce(hrs, 24), 168)))) returning id into wid;
  insert into public.league_log (season_id, subject, kind, detail) values (r.season_id, uid, 'waiver', public.player_name(uid) || ' placed on waivers by ' || tn);
  if not public.season_is_test(r.season_id) then
    perform public.notify(uid, 'waiver', 'You''ve been placed on waivers by the ' || tn, 'Other teams have ' || coalesce(hrs, 24) || ' hours to claim you. If nobody does, you become a free agent.', 'profile.html#' || uid);
  end if;
  perform public.notify_team(t.id, 'waiver', 'On waivers: ' || public.player_name(uid), 'Claim from the Waivers tab before ' || to_char((now() + make_interval(hours => coalesce(hrs, 24))) at time zone 'America/New_York', 'Mon DD at HH12:MI AM') || ' ET.', 'manager.html#waivers')
    from public.teams t where t.season_id = r.season_id and t.id <> tid;
  return wid;
end $$;

create function public.claim_waiver(wid bigint, tid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  select * into w from public.waivers where id = wid;
  if w.id is null or w.status <> 'on' then raise exception 'That player is no longer on waivers'; end if;
  if w.expires_at <= now() then raise exception 'The claim window has closed'; end if;
  if not (public.is_team_mgmt(tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Only that team''s management can claim'; end if;
  if w.from_team = tid then raise exception 'You can''t claim a player you put on waivers'; end if;
  if not exists (select 1 from public.teams where id = tid and season_id = w.season_id) then raise exception 'That team isn''t in this season'; end if;
  insert into public.waiver_claims (waiver_id, team_id) values (wid, tid) on conflict do nothing;
end $$;

create function public.unclaim_waiver(wid bigint, tid bigint) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_team_mgmt(tid) or coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff')) then raise exception 'Not your claim'; end if;
  delete from public.waiver_claims where waiver_id = wid and team_id = tid and exists (select 1 from public.waivers where id = wid and status = 'on');
end $$;

-- Process waivers whose window has closed (or all of them now). Highest priority claiming team with room wins.
create function public.process_waivers(sid text, all_now boolean default false) returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; c record; ord bigint[]; mx smallint; n int; done int := 0; won boolean; tn text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select roster_max into mx from public.seasons where id = sid;
  for w in select * from public.waivers where season_id = sid and status = 'on' and (all_now or expires_at <= now()) order by placed_at loop
    ord := public.waiver_order(sid); won := false;
    for c in select wc.team_id from public.waiver_claims wc where wc.waiver_id = w.id order by array_position(ord, wc.team_id) nulls last, wc.created_at loop
      select count(*) into n from public.roster_spots where team_id = c.team_id and status = 'active';
      if n >= mx then continue; end if;
      if exists (select 1 from public.roster_spots where season_id = sid and user_id = w.user_id) then exit; end if;
      insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons) values (sid, c.team_id, w.user_id, 'active', 'waiver', w.contract_amount, w.contract_seasons);
      update public.waivers set status = 'claimed', claimed_by = c.team_id, processed_at = now() where id = w.id;
      select name into tn from public.teams where id = c.team_id;
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' claimed off waivers by ' || tn);
      perform public.notify_team(c.team_id, 'waiver', 'Waiver claim won: ' || public.player_name(w.user_id), 'They''re on your roster.', 'manager.html#roster');
      perform public.notify_team(x.team_id, 'waiver', 'Waiver claim lost: ' || public.player_name(w.user_id), tn || ' had higher priority.', 'manager.html#waivers') from public.waiver_claims x where x.waiver_id = w.id and x.team_id <> c.team_id;
      -- the claiming team drops to the bottom of the order
      update public.seasons set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('waiver_order', to_jsonb(array_remove(ord, c.team_id) || c.team_id)) where id = sid;
      won := true; done := done + 1; exit;
    end loop;
    if not won then
      update public.waivers set status = 'cleared', processed_at = now() where id = w.id;
      update public.signups set status = 'bidding_eligible' where season_id = sid and user_id = w.user_id and status = 'signed';
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' cleared waivers and is a free agent');
      if not public.season_is_test(sid) then perform public.notify(w.user_id, 'waiver', 'You cleared waivers', 'You''re a free agent now and can be signed in bidding.', 'profile.html#' || w.user_id); end if;
      done := done + 1;
    end if;
  end loop;
  return done;
end $$;

create function public.cancel_waiver(wid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into w from public.waivers where id = wid;
  if w.id is null or w.status <> 'on' then raise exception 'That waiver is closed'; end if;
  update public.waivers set status = 'cancelled', processed_at = now() where id = wid;
  if w.from_team is not null then
    perform set_config('uhl.bulk', '1', true);
    insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons) values (w.season_id, w.from_team, w.user_id, 'active', 'staff', w.contract_amount, w.contract_seasons);
    perform set_config('uhl.bulk', '', true);
  end if;
  insert into public.league_log (season_id, subject, kind, detail) values (w.season_id, w.user_id, 'waiver', 'Waivers cancelled for ' || public.player_name(w.user_id) || ', back with ' || coalesce((select name from public.teams where id = w.from_team), 'their team'));
end $$;

-- Roster log and player notification know about waiver claims
create or replace function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text;
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    if new.acquired not in ('draft', 'bid', 'waiver') and coalesce(current_setting('uhl.bulk', true), '') <> '1' then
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
    if coalesce(current_setting('uhl.bulk', true), '') = '1' then return new; end if;
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster', 'You''re on the ' || tn, case new.acquired when 'draft' then 'Drafted.' when 'bid' then 'Signed in free agent bidding.' when 'trade' then 'Acquired in a trade.' when 'waiver' then 'Claimed off waivers.' else 'Added to the roster.' end, 'profile.html#' || new.user_id);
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

-- Release requests go to waivers when waivers are on (League settings, on by default)
create or replace function public.review_roster_request(rid bigint, approve boolean, why text)
returns text language plpgsql security definer set search_path = ''
as $$
declare q record; label text; sid text; waived boolean := false;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into q from public.roster_requests where id = rid for update;
  if q.id is null or q.status <> 'pending' then raise exception 'This request is no longer open'; end if;
  select season_id into sid from public.teams where id = q.team_id;
  label := case q.kind when 'release' then 'Release' when 'ir' then 'IR' when 'activate' then 'Activation' when 'camp' then 'Move to camp' else 'Request' end;
  if approve then
    if q.kind = 'release' then
      if public.season_setting(sid, 'waivers', true) then perform public.place_on_waivers(q.team_id, q.user_id, 24); waived := true;
      else delete from public.roster_spots where team_id = q.team_id and user_id = q.user_id; end if;
    elsif q.kind = 'ir' then update public.roster_spots set status = 'ir' where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'activate' then update public.roster_spots set status = 'active' where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'camp' then update public.roster_spots set status = 'camp' where team_id = q.team_id and user_id = q.user_id;
    end if;
  end if;
  update public.roster_requests set status = case when approve then 'approved' else 'declined' end, reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(why, '') where id = rid;
  perform public.notify_team(q.team_id, 'roster', label || ' for ' || public.player_name(q.user_id) || case when approve then ' approved' else ' declined' end, coalesce(nullif(why, ''), case when waived then 'They''re on waivers for 24 hours.' end), 'manager.html#roster');
  return case when approve then (case when waived then 'waived' else 'approved' end) else 'declined' end;
end $$;

-- Waiver moves show in the public transactions feed and on player timelines
create or replace function public.transactions_feed(sid text, lim integer default 200)
returns table (at timestamptz, kind text, detail text, subject uuid)
language sql stable security definer set search_path = ''
as $$
  select g.created_at, g.kind, g.detail, g.subject from public.league_log g join public.seasons s on s.id = g.season_id
  where g.season_id = sid and s.published and (not s.is_test or public.my_staff_role() is not null)
    and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid', 'waiver')
  order by g.created_at desc limit least(lim, 500)
$$;

create or replace function public.player_timeline(uid uuid)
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
    where g.subject = uid and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid', 'waiver') and coalesce(se.published, false) and not coalesce(se.is_test, false)
  union all
  select d.created_at, 'DISCIPLINE', initcap(replace(d.kind, '_', ' ')) ||
      case when d.games is not null then ' (' || d.games || ' games)' else '' end, d.reason, se.name
    from public.discipline d left join public.seasons se on se.id = d.season_id where d.user_id = uid and d.is_public and not coalesce(se.is_test, false)
  order by 1 desc
$$;

revoke execute on function public.send_mgmt_offer(bigint, uuid, text, text), public.withdraw_mgmt_offer(bigint), public.remove_team_staff(bigint), public.set_team_ea(bigint, text, text),
  public.set_waiver_order(text, bigint[]), public.place_on_waivers(bigint, uuid, integer), public.claim_waiver(bigint, bigint), public.unclaim_waiver(bigint, bigint),
  public.process_waivers(text, boolean), public.cancel_waiver(bigint) from public, anon;
grant execute on function public.send_mgmt_offer(bigint, uuid, text, text), public.withdraw_mgmt_offer(bigint), public.remove_team_staff(bigint), public.set_team_ea(bigint, text, text),
  public.set_waiver_order(text, bigint[]), public.place_on_waivers(bigint, uuid, integer), public.claim_waiver(bigint, bigint), public.unclaim_waiver(bigint, bigint),
  public.process_waivers(text, boolean), public.cancel_waiver(bigint) to authenticated;
