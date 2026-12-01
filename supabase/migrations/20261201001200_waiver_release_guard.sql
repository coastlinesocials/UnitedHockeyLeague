-- Normal deletes must not strand an open waiver. Staff may explicitly cancel it and release atomically.
create function public.guard_waiver_release() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Allow cascading cleanup when a season, team or account is being deleted.
  if not exists(select 1 from public.seasons where id=old.season_id)
     or not exists(select 1 from public.teams where id=old.team_id)
     or not exists(select 1 from public.profiles where id=old.user_id) then return old; end if;
  if exists(select 1 from public.waivers w where w.season_id=old.season_id and w.user_id=old.user_id and w.status='on') then
    raise exception 'Player is on waivers. Resolve waivers first or use the explicit staff override.';
  end if;
  return old;
end $$;
create trigger roster_guard_waiver_release before delete on public.roster_spots
for each row execute function public.guard_waiver_release();
revoke execute on function public.guard_waiver_release() from public,anon,authenticated;

create function public.staff_release_player(p_roster bigint,p_override_waivers boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.roster_spots%rowtype; w public.waivers%rowtype; original_team bigint;
begin
  if not public.is_support() then raise exception 'Staff only'; end if;
  select * into r from public.roster_spots where id=p_roster;
  if not found then raise exception 'Roster entry not found'; end if;
  original_team:=r.team_id;
  -- Match the waiver processor lock order: waiver then roster.
  select * into w from public.waivers where season_id=r.season_id and user_id=r.user_id and status='on' for update;
  select * into r from public.roster_spots where id=p_roster for update;
  if not found or r.team_id<>original_team then raise exception 'Roster changed; refresh and try again'; end if;
  if w.id is not null or r.status='waivers' then
    if not coalesce(p_override_waivers,false) then raise exception 'Player is on waivers. Use the explicit staff override.'; end if;
    if w.id is not null then
      update public.waivers set status='cancelled',processed_at=now() where id=w.id and status='on';
      insert into public.league_log(season_id,subject,kind,detail)
      values(r.season_id,r.user_id,'waiver',public.player_name(r.user_id)||' had waivers cancelled by staff for immediate release');
    end if;
  end if;
  delete from public.roster_spots where id=p_roster;
end $$;
revoke execute on function public.staff_release_player(bigint,boolean) from public,anon,authenticated;
grant execute on function public.staff_release_player(bigint,boolean) to authenticated;

-- Repair existing orphaned open waivers from the old direct-delete release path.
-- Test seasons are sandbox data. In live seasons require a release log after waiver placement.
update public.waivers w set status='cancelled',processed_at=now()
where w.status='on'
  and not exists(select 1 from public.roster_spots r where r.season_id=w.season_id and r.user_id=w.user_id)
  and (public.season_is_test(w.season_id) or exists(
    select 1 from public.league_log l where l.season_id=w.season_id and l.subject=w.user_id
    and l.kind='roster' and l.detail like '% released by %' and l.created_at>=w.placed_at));

-- Serialize waiver processing against staff override. Never resurrect an orphaned released player.
create or replace function public.process_waivers(sid text, all_now boolean default false) returns integer language plpgsql security definer set search_path = ''
as $$
declare w record; c record; ord bigint[]; mx smallint; n int; done int := 0; won boolean; tn text; fn text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select roster_max into mx from public.seasons where id = sid;
  for w in select * from public.waivers where season_id = sid and status = 'on' and (all_now or expires_at <= now()) order by placed_at, id for update loop
    if not exists(select 1 from public.roster_spots r where r.season_id=sid and r.user_id=w.user_id and r.team_id=w.from_team and r.status='waivers') then
      update public.waivers set status='cancelled',processed_at=now() where id=w.id;
      done := done+1; continue;
    end if;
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

create or replace function public.cancel_waiver(wid bigint) returns void language plpgsql security definer set search_path = ''
as $$
declare w record;
begin
  if not public.is_lead() then raise exception 'Leadership only'; end if;
  select * into w from public.waivers where id = wid for update;
  if w.id is null or w.status <> 'on' then raise exception 'That waiver is closed'; end if;
  update public.waivers set status = 'cancelled', processed_at = now() where id = wid;
  perform set_config('uhl.bulk', '1', true);
  update public.roster_spots set status = coalesce(w.prev_status, 'active') where season_id = w.season_id and user_id = w.user_id and status = 'waivers';
  perform set_config('uhl.bulk', '', true);
  insert into public.league_log (season_id, subject, kind, detail) values (w.season_id, w.user_id, 'waiver', 'Waivers cancelled for ' || public.player_name(w.user_id) || ', back with ' || coalesce((select name from public.teams where id = w.from_team), 'their team'));
end $$;
