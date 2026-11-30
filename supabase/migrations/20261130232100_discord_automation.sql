-- Discord automation settings and forward-only league events. No historical backfill.
create table public.discord_automation_settings (
 id boolean primary key default true check(id),
 registration_sync boolean not null default false,
 transaction_posts boolean not null default false,
 player_dms boolean not null default false,
 transaction_channel text check(transaction_channel ~ '^[0-9]{15,20}$'),
 updated_at timestamptz not null default now()
);
insert into public.discord_automation_settings(id) values(true);
alter table public.discord_automation_settings enable row level security;
revoke all on public.discord_automation_settings from anon,authenticated;
grant select on public.discord_automation_settings to authenticated,service_role;
create policy discord_settings_lead on public.discord_automation_settings for select to authenticated using(public.is_lead());
create function public.discord_save_automations(p_registration boolean,p_transactions boolean,p_dms boolean,p_channel text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if (p_registration or p_transactions or p_dms) and not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then raise exception 'Live bot required to enable automations'; end if;
 if p_transactions and (p_channel is null or not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.heartbeat > now()-interval '3 minutes' and c->>'id'=p_channel and c->>'sendable'='true')) then raise exception 'Select an available transaction channel'; end if;
 update public.discord_automation_settings set registration_sync=p_registration,transaction_posts=p_transactions,player_dms=p_dms,transaction_channel=p_channel,updated_at=now() where id;
end $$;

-- Snapshot of linked website accounts only. No test seasons or unrelated Discord roles.
create function public.discord_registration_snapshot()
returns table(discord_id text,registered boolean) language sql stable security definer set search_path='' as $$
 select p.discord_id,
 exists(select 1 from public.signups s join public.seasons z on z.id=s.season_id
   where s.user_id=p.id and s.season_id='s9' and not z.is_test and s.status not in ('withdrawn','declined')
   and not exists(select 1 from public.roster_spots r where r.season_id=s.season_id and r.user_id=p.id)
   and not exists(select 1 from public.team_staff m join public.teams t on t.id=m.team_id where t.season_id=s.season_id and m.user_id=p.id)
   and not exists(select 1 from public.bans b where b.user_id=p.id))
 from public.profiles p where p.discord_id ~ '^[0-9]{15,20}$'
 and exists(select 1 from public.seasons z where z.id='s9' and not z.is_test)
 order by p.discord_id
$$;
alter table public.discord_bot_state add column registration_preview jsonb not null default '{}';

create table public.discord_league_events(
 id bigint generated always as identity primary key,
 kind text not null check(kind in ('transaction','dm')),
 season_id text not null,
 recipient text,
 title text not null,
 body text not null,
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 result text
);
alter table public.discord_league_events enable row level security;
revoke all on public.discord_league_events from anon,authenticated;
grant select on public.discord_league_events to authenticated;
create policy discord_events_lead on public.discord_league_events for select to authenticated using(public.is_lead());
-- Existing authoritative log provides completed public moves; exclude confidential contracts and non-season entries.
create function public.discord_log_event() returns trigger language plpgsql security definer set search_path='' as $$
declare did text;
begin
 if not exists(select 1 from public.seasons z where z.id=new.season_id and z.id='s9' and not z.is_test) then return new; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if new.kind not in ('roster','trade','draft','bid','waiver','management') then return new; end if;
 if exists(select 1 from public.discord_automation_settings where id and transaction_posts) then
 insert into public.discord_league_events(kind,season_id,title,body) values('transaction',new.season_id,'UHL · '||initcap(new.kind),case when new.kind='bid' then split_part(new.detail,': 
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') and exists(select 1 from public.discord_automation_settings where id and player_dms) then
 select p.discord_id into did from public.profiles p where p.id=new.subject;
 if did ~ '^[0-9]{15,20}$' then
 insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',new.season_id,did,'UHL · Player update',new.detail);
 end if;
 end if;
 return new;
end $$;
create trigger discord_league_log after insert on public.league_log for each row execute function public.discord_log_event();
-- Direct management offer alert; never use test season offers.
create function public.discord_offer_event() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text; tn text; did text;
begin
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if not exists(select 1 from public.discord_automation_settings where id and player_dms) then return new; end if;
 select t.season_id,t.name into sid,tn from public.teams t join public.seasons z on z.id=t.season_id where t.id=new.team_id and z.id='s9' and not z.is_test;
 if sid is null then return new; end if;
 select p.discord_id into did from public.profiles p where p.id=new.user_id;
 if did ~ '^[0-9]{15,20}$' then insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',sid,did,'Management offer received',tn||' has offered you the '||upper(new.role)||' position. Visit My account on the UHL website to respond.'); end if;
 return new;
end $$;
create trigger discord_offer_insert after insert on public.offers for each row execute function public.discord_offer_event();
create function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day' and ((e.kind='dm' and a.player_dms) or (e.kind='transaction' and a.transaction_posts)) order by e.id limit 1 for update of e skip locked) returning *;
$$;
create function public.discord_finish_event(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed') then raise exception 'Invalid status'; end if;
 update public.discord_league_events set status=p_status,result=left(p_result,500),finished_at=now() where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_save_automations(boolean,boolean,boolean,text),public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text),public.discord_log_event(),public.discord_offer_event() from public,anon,authenticated;
grant execute on function public.discord_save_automations(boolean,boolean,boolean,text) to authenticated;
grant execute on function public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text) to service_role;
,1) else new.detail end);
 end if;
 if new.subject is not null and new.kind in ('roster','trade','draft','bid','waiver') and exists(select 1 from public.discord_automation_settings where id and player_dms) then
 select p.discord_id into did from public.profiles p where p.id=new.subject;
 if did ~ '^[0-9]{15,20}$' then
 insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',new.season_id,did,'UHL · Player update',case when new.kind='bid' then split_part(new.detail,': 
 end if;
 end if;
 return new;
