-- Role campaigns use the existing consent table and shared delivery cooldown.
-- A saved campaign has HELD recipients; only a staff-approved batch becomes pending.
alter table public.discord_bot_state add column role_campaign_capability_at timestamptz;
alter table public.discord_dm_campaigns
 add column manual_batches boolean not null default false,
 add column paused boolean not null default false,
 add column include_roles text[] not null default '{}',
 add column exclude_roles text[] not null default '{}';
alter table public.discord_dm_recipients drop constraint discord_dm_recipients_status_check;
alter table public.discord_dm_recipients add constraint discord_dm_recipients_status_check
 check(status in ('held','pending','processing','sent','failed','skipped','cancelled'));
alter table public.discord_dm_recipients
 add column batch_no integer,
 add column approved_by uuid,
 add column approved_at timestamptz;

create table public.discord_role_campaign_previews(
 id bigint generated always as identity primary key,
 season_id text not null references public.seasons(id) on delete cascade,
 audience text not null check(audience in ('linked_not_registered','linked_free_agent','linked_no_team','unlinked','history_verified','all_opted_in')),
 include_roles text[] not null, exclude_roles text[] not null,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 claimed_at timestamptz, finished_at timestamptz,
 status text not null default 'pending' check(status in ('pending','processing','completed','failed','used')),
 result jsonb
);
alter table public.discord_role_campaign_previews enable row level security;
revoke all on public.discord_role_campaign_previews from public,anon,authenticated;
grant select on public.discord_role_campaign_previews to authenticated;
grant select on public.discord_role_campaign_previews to service_role;
create policy role_campaign_preview_owner on public.discord_role_campaign_previews for select to authenticated
 using(public.is_lead() and created_by=auth.uid());

-- Use actual contact time (not campaign creation time) for the existing cooldown.
-- Ambiguous delivery failures are also excluded for seven days.
create or replace function public.discord_campaign_audience_reason(p_id text,p_season text,p_audience text,p_current bigint default null) returns text
language sql stable security definer set search_path='' as $$
 select case
 when not exists(select 1 from public.seasons s where s.id=p_season and not s.is_test and s.signups_open) then 'Registration is not open'
 when not exists(select 1 from public.discord_recruitment_preferences p where p.discord_id=p_id and p.allowed) then 'No recorded recruitment permission'
 when exists(select 1 from public.profiles p join public.bans b on b.user_id=p.id where p.discord_id=p_id) then 'Banned account'
 when exists(select 1 from public.profiles p join public.test_players t on t.user_id=p.id where p.discord_id=p_id) then 'Test account'
 when (select count(*) from public.profiles p where p.discord_id=p_id)>1 then 'Ambiguous linked account'
 when not public.discord_campaign_audience_match(p_id,p_season,p_audience) then 'Does not match audience'
 when exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.discord_id=p_id and not c.is_preview and r.status in ('processing','sent','failed')
 and coalesce(r.finished_at,r.claimed_at,c.created_at)>now()-interval '7 days'
 and (p_current is null or r.id<>p_current)) then 'Recently contacted or attempted'
 else null end
$$;

create function public.discord_request_role_campaign_preview(p_season text,p_audience text,p_include text[],p_exclude text[]) returns bigint
language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_include is null or p_exclude is null or cardinality(p_include)+cardinality(p_exclude) not between 1 and 20
 or p_include && p_exclude or exists(select 1 from unnest(p_include||p_exclude) x where x is null or x !~ '^[0-9]{15,20}$')
 then raise exception 'Choose at least one valid role; include and exclude cannot overlap'; end if;
 if p_audience is null or p_audience not in ('linked_not_registered','linked_free_agent','linked_no_team','unlinked','history_verified','all_opted_in') then raise exception 'Invalid audience'; end if;
 if not exists(select 1 from public.seasons where id=p_season and not is_test and signups_open) then raise exception 'Select a live season with registration open'; end if;
 if not exists(select 1 from public.discord_bot_state s where s.id and s.member_intent
   and s.role_campaign_capability_at>now()-interval '3 minutes' and s.heartbeat>now()-interval '3 minutes') then raise exception 'Role campaign worker and Server Members Intent required'; end if;
 if exists(select 1 from unnest(p_include||p_exclude) x where not exists(
   select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.roles) r where s.id and r->>'id'=x and r->>'name'<>'@everyone'))
 then raise exception 'Selected role unavailable'; end if;
 perform pg_advisory_xact_lock(827501);
 if exists(select 1 from public.discord_role_campaign_previews where created_by=auth.uid() and status in ('pending','processing') and created_at>now()-interval '5 minutes') then raise exception 'A preview is already in progress'; end if;
 insert into public.discord_role_campaign_previews(season_id,audience,include_roles,exclude_roles,created_by)
 values(p_season,p_audience,p_include,p_exclude,auth.uid()) returning id into jid;
 return jid;
end $$;

