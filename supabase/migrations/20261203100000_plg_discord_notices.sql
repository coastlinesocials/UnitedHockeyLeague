-- Separate opt-in PLG messaging and recruitment provisioning; no UHL queue changes.
alter table public.discord_automation_settings
 add column plg_posts boolean not null default false,
 add column plg_dms boolean not null default false,
 add column plg_recruit_parent text,
 add column plg_recruit_enabled boolean not null default false;
alter table public.discord_plg_resources drop constraint discord_plg_resources_resource_key_check;
alter table public.discord_plg_resources add constraint discord_plg_resources_resource_key_check
 check(resource_key ~ '^(role:(staff|participant|owner|management|team:[0-9]+)|channel:(category|staff|announcements|management|shoutbox|scrims|transactions|recruitment))$');

create table public.discord_plg_jobs (
 id bigint generated always as identity primary key,
 event_id bigint not null references public.plg_events(id) on delete cascade,
 dedupe_key text not null unique,
 kind text not null check(kind in ('post','dm')),
 recipient_id uuid references public.profiles(id) on delete cascade,
 title text not null,
 body text not null,
 offer_id bigint,
 require_pending boolean not null default false,
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 result text,
 check((kind='dm')=(recipient_id is not null))
);
create index discord_plg_jobs_pending on public.discord_plg_jobs(id) where status='pending';
alter table public.discord_plg_jobs enable row level security;
revoke all on public.discord_plg_jobs from public,anon,authenticated;
grant select on public.discord_plg_jobs to authenticated;
create policy discord_plg_jobs_lead on public.discord_plg_jobs for select to authenticated using(public.is_lead());

create function public.discord_save_plg_messages(p_posts boolean,p_dms boolean,p_recruit boolean,p_parent text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_posts or p_dms or p_recruit then
  if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 end if;
 if p_parent is not null and not exists(
  select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c
  where s.id and c->>'id'=p_parent and c->>'type'='4'
 ) then raise exception 'Select a valid main server category'; end if;
 if p_recruit and p_parent is not null and exists(select 1 from public.discord_plg_resources where discord_id=p_parent) then raise exception 'Choose a category outside Pro League'; end if;
 if exists(select 1 from public.discord_plg_resources where resource_key='channel:recruitment') and
 p_parent is distinct from (select plg_recruit_parent from public.discord_automation_settings where id)
 then raise exception 'Recruitment already provisioned; move the channel in Discord instead'; end if;
 update public.discord_automation_settings set plg_posts=coalesce(p_posts,false),plg_dms=coalesce(p_dms,false),
  plg_recruit_enabled=coalesce(p_recruit,false),plg_recruit_parent=p_parent,updated_at=now() where id;
 if not coalesce(p_posts,false) then update public.discord_plg_jobs set status='cancelled',finished_at=now(),result='Posts disabled' where status='pending' and kind='post'; end if;
 if not coalesce(p_dms,false) then update public.discord_plg_jobs set status='cancelled',finished_at=now(),result='DMs disabled' where status='pending' and kind='dm'; end if;
end $$;

create function public.discord_plg_enqueue(p_event bigint,p_key text,p_kind text,p_recipient uuid,p_title text,p_body text,p_offer bigint default null,p_pending boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(
  select 1 from public.plg_events e join public.discord_automation_settings s on s.id and s.plg_event_id=e.id
  where e.id=p_event and e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)
  and s.plg_sync and case p_kind when 'post' then s.plg_posts when 'dm' then s.plg_dms else false end
 ) then return; end if;
 if p_kind='dm' and not exists(select 1 from public.profiles p where p.id=p_recipient and p.discord_id ~ '^[0-9]{15,20}$') then return; end if;
 insert into public.discord_plg_jobs(event_id,dedupe_key,kind,recipient_id,title,body,offer_id,require_pending)
 values(p_event,p_event||':'||p_key,p_kind,p_recipient,left(p_title,256),left(p_body,3500),p_offer,p_pending)
 on conflict(dedupe_key) do nothing;
end $$;

create function public.discord_plg_offer_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare tn text; pn text; ev text; owner uuid; role_name text;
begin
 select t.name,t.owner_id into tn,owner from public.plg_teams t where t.id=new.team_id and t.event_id=new.event_id;
 if tn is null then return new; end if;
 select name into ev from public.plg_events where id=new.event_id;
 pn:=coalesce(public.player_name(new.user_id),'Player');
 role_name:=case new.role when 'gm' then 'GM' when 'agm' then 'AGM' else 'Player' end;
 if tg_op='INSERT' and new.status='pending' then
  perform public.discord_plg_enqueue(new.event_id,'offer:'||new.id||':dm','dm',new.user_id,'Pro League offer',
    tn||' has offered you a '||role_name||' position in '||ev||'. Visit the Pro League website to accept or decline.',new.id,true);
 elsif tg_op='UPDATE' and old.status='pending' and new.status='accepted' then
  perform public.discord_plg_enqueue(new.event_id,'accepted:'||new.id||':post','post',null,
    case when new.role='player' then 'Player signing' else 'Management appointment' end,
    pn||' has accepted an offer to join '||tn||' as '||role_name||' in '||ev||'.',new.id,false);
  perform public.discord_plg_enqueue(new.event_id,'accepted:'||new.id||':player','dm',new.user_id,'Offer accepted',
    'You have joined '||tn||' as '||role_name||' in '||ev||'.',new.id,false);
  if owner is distinct from new.user_id then
   perform public.discord_plg_enqueue(new.event_id,'accepted:'||new.id||':owner','dm',owner,'Roster update',
    pn||' has accepted your team''s '||role_name||' offer.',new.id,false);
  end if;
 end if;
 return new;
end $$;
create trigger discord_plg_offer_notice after insert or update of status on public.plg_offers
 for each row execute function public.discord_plg_offer_notice();

create function public.discord_plg_release_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare tn text; pn text; ev text;
begin
 select t.name into tn from public.plg_teams t where t.id=new.team_id and t.event_id=new.event_id;
 if tn is null then return new; end if;
 select name into ev from public.plg_events where id=new.event_id;
 pn:=coalesce(public.player_name(new.user_id),'Player');
 perform public.discord_plg_enqueue(new.event_id,'release:'||new.id||':post','post',null,'Player release',pn||' has been released by '||tn||' in '||ev||'.');
 perform public.discord_plg_enqueue(new.event_id,'release:'||new.id||':dm','dm',new.user_id,'Roster update','You have been released by '||tn||' in '||ev||'. Check your event eligibility on the website.');
 return new;
end $$;
create trigger discord_plg_release_notice after insert on public.plg_releases for each row execute function public.discord_plg_release_notice();

create function public.discord_plg_claim()
returns table(id bigint,event_id bigint,kind text,recipient text,channel_id text,title text,body text)
language plpgsql security definer set search_path='' as $$
begin
 -- Old/disabled/test/event-switched/withdrawn offers are not delivered or backfilled.
 update public.discord_plg_jobs j set status='cancelled',finished_at=now(),result='Expired or no longer eligible'
 where j.status='pending' and (j.created_at<now()-interval '24 hours' or not exists(
 select 1 from public.plg_events e join public.discord_automation_settings s on s.id and s.plg_event_id=e.id
 where e.id=j.event_id and e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)
 and s.plg_sync and case j.kind when 'post' then s.plg_posts else s.plg_dms end
 ) or (j.require_pending and not exists(select 1 from public.plg_offers o where o.id=j.offer_id and o.event_id=j.event_id and o.status='pending')));
 return query with claimed as (
  update public.discord_plg_jobs j set status='processing' where j.id=(
   select q.id from public.discord_plg_jobs q where q.status='pending' and
    (q.kind='dm' or exists(select 1 from public.discord_plg_resources m where m.resource_key='channel:transactions'))
   order by q.id limit 1 for update of q skip locked
  ) returning j.*
 ) select c.id,c.event_id,c.kind,p.discord_id,m.discord_id,c.title,c.body
 from claimed c left join public.profiles p on p.id=c.recipient_id
 left join public.discord_plg_resources m on m.resource_key='channel:transactions';