end $$;
create trigger discord_league_log after insert on public.league_log for each row execute function public.discord_log_event();
-- Direct management offer alert; never use test season offers.
create function public.discord_offer_event() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text; tn text; did text;
begin
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if not exists(select 1 from public.discord_automation_settings where id and player_dms) then return new; end if;
 select t.season_id,t.name into sid,tn from public.teams t join public.seasons z on z.id=t.season_id where t.id=new.team_id and z.id='s9' and not z.is_test;
 if sid is null then return new; end if;
 select p.discord_id into did from public.profiles p where p.id=new.user_id;
 if did ~ '^[0-9]{15,20}$' then insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',sid,did,'Management offer received',tn||' has offered you the '||upper(new.role)||' position. Visit My account on the UHL website to respond.'); end if;
 return new;
end $$;
create trigger discord_offer_insert after insert on public.offers for each row execute function public.discord_offer_event();
create function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day' and ((e.kind='dm' and a.player_dms) or (e.kind='transaction' and a.transaction_posts)) order by e.id limit 1 for update of e skip locked) returning *;
$$;
create function public.discord_finish_event(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed') then raise exception 'Invalid status'; end if;
 update public.discord_league_events set status=p_status,result=left(p_result,500),finished_at=now() where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_save_automations(boolean,boolean,boolean,text),public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text),public.discord_log_event(),public.discord_offer_event() from public,anon,authenticated;
grant execute on function public.discord_save_automations(boolean,boolean,boolean,text) to authenticated;
grant execute on function public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text) to service_role;
,1) else new.detail end);
 end if;
 end if;
 return new;
end $$;
create trigger discord_league_log after insert on public.league_log for each row execute function public.discord_log_event();
-- Direct management offer alert; never use test season offers.
create function public.discord_offer_event() returns trigger language plpgsql security definer set search_path='' as $$
declare sid text; tn text; did text;
begin
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then return new; end if;
 if not exists(select 1 from public.discord_automation_settings where id and player_dms) then return new; end if;
 select t.season_id,t.name into sid,tn from public.teams t join public.seasons z on z.id=t.season_id where t.id=new.team_id and z.id='s9' and not z.is_test;
 if sid is null then return new; end if;
 select p.discord_id into did from public.profiles p where p.id=new.user_id;
 if did ~ '^[0-9]{15,20}$' then insert into public.discord_league_events(kind,season_id,recipient,title,body) values('dm',sid,did,'Management offer received',tn||' has offered you the '||upper(new.role)||' position. Visit My account on the UHL website to respond.'); end if;
 return new;
end $$;
create trigger discord_offer_insert after insert on public.offers for each row execute function public.discord_offer_event();
create function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day' and ((e.kind='dm' and a.player_dms) or (e.kind='transaction' and a.transaction_posts)) order by e.id limit 1 for update of e skip locked) returning *;
$$;
create function public.discord_finish_event(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed') then raise exception 'Invalid status'; end if;
 update public.discord_league_events set status=p_status,result=left(p_result,500),finished_at=now() where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_save_automations(boolean,boolean,boolean,text),public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text),public.discord_log_event(),public.discord_offer_event() from public,anon,authenticated;
grant execute on function public.discord_save_automations(boolean,boolean,boolean,text) to authenticated;
grant execute on function public.discord_registration_snapshot(),public.discord_claim_event(),public.discord_finish_event(bigint,text,text) to service_role;
