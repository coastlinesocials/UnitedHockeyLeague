-- Public transaction preferences, independent of private DMs.
alter table public.discord_automation_settings add column if not exists transaction_types text[] not null default array['owner','gm','agm','management_change','management_remove','trade','draft','draft_correction','bid','signing','release','waiver_place','waiver_claim','waiver_cancel']::text[];
create or replace function public.discord_transaction_type(k text,d text) returns text language sql immutable set search_path='' as $$
 select case
 when k='trade' then 'trade'
 when k='management' and d ~ ' named OWNER of ' then 'owner'
 when k='management' and d ~ ' named AGM of ' then 'agm'
 when k='management' and d ~ ' named GM of ' then 'gm'
 when k='management' and d ~ ' removed as ' then 'management_remove'
 when k='management' then 'management_change'
 when k='draft' and d ~ ' drafted by ' then 'draft'
 when k='draft' and d ~ '^Pick [0-9]+ undone:' then 'draft_correction'
 when k='draft' then 'draft_status'
 when k='bid' and d ~ ' signed by .* in bidding' then 'bid'
 when k='bid' then 'bid_status'
 when k='waiver' and d ~ ' claimed off waivers by ' then 'waiver_claim'
 when k='waiver' and d ~ ' cleared waivers' then 'waiver_clear'
 when k='waiver' and d ~ '^Waivers cancelled for ' then 'waiver_cancel'
 when k='waiver' and d ~ ' placed on waivers' then 'waiver_place'
 when k='roster' and d ~ ' placed on waivers$' then 'waiver_place'
 when k='roster' and d ~ ' placed on IR$' then 'ir'
 when k='roster' and d ~ ' activated$' then 'activation'
 when k='roster' and d ~ ' moved to training camp$' then 'camp'
 when k='roster' and d ~ ' released by ' then 'release'
 when k='roster' and d ~ ' added to ' then 'signing'
 when k='roster' and d ~ ' moved from ' then 'roster_move'
 else 'other' end
$$;
create or replace function public.discord_set_transaction_types(p_types text[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_types is null or not(p_types <@ array['owner','gm','agm','management_change','management_remove','trade','draft','draft_correction','draft_status','bid','bid_status','signing','release','waiver_place','waiver_claim','waiver_clear','waiver_cancel','ir','activation','camp','roster_move','other']::text[]) then raise exception 'Invalid transaction types'; end if;
 update public.discord_automation_settings set transaction_types=p_types,updated_at=now() where id;
 -- Suppressed queued transactions must not be replayed if a switch is later reenabled.
 update public.discord_league_events set status='cancelled',finished_at=now(),result='Transaction type disabled' where kind='transaction' and status='pending' and not(coalesce(presentation->>'transaction_type',public.discord_transaction_type(presentation->>'type',body))=any(p_types));
end $$;
create or replace function public.discord_log_event() returns trigger language plpgsql security definer set search_path='' as $$
declare message_body text; team_names jsonb; label text; event_type text;
begin
 if not exists(select 1 from public.seasons z where z.id=new.season_id and z.id='s9' and not z.is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if new.kind not in ('roster','trade','draft','bid','waiver','management') then return new; end if;
 message_body := case when new.kind='bid' then split_part(new.detail,': ' || chr(36),1) else new.detail end;
 label := case when new.kind='draft' then 'Draft Update' when new.kind='bid' then 'Bidding Update' when new.kind='waiver' then 'Waiver Update' when new.kind='management' then 'Management Update' when new.detail like '% released by %' then 'Player Release' when new.detail like '% added to %' then 'Roster Addition' else 'Roster Update' end;
 select coalesce(jsonb_agg(t.name order by length(t.name) desc),'[]'::jsonb) into team_names from public.teams t where t.season_id=new.season_id and strpos(lower(message_body),lower(t.name))>0;
 event_type:=public.discord_transaction_type(new.kind,message_body);
 -- Completed trades are announced once by the dedicated trade trigger.
 if new.kind<>'trade' and not (new.kind='roster' and coalesce(current_setting('uhl.bulk',true),'')='1') and exists(select 1 from public.discord_automation_settings where id and transaction_posts and event_type=any(transaction_types)) then
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,label,message_body,jsonb_build_object('type',new.kind,'teams',team_names,'transaction_type',event_type));
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') then
 perform public.discord_enqueue_player_dm(new.season_id,new.subject,new.kind,label,message_body,team_names,'account.html',null);
 end if;
 return new;
end $$;


create or replace function public.discord_completed_trade() returns trigger language plpgsql security definer set search_path='' as $$
declare a text; b text; received_a text; received_b text;
begin
 if new.status<>'completed' or old.status='completed' then return new; end if;
 if not exists(select 1 from public.seasons where id=new.season_id and id='s9' and not is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') or not exists(select 1 from public.discord_automation_settings where id and transaction_posts and 'trade'=any(transaction_types)) then return new; end if;
 select name into a from public.teams where id=new.from_team;
 select name into b from public.teams where id=new.to_team;
 select string_agg(case when i.user_id is not null then public.player_name(i.user_id) else 'Round '||p.round||' pick ('||p.overall||' overall)' end, E'\n' order by i.id) into received_a from public.trade_items i left join public.draft_picks p on p.id=i.pick_id where i.trade_id=new.id and i.from_team=new.to_team;
 select string_agg(case when i.user_id is not null then public.player_name(i.user_id) else 'Round '||p.round||' pick ('||p.overall||' overall)' end, E'\n' order by i.id) into received_b from public.trade_items i left join public.draft_picks p on p.id=i.pick_id where i.trade_id=new.id and i.from_team=new.from_team;
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,'Trade Announcement',a||' and '||b||' have completed a trade.',jsonb_build_object('type','trade','transaction_type','trade','teams',jsonb_build_array(a,b),'received',jsonb_build_array(coalesce(received_a,'No assets'),coalesce(received_b,'No assets')),'reference',new.id));
 return new;
end $$;
revoke execute on function public.discord_completed_trade() from public,anon,authenticated;
drop trigger if exists discord_completed_trade on public.trades;
create trigger discord_completed_trade after update of status on public.trades for each row execute function public.discord_completed_trade();


create or replace function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day' and ((e.kind='dm' and (e.presentation->>'preview'='true' or (a.player_dms and (e.presentation->>'type' is null or e.presentation->>'type'=any(a.dm_types))))) or (e.kind='transaction' and a.transaction_posts and coalesce(e.presentation->>'transaction_type',public.discord_transaction_type(e.presentation->>'type',e.body))=any(a.transaction_types))) order by e.id limit 1 for update of e skip locked) returning *;
$$;

revoke execute on function public.discord_transaction_type(text,text),public.discord_set_transaction_types(text[]) from public,anon,authenticated;
grant execute on function public.discord_set_transaction_types(text[]) to authenticated;
