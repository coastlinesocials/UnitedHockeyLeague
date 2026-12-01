-- Consent-based recruitment campaigns, separate from transactional DMs.
create table public.discord_recruitment_preferences (
 discord_id text primary key check(discord_id ~ '^[0-9]{15,20}$'),
 allowed boolean not null, evidence text not null,
 updated_at timestamptz not null default now(), updated_by uuid
);
create table public.discord_dm_campaigns (
 id bigint generated always as identity primary key,
 season_id text not null references public.seasons(id) on delete restrict,
 title text not null check(length(title) between 1 and 256),
 body text not null check(length(body) between 1 and 3500),
 color text not null check(color ~ '^#[0-9a-fA-F]{6}$'),
 created_by uuid not null, created_at timestamptz not null default now(),
 cancelled_at timestamptz, is_preview boolean not null default false
);
create table public.discord_dm_recipients (
 id bigint generated always as identity primary key,
 campaign_id bigint not null references public.discord_dm_campaigns(id) on delete cascade,
 discord_id text not null check(discord_id ~ '^[0-9]{15,20}$'),
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','skipped','cancelled')),
 result text, claimed_at timestamptz, finished_at timestamptz,
 unique(campaign_id,discord_id)
);
create index discord_dm_pending on public.discord_dm_recipients(id) where status='pending';
alter table public.discord_recruitment_preferences enable row level security;
alter table public.discord_dm_campaigns enable row level security;
alter table public.discord_dm_recipients enable row level security;
revoke all on public.discord_recruitment_preferences,public.discord_dm_campaigns,public.discord_dm_recipients from public,anon,authenticated;
grant select on public.discord_dm_campaigns,public.discord_dm_recipients to authenticated;
create policy campaign_lead_read on public.discord_dm_campaigns for select to authenticated using(public.is_lead());
create policy campaign_recipient_lead_read on public.discord_dm_recipients for select to authenticated using(public.is_lead());

create function public.discord_recruitment_reason(p_id text,p_season text) returns text
language sql stable security definer set search_path='' as $$
 select case
 when not exists(select 1 from public.seasons s where s.id=p_season and not s.is_test and s.signups_open) then 'Registration is not open'
 when not exists(select 1 from public.discord_recruitment_preferences p where p.discord_id=p_id and p.allowed) then 'No recorded recruitment permission'
 when exists(select 1 from public.profiles p join public.bans b on b.user_id=p.id where p.discord_id=p_id) then 'Banned account'
 when exists(select 1 from public.profiles p join public.signups s on s.user_id=p.id where p.discord_id=p_id and s.season_id=p_season and s.status not in ('withdrawn','declined')) then 'Already registered'
 when exists(select 1 from public.profiles p join public.roster_spots r on r.user_id=p.id where p.discord_id=p_id and r.season_id=p_season) then 'Already rostered'
 when exists(select 1 from public.profiles p join public.team_staff m on m.user_id=p.id join public.teams t on t.id=m.team_id where p.discord_id=p_id and t.season_id=p_season) then 'Already managing a team'
 when exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.discord_id=p_id and not c.is_preview and r.status in ('processing','sent') and c.created_at>now()-interval '7 days') then 'Recently contacted'
 else null end
$$;
create function public.discord_import_recruitment_permission(p_ids text[],p_evidence text) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 100 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[0-9]{15,20}$') then raise exception 'Provide 1 to 100 valid Discord IDs'; end if;
 if length(trim(coalesce(p_evidence,''))) not between 12 and 500 then raise exception 'Describe the documented prior permission'; end if;
 insert into public.discord_recruitment_preferences(discord_id,allowed,evidence,updated_by)
 select distinct x,true,trim(p_evidence),auth.uid() from unnest(p_ids) x
 on conflict(discord_id) do nothing; -- Never override an existing opt-out.
 get diagnostics n=row_count; return n;