end $$;
create function public.discord_plg_validate(p_id bigint,p_recipient text,p_channel text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select 1 from public.discord_plg_jobs j join public.plg_events e on e.id=j.event_id
 join public.discord_automation_settings s on s.id and s.plg_event_id=e.id
 where j.id=p_id and j.status='processing' and j.created_at>=now()-interval '24 hours'
 and e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)
 and s.plg_sync and (case j.kind when 'dm' then s.plg_dms and exists(select 1 from public.profiles p where p.id=j.recipient_id and p.discord_id=p_recipient and p.discord_id ~ '^[0-9]{15,20}$')
 else s.plg_posts and exists(select 1 from public.discord_plg_resources m where m.resource_key='channel:transactions' and m.discord_id=p_channel) end)
 and (not j.require_pending or exists(select 1 from public.plg_offers o where o.id=j.offer_id and o.event_id=j.event_id and o.status='pending'))
 )
$$;
create function public.discord_plg_finish(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed','cancelled') then raise exception 'Invalid status'; end if;
 update public.discord_plg_jobs set status=p_status,finished_at=now(),result=left(p_result,500) where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_save_plg_messages(boolean,boolean,boolean,text),public.discord_plg_enqueue(bigint,text,text,uuid,text,text,bigint,boolean),public.discord_plg_offer_notice(),public.discord_plg_release_notice(),public.discord_plg_claim(),public.discord_plg_validate(bigint,text,text),public.discord_plg_finish(bigint,text,text) from public,anon,authenticated;
grant execute on function public.discord_save_plg_messages(boolean,boolean,boolean,text) to authenticated;
grant execute on function public.discord_plg_claim(),public.discord_plg_validate(bigint,text,text),public.discord_plg_finish(bigint,text,text) to service_role;
