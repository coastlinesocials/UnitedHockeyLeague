-- UHL database, part 21: waivers are the road from the roster to training camp.
-- Moving an active or IR player down to camp puts them on waivers first. Claimed: they join the claiming team.
-- Unclaimed: they land in their own team's training camp. Releases only happen from camp and go straight to free agency.

alter table public.roster_spots drop constraint roster_spots_status_check;
alter table public.roster_spots add constraint roster_spots_status_check check (status in ('active', 'ir', 'camp', 'waivers'));
alter table public.waivers add column prev_status text;

-- Roster log: waiver steps write their own lines
create or replace function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text; quiet boolean := coalesce(current_setting('uhl.bulk', true), '') = '1';
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    if new.acquired not in ('draft', 'bid', 'waiver') and not quiet then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' added to ' || tn || ' (' || new.acquired || ')');
    end if;
    update public.signups set status = 'signed' where user_id = new.user_id and season_id = new.season_id;
  elsif tg_op = 'DELETE' then
    if quiet then return r; end if;
    if tn is not null then
      insert into public.league_log (season_id, subject, kind, detail) values (old.season_id, old.user_id, 'roster', who || ' released by ' || tn || ', now a free agent');
    end if;
    update public.signups set status = 'bidding_eligible' where user_id = old.user_id and season_id = old.season_id and status = 'signed';
  else
    if new.team_id <> old.team_id and not quiet then
      select name into tn2 from public.teams where id = old.team_id;
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' moved from ' || coalesce(tn2, 'a removed team') || ' to ' || tn);
    end if;
    if new.status <> old.status and not quiet then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' (' || tn || ') ' || case new.status when 'ir' then 'placed on IR' when 'camp' then 'moved to training camp' when 'waivers' then 'placed on waivers' else 'activated' end);
    end if;
    if new.contract_amount is distinct from old.contract_amount or new.contract_seasons <> old.contract_seasons then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'contract', who || ' (' || tn || ') contract now ' || coalesce('$' || to_char(new.contract_amount, 'FM999,999,999'), 'unset') || ' for ' || new.contract_seasons || ' season' || case when new.contract_seasons > 1 then 's' else '' end);
    end if;
  end if;
  return r;
end $$;

-- Player notifications know about waiver claims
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
    if tn is not null then perform public.notify(old.user_id, 'roster', 'Released by the ' || tn, 'You''re a free agent and can be signed in bidding.', 'profile.html#' || old.user_id); end if;
  elsif new.team_id <> old.team_id then
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster',
      case when coalesce(current_setting('uhl.waiver', true), '') = '1' then 'Claimed off waivers by the '
           when coalesce(current_setting('uhl.bulk', true), '') = '1' then 'You''ve been traded to the ' else 'You''ve moved to the ' end || tn, null, 'profile.html#' || new.user_id);
  end if;
  return coalesce(new, old);
end $$;

-- Put an active or IR player on waivers. They stay listed on their team, marked as on waivers, until it's settled.
create or replace function public.place_on_waivers(tid bigint, uid uuid, hrs integer default 24) returns bigint language plpgsql security definer set search_path = ''
as $$
declare r record; tn text; wid bigint; h integer := greatest(1, least(coalesce(hrs, 24), 168));
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into r from public.roster_spots where team_id = tid and user_id = uid;
  if r.id is null then raise exception 'That player isn''t on that roster'; end if;
  if r.status = 'waivers' then raise exception 'Already on waivers'; end if;
  if r.status = 'camp' then raise exception 'That player is already in training camp'; end if;
  select name into tn from public.teams where id = tid;
  perform set_config('uhl.bulk', '1', true);
  update public.roster_spots set status = 'waivers' where id = r.id;
  perform set_config('uhl.bulk', '', true);
  insert into public.waivers (season_id, user_id, from_team, contract_amount, contract_seasons, prev_status, expires_at)
    values (r.season_id, uid, tid, r.contract_amount, r.contract_seasons, r.status, now() + make_interval(hours => h)) returning id into wid;
  insert into public.league_log (season_id, subject, kind, detail) values (r.season_id, uid, 'waiver', public.player_name(uid) || ' placed on waivers by ' || tn || ' on the way to training camp');
  if not public.season_is_test(r.season_id) then
    perform public.notify(uid, 'waiver', 'You''re on waivers', 'The ' || tn || ' are moving you to training camp. Other teams have ' || h || ' hours to claim you first.', 'profile.html#' || uid);
  end if;
  perform public.notify_team(t.id, 'waiver', 'On waivers: ' || public.player_name(uid), 'Claim from the Waivers tab before ' || to_char((now() + make_interval(hours => h)) at time zone 'America/New_York', 'Mon DD at HH12:MI AM') || ' ET.', 'manager.html#waivers')
    from public.teams t where t.season_id = r.season_id and t.id <> tid;
  return wid;
end $$;