end $$;
create function public.discord_my_recruitment_preference(p_allowed boolean default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare did text; v boolean;
begin
 select discord_id into did from public.profiles where id=auth.uid();
 if did is null or did !~ '^[0-9]{15,20}$' then raise exception 'Link your Discord account first'; end if;
 if p_allowed is not null then
 insert into public.discord_recruitment_preferences(discord_id,allowed,evidence,updated_by)
 values(did,p_allowed,'Player account preference',auth.uid())
 on conflict(discord_id) do update set allowed=excluded.allowed,evidence=excluded.evidence,updated_at=now(),updated_by=auth.uid();
 end if;
 select allowed into v from public.discord_recruitment_preferences where discord_id=did;
 return coalesce(v,false);
end $$;
create function public.discord_preview_campaign(p_season text,p_ids text[]) returns table(discord_id text,player text,reason text)
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 100 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[0-9]{15,20}$') then raise exception 'Provide 1 to 100 valid Discord IDs'; end if;
 return query select x,coalesce((select coalesce(nullif(p.gamertag,''),p.discord_name) from public.profiles p where p.discord_id=x limit 1),x),public.discord_recruitment_reason(x,p_season) from (select distinct unnest(p_ids) x) a order by x;
end $$;
create function public.discord_queue_campaign(p_season text,p_ids text[],p_title text,p_body text,p_color text,p_test boolean default false) returns bigint
language plpgsql security definer set search_path='' as $$
declare cid bigint; did text; n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 if not exists(select 1 from public.seasons where id=p_season and not is_test and signups_open) then raise exception 'Select a live season with registration open'; end if;
 if coalesce(length(trim(p_title)),0) not between 1 and 256 or coalesce(length(trim(p_body)),0) not between 1 and 3500 or coalesce(p_color,'') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid message'; end if;
 perform pg_advisory_xact_lock(827501);
 if p_test then
 select discord_id into did from public.profiles where id=auth.uid();
 if did is null then raise exception 'Link Discord first'; end if;
 if exists(select 1 from public.discord_dm_campaigns where created_by=auth.uid() and is_preview and created_at>now()-interval '30 seconds') then raise exception 'Test already requested recently'; end if;
 else
 if exists(select 1 from public.discord_dm_campaigns c where not c.is_preview and c.cancelled_at is null and exists(select 1 from public.discord_dm_recipients r where r.campaign_id=c.id and r.status in ('pending','processing'))) then raise exception 'Finish or cancel the current campaign first'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 100 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[0-9]{15,20}$') then raise exception 'Provide 1 to 100 valid Discord IDs'; end if;
 end if;
 insert into public.discord_dm_campaigns(season_id,title,body,color,created_by,is_preview) values(p_season,trim(p_title),trim(p_body),p_color,auth.uid(),p_test) returning id into cid;
 if p_test then
 insert into public.discord_dm_recipients(campaign_id,discord_id) values(cid,did);
 else
 insert into public.discord_dm_recipients(campaign_id,discord_id)
 select cid,x from (select distinct unnest(p_ids) x) a where public.discord_recruitment_reason(x,p_season) is null;
 get diagnostics n=row_count;
 if n=0 then raise exception 'No eligible recipients'; end if;
 end if;
 return cid;
end $$;
create function public.discord_cancel_campaign(p_id bigint) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 update public.discord_dm_campaigns set cancelled_at=now() where id=p_id and cancelled_at is null;
 update public.discord_dm_recipients set status='cancelled',finished_at=now(),result='Cancelled by staff' where campaign_id=p_id and status='pending';
 get diagnostics n=row_count; return n;
end $$;
create function public.discord_claim_campaign_dm() returns table(id bigint,discord_id text,title text,body text,color text,is_preview boolean)
language plpgsql security definer set search_path='' as $$
declare rid bigint;
begin
 perform pg_advisory_xact_lock(827501);
 update public.discord_dm_recipients set status='failed',result='Delivery outcome unknown; not retried',finished_at=now() where status='processing' and claimed_at<now()-interval '5 minutes';
 if exists(select 1 from public.discord_dm_recipients where status='processing' or claimed_at>now()-interval '20 seconds') then return; end if;
 update public.discord_dm_recipients r set status='skipped',result=public.discord_recruitment_reason(r.discord_id,c.season_id),finished_at=now()
 from public.discord_dm_campaigns c where r.campaign_id=c.id and r.status='pending' and not c.is_preview and public.discord_recruitment_reason(r.discord_id,c.season_id) is not null;
 select r.id into rid from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.status='pending' and c.cancelled_at is null order by c.is_preview desc,r.id limit 1 for update of r skip locked;
 if rid is null then return; end if;
 update public.discord_dm_recipients r set status='processing',claimed_at=now() where r.id=rid;
 return query select r.id,r.discord_id,c.title,c.body,c.color,c.is_preview from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.id=rid;
end $$;
create function public.discord_validate_campaign_dm(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.id=p_id and r.status='processing' and c.cancelled_at is null and (c.is_preview or (
 exists(select 1 from public.discord_recruitment_preferences p where p.discord_id=r.discord_id and p.allowed)
 and exists(select 1 from public.seasons s where s.id=c.season_id and s.signups_open and not s.is_test)
 and not exists(select 1 from public.profiles p where p.discord_id=r.discord_id and (
 exists(select 1 from public.bans b where b.user_id=p.id) or
 exists(select 1 from public.signups s where s.user_id=p.id and s.season_id=c.season_id and s.status not in ('withdrawn','declined')) or
 exists(select 1 from public.roster_spots z where z.user_id=p.id and z.season_id=c.season_id) or
 exists(select 1 from public.team_staff m join public.teams t on t.id=m.team_id where m.user_id=p.id and t.season_id=c.season_id)
 )))))
$$;
create function public.discord_finish_campaign_dm(p_id bigint,p_status text,p_result text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','failed','skipped') then raise exception 'Invalid delivery result'; end if;
 update public.discord_dm_recipients set status=p_status,result=left(p_result,300),finished_at=now() where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_recruitment_reason(text,text),public.discord_import_recruitment_permission(text[],text),public.discord_my_recruitment_preference(boolean),public.discord_preview_campaign(text,text[]),public.discord_queue_campaign(text,text[],text,text,text,boolean),public.discord_cancel_campaign(bigint),public.discord_claim_campaign_dm(),public.discord_validate_campaign_dm(bigint),public.discord_finish_campaign_dm(bigint,text,text) from public,anon,authenticated;
grant execute on function public.discord_import_recruitment_permission(text[],text),public.discord_my_recruitment_preference(boolean),public.discord_preview_campaign(text,text[]),public.discord_queue_campaign(text,text[],text,text,text,boolean),public.discord_cancel_campaign(bigint) to authenticated;
grant execute on function public.discord_claim_campaign_dm(),public.discord_validate_campaign_dm(bigint),public.discord_finish_campaign_dm(bigint,text,text) to service_role;
