-- Discord notifications use structured management changes, not secondary roster events.
create or replace function public.respond_offer(oid bigint, accept boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare o record; t record; holder text; prior_context text;
begin
  select * into o from public.offers where id = oid for update;
  if o.id is null or o.user_id is distinct from (select auth.uid()) then raise exception 'Offer not found'; end if;
  if o.status <> 'pending' then raise exception 'This offer is no longer open'; end if;
  select name, season_id into t from public.teams where id = o.team_id;
  if not accept then
    update public.offers set status = 'declined', responded_at = now() where id = oid;
    insert into public.league_log (season_id, subject, kind, detail)
      select t.season_id, o.user_id, 'offer', coalesce(p.gamertag, p.discord_name, 'Player') || ' declined ' || upper(o.role) || ' of ' || t.name from public.profiles p where p.id = o.user_id;
    return 'declined';
  end if;
  if o.role in ('owner', 'gm') then
    select coalesce(p.gamertag, p.discord_name) into holder from public.team_staff s join public.profiles p on p.id = s.user_id
      where s.team_id = o.team_id and s.role = o.role and s.user_id <> o.user_id;
    if holder is not null then raise exception '% already has a % (%). Staff need to free that spot first', t.name, upper(o.role), holder; end if;
  end if;
  prior_context := coalesce(current_setting('uhl.discord_offer_accept',true),'');
  perform set_config('uhl.discord_offer_accept',o.id::text,true);
  insert into public.team_staff (team_id, user_id, role) values (o.team_id, o.user_id, o.role)
    on conflict (team_id, user_id) do update set role = excluded.role;
  update public.offers set status = 'accepted', responded_at = now() where id = oid;
  -- any other open offers in the same season lapse
  update public.offers x set status = 'withdrawn', responded_at = now()
    from public.teams tt where tt.id = x.team_id and tt.season_id = t.season_id and x.user_id = o.user_id and x.status = 'pending';
  perform set_config('uhl.discord_offer_accept',prior_context,true);
  return 'accepted';
end $$;
create or replace function public.mgmt_to_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare sid text; mx smallint; n int; cur record; prior_context text;
begin
  select season_id into sid from public.teams where id = new.team_id;
  select * into cur from public.roster_spots where season_id = sid and user_id = new.user_id;
  if cur.id is not null and cur.team_id = new.team_id then return new; end if;
  select roster_max into mx from public.seasons where id = sid;
  select count(*) into n from public.roster_spots where team_id = new.team_id and status = 'active';
  prior_context := coalesce(current_setting('uhl.discord_mgmt_roster',true),'');
  perform set_config('uhl.discord_mgmt_roster','1',true);
  if cur.id is null then
    insert into public.roster_spots (season_id, team_id, user_id, status, acquired)
      values (sid, new.team_id, new.user_id, case when n >= mx then 'camp' else 'active' end, 'staff');
  else
    update public.roster_spots set team_id = new.team_id, status = case when n >= mx then 'camp' else 'active' end where id = cur.id;
  end if;
  perform set_config('uhl.discord_mgmt_roster',prior_context,true);
  return new;
end $$;
create or replace function public.roster_to_mgmt()
returns trigger language plpgsql security definer set search_path = ''
as $
declare prior_context text;
begin
  prior_context:=coalesce(current_setting('uhl.discord_roster_mgmt',true),'');
  perform set_config('uhl.discord_roster_mgmt','1',true);
  if tg_op = 'DELETE' then
    delete from public.team_staff where team_id = old.team_id and user_id = old.user_id;
  elsif new.team_id <> old.team_id then
    delete from public.team_staff where team_id = old.team_id and user_id = old.user_id;
  end if;
  perform set_config('uhl.discord_roster_mgmt',prior_context,true);
  return coalesce(new, old);
end $$;
create or replace function public.discord_log_event() returns trigger language plpgsql security definer set search_path='' as $$
declare message_body text; team_names jsonb; label text; event_type text; player text;
begin
 if not exists(select 1 from public.seasons z where z.id=new.season_id and z.id='s9' and not z.is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if new.kind not in ('roster','trade','draft','bid','waiver') then return new; end if;
 if new.kind='roster' and (coalesce(current_setting('uhl.discord_mgmt_roster',true),'')='1' or coalesce(current_setting('uhl.bulk',true),'')='1' or new.detail like '% added to % (staff)') then return new; end if;
 message_body := case when new.kind='bid' then split_part(new.detail,': ' || chr(36),1) else new.detail end;
 label := case when new.kind='draft' then 'Draft Update' when new.kind='bid' then 'Bidding Update' when new.kind='waiver' then 'Waiver Update' when new.kind='management' then 'Management Update' when new.detail like '% released by %' then 'Player Release' when new.detail like '% added to %' then 'Roster Addition' else 'Roster Update' end;
 select coalesce(jsonb_agg(t.name order by length(t.name) desc),'[]'::jsonb) into team_names from public.teams t where t.season_id=new.season_id and strpos(lower(message_body),lower(t.name))>0;
 event_type:=public.discord_transaction_type(new.kind,message_body);
 label:=case event_type when 'draft' then 'Draft Selection' when 'draft_correction' then 'Draft Correction' when 'bid' then 'Free Agent Signing' when 'signing' then 'Player Signing' when 'release' then 'Player Release' when 'waiver_place' then 'Placed on Waivers' when 'waiver_claim' then 'Waiver Claim' when 'waiver_clear' then 'Waivers Cleared' when 'waiver_cancel' then 'Waivers Cancelled' when 'ir' then 'Injured Reserve' when 'activation' then 'Roster Activation' when 'camp' then 'Training Camp Assignment' when 'roster_move' then 'Roster Transfer' when 'trade' then 'Player Trade' else label end;
 if new.subject is not null then player:=public.player_name(new.subject); end if;
 if event_type='signing' then message_body:=regexp_replace(message_body,' \\((manual|staff)\\)
 -- Completed trades are announced once by the dedicated trade trigger.
 if new.kind<>'trade' and not (new.kind='roster' and coalesce(current_setting('uhl.bulk',true),'')='1') and exists(select 1 from public.discord_automation_settings where id and transaction_posts and event_type=any(transaction_types)) then
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,label,message_body,jsonb_build_object('type',new.kind,'teams',team_names,'transaction_type',event_type,'player',player));
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') then
 perform public.discord_enqueue_player_dm(new.season_id,new.subject,new.kind,label,message_body,team_names,'account.html','league-log:'||new.id);
 end if;
 return new;
end $$;,''); end if;
 -- Completed trades are announced once by the dedicated trade trigger.
 if new.kind<>'trade' and not (new.kind='roster' and coalesce(current_setting('uhl.bulk',true),'')='1') and exists(select 1 from public.discord_automation_settings where id and transaction_posts and event_type=any(transaction_types)) then
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,label,message_body,jsonb_build_object('type',new.kind,'teams',team_names,'transaction_type',event_type));
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') then
 perform public.discord_enqueue_player_dm(new.season_id,new.subject,new.kind,label,message_body,team_names,'account.html',null);
 end if;
 return new;
