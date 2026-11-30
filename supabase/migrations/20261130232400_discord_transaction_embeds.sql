-- Branded transactions and one completed-trade announcement, rather than one per asset.
alter table public.discord_league_events add column if not exists presentation jsonb not null default '{}';
alter table public.discord_message_jobs add column if not exists presentation jsonb not null default '{}';

create or replace function public.discord_log_event() returns trigger language plpgsql security definer set search_path='' as $$
declare did text; message_body text; team_names jsonb; label text;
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
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') and exists(select 1 from public.discord_automation_settings where id and player_dms) then
 select p.discord_id into did from public.profiles p where p.id=new.subject;
 if did ~ '^[0-9]{15,20}$' then
 insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',new.season_id,did,'UHL · Player update',message_body);
 end if;
 end if;
 return new;
end $$;

create or replace function public.discord_completed_trade() returns trigger language plpgsql security definer set search_path='' as $$
declare a text; b text; received_a text; received_b text;
begin
 if new.status<>'completed' or old.status='completed' then return new; end if;
 if not exists(select 1 from public.seasons where id=new.season_id and id='s9' and not is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') or not exists(select 1 from public.discord_automation_settings where id and transaction_posts) then return new; end if;
 select name into a from public.teams where id=new.from_team;
 select name into b from public.teams where id=new.to_team;
 select string_agg(case when i.user_id is not null then public.player_name(i.user_id) else 'Round '||p.round||' pick ('||p.overall||' overall)' end, E'\n' order by i.id) into received_a from public.trade_items i left join public.draft_picks p on p.id=i.pick_id where i.trade_id=new.id and i.from_team=new.to_team;
 select string_agg(case when i.user_id is not null then public.player_name(i.user_id) else 'Round '||p.round||' pick ('||p.overall||' overall)' end, E'\n' order by i.id) into received_b from public.trade_items i left join public.draft_picks p on p.id=i.pick_id where i.trade_id=new.id and i.from_team=new.from_team;
 insert into public.discord_league_events(kind,season_id,title,body,presentation) values('transaction',new.season_id,'Trade Announcement',a||' and '||b||' have completed a trade.',jsonb_build_object('type','trade','teams',jsonb_build_array(a,b),'received',jsonb_build_array(coalesce(received_a,'No assets'),coalesce(received_b,'No assets')),'reference',new.id));
 return new;
end $$;
revoke execute on function public.discord_completed_trade() from public,anon,authenticated;
drop trigger if exists discord_completed_trade on public.trades;
create trigger discord_completed_trade after update of status on public.trades for each row execute function public.discord_completed_trade();

-- Explicit test job, fixed sample data and test channel only; no real trade is created.
create or replace function public.discord_preview_transaction() returns bigint language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.heartbeat>now()-interval '3 minutes' and c->>'id'='1172590527070351401' and c->>'sendable'='true') then raise exception 'Test channel unavailable'; end if;
 insert into public.discord_message_jobs(channel_id,title,body,due_at,presentation) values('1172590527070351401','Trade Announcement','Sample trade for formatting review only.',now(),jsonb_build_object('type','trade','preview',true,'teams',jsonb_build_array('Vancouver Canucks','Toronto Maple Leafs'),'received',jsonb_build_array(E'Example Player A\nRound 2 pick','Example Player B'))) returning id into jid;
 return jid;
end $$;
revoke execute on function public.discord_preview_transaction() from public,anon,authenticated;
grant execute on function public.discord_preview_transaction() to authenticated;
