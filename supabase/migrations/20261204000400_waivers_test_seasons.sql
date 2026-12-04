-- Waivers: in a TEST season staff can process waivers before the 24 hour claim period ends, so the whole
-- send down, claim and process cycle can be tried in one sitting. Real NHL seasons still always run the full period.
CREATE OR REPLACE FUNCTION public.process_waivers(sid text, all_now boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare w record; c record; ord bigint[]; mx smallint; n int; done int := 0; won boolean; tn text; fn text;
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  if public.uhl_main(sid) then perform public.uhl_lock_season(sid);end if;
  select roster_max into mx from public.seasons where id = sid;
  for w in select * from public.waivers where season_id = sid and status = 'on' and (expires_at <= now() or (all_now and (not public.uhl_main(sid) or public.season_is_test(sid)))) order by placed_at, id for update loop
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
end $function$;