end $$;
create or replace function public.discord_role_label(r text) returns text language sql immutable set search_path='' as $role_label$
 select case r when 'owner' then 'Owner' when 'gm' then 'General Manager' when 'agm' then 'Assistant General Manager' else r end
$role_label$;
create or replace function public.discord_publish_management(p_team bigint,p_user uuid,p_role text,p_old text,p_action text,p_offer bigint default null) returns void
language plpgsql security definer set search_path='' as $publish_mgmt$
declare t record; who text; label text; body text; category text; role_name text; old_name text;
begin
 select name,season_id into t from public.teams where id=p_team;
 if not found or not exists(select 1 from public.seasons where id=t.season_id and id='s9' and not is_test) then return; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then return; end if;
 who:=public.player_name(p_user); role_name:=public.discord_role_label(p_role); old_name:=public.discord_role_label(p_old);
 if p_action='accepted' then
  category:=p_role; label:='Management Appointment'; body:=who||' has accepted an offer to become '||role_name||' of the '||t.name||'.';
 elsif p_action='appointed' then
  category:=p_role; label:='Management Appointment'; body:=who||' has been appointed '||role_name||' of the '||t.name||'.';
 elsif p_action='changed' then
  category:='management_change'; label:='Management Change'; body:=who||' has moved from '||old_name||' to '||role_name||' of the '||t.name||'.';
 elsif p_action='removed' then
  category:='management_remove'; label:='Management Departure'; body:=who||' is no longer '||old_name||' of the '||t.name||'.';
 else return; end if;
 if exists(select 1 from public.discord_automation_settings where id and transaction_posts and category=any(transaction_types)) then
  insert into public.discord_league_events(kind,season_id,title,body,presentation,dedupe_key)
  values('transaction',t.season_id,label,body,jsonb_build_object('type','management','transaction_type',category,'teams',jsonb_build_array(t.name),'player',who,'roles',jsonb_build_array(role_name,old_name)),case when p_offer is not null then 'management-offer-public:'||p_offer end)
  on conflict(dedupe_key) where dedupe_key is not null do nothing;
 end if;
 if p_action='accepted' then
  perform public.discord_enqueue_player_dm(t.season_id,p_user,'offer','Management offer accepted','You have accepted the offer to become '||role_name||' of the '||t.name||'. Check My account for your league status.',jsonb_build_array(t.name),'account.html','management-offer-accepted:'||p_offer);
 end if;
end $publish_mgmt$;
create or replace function public.discord_team_staff_change() returns trigger language plpgsql security definer set search_path='' as $staff_change$
begin
 if coalesce(current_setting('uhl.discord_offer_accept',true),'')<>'' or coalesce(current_setting('uhl.discord_roster_mgmt',true),'')='1' or coalesce(current_setting('uhl.discord_mgmt_roster',true),'')='1' or coalesce(current_setting('uhl.bulk',true),'')='1' then return coalesce(new,old); end if;
 if tg_op='INSERT' then perform public.discord_publish_management(new.team_id,new.user_id,new.role,null,'appointed');
 elsif tg_op='DELETE' then perform public.discord_publish_management(old.team_id,old.user_id,null,old.role,'removed');
 elsif new.role is distinct from old.role then perform public.discord_publish_management(new.team_id,new.user_id,new.role,old.role,'changed'); end if;
 return coalesce(new,old);
end $staff_change$;
create or replace function public.discord_accepted_management_offer() returns trigger language plpgsql security definer set search_path='' as $offer_accept$
begin
 if old.status='pending' and new.status='accepted' and exists(select 1 from public.team_staff where team_id=new.team_id and user_id=new.user_id and role=new.role) then
 perform public.discord_publish_management(new.team_id,new.user_id,new.role,null,'accepted',new.id);
 end if;
 return new;
end $offer_accept$;
drop trigger if exists discord_team_staff_change on public.team_staff;
create trigger discord_team_staff_change after insert or update or delete on public.team_staff for each row execute function public.discord_team_staff_change();
drop trigger if exists discord_accepted_management_offer on public.offers;
create trigger discord_accepted_management_offer after update of status on public.offers for each row execute function public.discord_accepted_management_offer();
revoke execute on function public.discord_role_label(text),public.discord_publish_management(bigint,uuid,text,text,text,bigint),public.discord_team_staff_change(),public.discord_accepted_management_offer() from public,anon,authenticated;
