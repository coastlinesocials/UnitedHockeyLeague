-- Private player DMs. Preserve the existing master switch and transaction behavior.
alter table public.discord_automation_settings add column if not exists dm_types text[] not null default array['registration','offer','draft','bid','trade','roster','waiver'];
alter table public.discord_league_events add column if not exists dedupe_key text;
create unique index if not exists discord_events_dedupe on public.discord_league_events(dedupe_key) where dedupe_key is not null;
create or replace function public.discord_set_dm_types(p_types text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_types is null or not (p_types <@ array['registration','offer','draft','bid','trade','roster','waiver','bid_interest']::text[]) then raise exception 'Invalid DM types'; end if;
 update public.discord_automation_settings set dm_types=p_types,updated_at=now() where id;
end $$;
create or replace function public.discord_enqueue_player_dm(p_season text,p_user uuid,p_type text,p_title text,p_body text,p_teams jsonb,p_page text,p_key text)
returns void language plpgsql security definer set search_path='' as $$
declare did text;
begin
 if not exists(select 1 from public.seasons where id=p_season and id='s9' and not is_test) then return; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then return; end if;
 if not exists(select 1 from public.discord_automation_settings where id and player_dms and p_type=any(dm_types)) then return; end if;
 select discord_id into did from public.profiles where id=p_user;
 if did is null or did !~ '^[0-9]{15,20}$' then return; end if;
 insert into public.discord_league_events(kind,season_id,recipient,title,body,presentation,dedupe_key)
 values('dm',p_season,did,p_title,p_body,jsonb_build_object('type',p_type,'teams',coalesce(p_teams,'[]'::jsonb),'page',p_page),p_key)
 on conflict(dedupe_key) where dedupe_key is not null do nothing;
end $$;
create or replace function public.discord_log_event() returns trigger language plpgsql security definer set search_path='' as $$
declare message_body text; team_names jsonb; label text;
begin
 if not exists(select 1 from public.seasons z where z.id=new.season_id and z.id='s9' and not z.is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if new.kind not in ('roster','trade','draft','bid','waiver','management') then return new; end if;
 message_body := case when new.kind='bid' then split_part(new.detail,': ' || chr(36),1) else new.detail end;
 label := case when new.kind='draft' then 'Draft Update' when new.kind='bid' then 'Bidding Update' when new.kind='waiver' then 'Waiver Update' when new.kind='management' then 'Management Update' when new.detail like '% released by %' then 'Player Release' when new.detail like '% added to %' then 'Roster Addition' else 'Roster Update' end;
 select coalesce(jsonb_agg(t.name order by length(t.name) desc),'[]'::jsonb) into team_names from public.teams t where t.season_id=new.season_id and strpos(lower(message_body),lower(t.name))>0;
 -- Completed trades are announced once by the dedicated trade trigger.
 if new.kind<>'trade' and not (new.kind='roster' and coalesce(current_setting('uhl.bulk',true),'')='1') and exists(select 1 from public.discord_automation_settings where id and transaction_posts) then
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,label,message_body,jsonb_build_object('type',new.kind,'teams',team_names));
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') then
 perform public.discord_enqueue_player_dm(new.season_id,new.subject,new.kind,label,message_body,team_names,'account.html',null);
 end if;
 return new;
end $$;

create or replace function public.discord_offer_event() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text; tn text;
begin
 select season_id,name into sid,tn from public.teams where id=new.team_id;
 perform public.discord_enqueue_player_dm(sid,new.user_id,'offer','Management offer received',tn||' has offered you the '||upper(new.role)||' position. Visit My account on the UHL website to respond.',jsonb_build_array(tn),'account.html#offers','offer:'||new.id);
 return new;
end $$;
create or replace function public.discord_signup_dm() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('withdrawn','declined') then return new; end if;
 if tg_op='UPDATE' then
  if old.status not in ('withdrawn','declined') then return new; end if;
 end if;
 perform public.discord_enqueue_player_dm(new.season_id,new.user_id,'registration','Season 9 registration confirmed','Your registration has been received. Check My account for your current league status.','[]'::jsonb,'account.html','signup:'||new.id);
 return new;
end $$;
drop trigger if exists discord_signup_dm on public.signups;
create trigger discord_signup_dm after insert or update of status on public.signups for each row execute function public.discord_signup_dm();
-- Optional generic interest notification, once per player/window. Never disclose team, amount, terms or bid count.
create or replace function public.discord_bid_interest_dm() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text;
begin
 if new.status<>'active' then return new; end if;
 select season_id into sid from public.bid_windows where id=new.window_id;
 perform public.discord_enqueue_player_dm(sid,new.user_id,'bid_interest','Bidding interest received','There has been bidding interest in you during the current window. This is not a confirmed signing. Bid details remain private.','[]'::jsonb,'account.html','bid-interest:'||new.window_id||':'||new.user_id);
 return new;
end $$;
drop trigger if exists discord_bid_interest_dm on public.bids;
create trigger discord_bid_interest_dm after insert on public.bids for each row execute function public.discord_bid_interest_dm();
-- Staff can test their own linked Discord account without activating player notifications.
create or replace function public.discord_preview_dm() returns bigint language plpgsql security definer set search_path='' as $$
declare did text; jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 select discord_id into did from public.profiles where id=auth.uid();
 if did is null or did !~ '^[0-9]{15,20}$' then raise exception 'Your Discord account is not linked'; end if;
 if exists(select 1 from public.discord_league_events where recipient=did and presentation->>'preview'='true' and created_at>now()-interval '30 seconds') then raise exception 'A test DM was recently requested'; end if;
 insert into public.discord_league_events(kind,season_id,recipient,title,body,presentation)
 values('dm','s9',did,'[TEST] Management offer received','This is a private formatting test for your own account. No real offer or league transaction has occurred.',jsonb_build_object('type','offer','preview',true,'teams',jsonb_build_array('Vancouver Canucks'),'page','account.html#offers')) returning id into jid;
 return jid;
end $$;
create or replace function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day' and ((e.kind='dm' and (e.presentation->>'preview'='true' or (a.player_dms and (e.presentation->>'type' is null or e.presentation->>'type'=any(a.dm_types))))) or (e.kind='transaction' and a.transaction_posts)) order by e.id limit 1 for update of e skip locked) returning *;
$$;
revoke execute on function public.discord_set_dm_types(text[]),public.discord_enqueue_player_dm(text,uuid,text,text,text,jsonb,text,text),public.discord_signup_dm(),public.discord_bid_interest_dm(),public.discord_preview_dm() from public,anon,authenticated;
grant execute on function public.discord_set_dm_types(text[]),public.discord_preview_dm() to authenticated;