-- Claimed: the player joins the claiming team's active roster. Unclaimed: they go to their own team's training camp.
create or replace function public.process_waivers(sid text, all_now boolean default false) returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; c record; ord bigint[]; mx smallint; n int; done int := 0; won boolean; tn text; fn text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select roster_max into mx from public.seasons where id = sid;
  for w in select * from public.waivers where season_id = sid and status = 'on' and (all_now or expires_at <= now()) order by placed_at loop
    ord := public.waiver_order(sid); won := false;
    select name into fn from public.teams where id = w.from_team;
    for c in select wc.team_id from public.waiver_claims wc where wc.waiver_id = w.id order by array_position(ord, wc.team_id) nulls last, wc.created_at loop
      select count(*) into n from public.roster_spots where team_id = c.team_id and status = 'active';
      if n >= mx then continue; end if;
      select name into tn from public.teams where id = c.team_id;
      perform set_config('uhl.bulk', '1', true); perform set_config('uhl.waiver', '1', true);
      update public.roster_spots set team_id = c.team_id, status = 'active', acquired = 'waiver' where season_id = sid and user_id = w.user_id;
      if not found then
        insert into public.roster_spots (season_id, team_id, user_id, status, acquired, contract_amount, contract_seasons) values (sid, c.team_id, w.user_id, 'active', 'waiver', w.contract_amount, w.contract_seasons);
      end if;
      perform set_config('uhl.bulk', '', true); perform set_config('uhl.waiver', '', true);
      update public.waivers set status = 'claimed', claimed_by = c.team_id, processed_at = now() where id = w.id;
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' claimed off waivers by ' || tn || ' from ' || coalesce(fn, 'another team'));
      perform public.notify_team(c.team_id, 'waiver', 'Waiver claim won: ' || public.player_name(w.user_id), 'They''re on your active roster.', 'manager.html#roster');
      perform public.notify_team(w.from_team, 'waiver', public.player_name(w.user_id) || ' was claimed by the ' || tn, null, 'manager.html#roster');
      perform public.notify_team(x.team_id, 'waiver', 'Waiver claim lost: ' || public.player_name(w.user_id), tn || ' had higher priority.', 'manager.html#waivers') from public.waiver_claims x where x.waiver_id = w.id and x.team_id <> c.team_id;
      update public.seasons set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('waiver_order', to_jsonb(array_remove(ord, c.team_id) || c.team_id)) where id = sid;
      won := true; done := done + 1; exit;
    end loop;
    if not won then
      perform set_config('uhl.bulk', '1', true);
      update public.roster_spots set status = 'camp' where season_id = sid and user_id = w.user_id and team_id = w.from_team;
      perform set_config('uhl.bulk', '', true);
      update public.waivers set status = 'cleared', processed_at = now() where id = w.id;
      insert into public.league_log (season_id, subject, kind, detail) values (sid, w.user_id, 'waiver', public.player_name(w.user_id) || ' cleared waivers and went to ' || coalesce(fn, 'their team') || ' training camp');
      perform public.notify_team(w.from_team, 'waiver', public.player_name(w.user_id) || ' cleared waivers', 'They''re in your training camp now.', 'manager.html#roster');
      if not public.season_is_test(sid) then perform public.notify(w.user_id, 'waiver', 'You cleared waivers', 'You''re in the ' || coalesce(fn, 'team') || ' training camp.', 'profile.html#' || w.user_id); end if;
      done := done + 1;
    end if;
  end loop;
  return done;
end $$;

-- Cancel: the player goes back to where they were
create or replace function public.cancel_waiver(wid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into w from public.waivers where id = wid;
  if w.id is null or w.status <> 'on' then raise exception 'That waiver is closed'; end if;
  update public.waivers set status = 'cancelled', processed_at = now() where id = wid;
  perform set_config('uhl.bulk', '1', true);
  update public.roster_spots set status = coalesce(w.prev_status, 'active') where season_id = w.season_id and user_id = w.user_id and status = 'waivers';
  perform set_config('uhl.bulk', '', true);
  insert into public.league_log (season_id, subject, kind, detail) values (w.season_id, w.user_id, 'waiver', 'Waivers cancelled for ' || public.player_name(w.user_id) || ', back with ' || coalesce((select name from public.teams where id = w.from_team), 'their team'));
end $$;

-- Roster requests: training camp goes through waivers; releases only from training camp, straight to free agency
create or replace function public.request_roster_move(tid bigint, uid uuid, what text, msg text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare rid bigint; st text;
begin
  if not public.is_team_mgmt(tid) then raise exception 'Only that team''s management can send requests'; end if;
  select status into st from public.roster_spots where team_id = tid and user_id = uid;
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
    if st is null then raise exception 'That player is no longer on the roster'; end if;
    if st = 'waivers' then raise exception 'That player is on waivers right now'; end if;
    if q.kind = 'release' then
      if st <> 'camp' then raise exception 'Only training camp players can be released'; end if;
      delete from public.roster_spots where team_id = q.team_id and user_id = q.user_id;
    elsif q.kind = 'camp' then
      if public.season_setting(sid, 'waivers', true) then perform public.place_on_waivers(q.team_id, q.user_id, 24); waived := true;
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