create function public.discord_claim_role_campaign_preview() returns setof public.discord_role_campaign_previews
language plpgsql security definer set search_path='' as $$
begin
 update public.discord_role_campaign_previews set status='failed',finished_at=now(),result=jsonb_build_object('error','Preview expired; request again')
 where (status='pending' and created_at<now()-interval '5 minutes') or (status='processing' and claimed_at<now()-interval '5 minutes');
 return query update public.discord_role_campaign_previews set status='processing',claimed_at=now()
 where id=(select p.id from public.discord_role_campaign_previews p where p.status='pending' order by p.id limit 1 for update skip locked) returning *;
end $$;
create function public.discord_role_campaign_candidates(p_id bigint) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(pref.discord_id order by pref.discord_id),'[]'::jsonb)
 from public.discord_role_campaign_previews j cross join public.discord_recruitment_preferences pref
 where j.id=p_id and j.status='processing' and pref.allowed
 and public.discord_campaign_audience_reason(pref.discord_id,j.season_id,j.audience,null) is null
$$;
create function public.discord_finish_role_campaign_preview(p_id bigint,p_result jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_result is null or jsonb_typeof(p_result)<>'object' or octet_length(p_result::text)>1000000 then raise exception 'Invalid preview result'; end if;
 update public.discord_role_campaign_previews set status=case when coalesce(p_result->>'error','')='' then 'completed' else 'failed' end,finished_at=now(),result=p_result
 where id=p_id and status='processing';
 delete from public.discord_role_campaign_previews where created_at<now()-interval '1 day';
end $$;

create function public.discord_save_role_campaign(p_preview bigint,p_title text,p_body text,p_color text) returns bigint
language plpgsql security definer set search_path='' as $$
declare j public.discord_role_campaign_previews; cid bigint; n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if coalesce(length(trim(p_title)),0) not between 1 and 256 or coalesce(length(trim(p_body)),0) not between 1 and 3500 or coalesce(p_color,'') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid message'; end if;
 perform pg_advisory_xact_lock(827501);
 select * into j from public.discord_role_campaign_previews where id=p_preview and created_by=auth.uid()
 and status='completed' and finished_at>now()-interval '15 minutes' for update;
 if not found or jsonb_typeof(j.result->'recipients') is distinct from 'array' then raise exception 'Preview is missing or expired; request a new preview'; end if;
 if jsonb_array_length(j.result->'recipients') not between 1 and 1000 then raise exception 'No eligible recipients or preview too large'; end if;
 if exists(select 1 from public.discord_dm_campaigns c where not c.is_preview and c.cancelled_at is null
   and exists(select 1 from public.discord_dm_recipients r where r.campaign_id=c.id and r.status in ('held','pending','processing'))) then raise exception 'Finish or cancel the existing campaign first'; end if;
 insert into public.discord_dm_campaigns(season_id,audience,title,body,color,created_by,manual_batches,include_roles,exclude_roles)
 values(j.season_id,j.audience,trim(p_title),trim(p_body),p_color,auth.uid(),true,j.include_roles,j.exclude_roles) returning id into cid;
 insert into public.discord_dm_recipients(campaign_id,discord_id,status)
 select cid,x,'held' from (select distinct r->>'id' as x from jsonb_array_elements(j.result->'recipients') r) a
 where x ~ '^[0-9]{15,20}$' and public.discord_campaign_audience_reason(x,j.season_id,j.audience,null) is null;
 get diagnostics n=row_count;
 if n=0 then raise exception 'No eligible recipients remain'; end if;
 update public.discord_role_campaign_previews set status='used' where id=j.id;
 return cid;
end $$;

create function public.discord_approve_role_campaign_batch(p_campaign bigint,p_limit integer default 20) returns integer
language plpgsql security definer set search_path='' as $$
declare c public.discord_dm_campaigns; b integer; n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_limit is null or p_limit not between 1 and 20 then raise exception 'Approve between 1 and 20 recipients'; end if;
 perform pg_advisory_xact_lock(827501);
 select * into c from public.discord_dm_campaigns where id=p_campaign and manual_batches and cancelled_at is null for update;
 if not found or c.paused then raise exception 'Campaign is unavailable or paused'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and member_intent and heartbeat>now()-interval '3 minutes' and role_campaign_capability_at>now()-interval '3 minutes') then raise exception 'Live role campaign worker required'; end if;
 if not exists(select 1 from public.seasons where id=c.season_id and not is_test and signups_open) then raise exception 'Registration is not open'; end if;
 if exists(select 1 from public.discord_dm_recipients where campaign_id=c.id and status in ('pending','processing')) then raise exception 'Finish the current batch first'; end if;
 update public.discord_dm_recipients r set status='skipped',finished_at=now(),result=public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id)
 where r.campaign_id=c.id and r.status='held' and public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id) is not null;
 select coalesce(max(batch_no),0)+1 into b from public.discord_dm_recipients where campaign_id=c.id;
 update public.discord_dm_recipients set status='pending',batch_no=b,approved_by=auth.uid(),approved_at=now()
 where id in (select id from public.discord_dm_recipients where campaign_id=c.id and status='held' order by id limit p_limit);
 get diagnostics n=row_count;
 return n;
end $$;
create function public.discord_pause_role_campaign(p_campaign bigint,p_paused boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_paused is null then raise exception 'Invalid pause state'; end if;
 update public.discord_dm_campaigns set paused=p_paused where id=p_campaign and manual_batches and cancelled_at is null;
 if not found then raise exception 'Campaign unavailable'; end if;
end $$;
create or replace function public.discord_cancel_campaign(p_id bigint) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 perform pg_advisory_xact_lock(827501);
 update public.discord_dm_campaigns set cancelled_at=now() where id=p_id and cancelled_at is null;
 update public.discord_dm_recipients set status='cancelled',finished_at=now(),result='Cancelled by staff'
 where campaign_id=p_id and status in ('held','pending');
 get diagnostics n=row_count; return n;
end $$;

-- New worker gets role predicates with each claim. Older workers are restricted
-- to the legacy function, which cannot claim role-filtered recipients.
create function public.discord_claim_campaign_core(p_role_capable boolean)
returns table(id bigint,discord_id text,title text,body text,color text,is_preview boolean,include_roles text[],exclude_roles text[])
language plpgsql security definer set search_path='' as $$
declare rid bigint;
begin
 perform pg_advisory_xact_lock(827501);
 update public.discord_dm_recipients set status='failed',result='Delivery outcome unknown; not retried',finished_at=now()
 where status='processing' and claimed_at<now()-interval '5 minutes';
 if exists(select 1 from public.discord_dm_recipients where status='processing' or claimed_at>now()-interval '20 seconds') then return; end if;
 update public.discord_dm_recipients r set status='skipped',result=public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id),finished_at=now()
 from public.discord_dm_campaigns c where r.campaign_id=c.id and r.status='pending' and not c.is_preview
 and not c.paused and (not c.manual_batches or p_role_capable)
 and public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id) is not null;
 select r.id into rid from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.status='pending' and c.cancelled_at is null and not c.paused
 and (not c.manual_batches or (p_role_capable and r.approved_at is not null and r.batch_no is not null))
 order by c.is_preview desc,r.id limit 1 for update of r skip locked;
 if rid is null then return; end if;
 update public.discord_dm_recipients r set status='processing',claimed_at=now() where r.id=rid;
 return query select r.id,r.discord_id,c.title,c.body,c.color,c.is_preview,c.include_roles,c.exclude_roles
 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.id=rid;
end $$;
create or replace function public.discord_claim_campaign_dm() returns table(id bigint,discord_id text,title text,body text,color text,is_preview boolean)
language sql security definer set search_path='' as $$
 select x.id,x.discord_id,x.title,x.body,x.color,x.is_preview from public.discord_claim_campaign_core(false) x
$$;
create function public.discord_claim_campaign_dm_v2() returns table(id bigint,discord_id text,title text,body text,color text,is_preview boolean,include_roles text[],exclude_roles text[])
language sql security definer set search_path='' as $$
 select * from public.discord_claim_campaign_core(true)
$$;
create or replace function public.discord_validate_campaign_dm(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.id=p_id and r.status='processing' and c.cancelled_at is null and not c.paused
 and (not c.manual_batches or (r.approved_at is not null and r.batch_no is not null))
 and (c.is_preview or public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id) is null))
$$;
revoke execute on function public.discord_request_role_campaign_preview(text,text,text[],text[]),public.discord_claim_role_campaign_preview(),public.discord_role_campaign_candidates(bigint),public.discord_finish_role_campaign_preview(bigint,jsonb),public.discord_save_role_campaign(bigint,text,text,text),public.discord_approve_role_campaign_batch(bigint,integer),public.discord_pause_role_campaign(bigint,boolean),public.discord_claim_campaign_core(boolean),public.discord_claim_campaign_dm_v2() from public,anon,authenticated;
grant execute on function public.discord_request_role_campaign_preview(text,text,text[],text[]),public.discord_save_role_campaign(bigint,text,text,text),public.discord_approve_role_campaign_batch(bigint,integer),public.discord_pause_role_campaign(bigint,boolean) to authenticated;
grant execute on function public.discord_claim_role_campaign_preview(),public.discord_role_campaign_candidates(bigint),public.discord_finish_role_campaign_preview(bigint,jsonb),public.discord_claim_campaign_dm_v2() to service_role;

-- Protect the held queue from older campaign creation RPCs as well.
create function public.guard_campaign_held_queue() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not new.is_preview then
  perform pg_advisory_xact_lock(827501);
  if exists(select 1 from public.discord_dm_campaigns c join public.discord_dm_recipients r on r.campaign_id=c.id
    where not c.is_preview and c.cancelled_at is null and r.status in ('held','pending','processing'))
  then raise exception 'Finish or cancel the existing campaign first'; end if;
 end if;
 return new;
end $$;
create trigger discord_campaign_guard_held before insert on public.discord_dm_campaigns
 for each row execute function public.guard_campaign_held_queue();
revoke execute on function public.guard_campaign_held_queue() from public,anon,authenticated;
