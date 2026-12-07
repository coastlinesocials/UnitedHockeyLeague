-- Preserve existing consent, opt-out, cooldown and manual-ID workflow.
alter table public.discord_dm_campaigns add column audience text not null default 'manual'
 check(audience in ('manual','linked_not_registered','linked_free_agent','linked_no_team','unlinked','history_verified','all_opted_in'));

create function public.discord_campaign_audience_match(p_id text,p_season text,p_audience text) returns boolean
language sql stable security definer set search_path='' as $$
 with p as (select id from public.profiles where discord_id=p_id),
 flags as (select
   exists(select 1 from p) as linked,
   exists(select 1 from p join public.signups s on s.user_id=p.id where s.season_id=p_season and s.status not in ('withdrawn','declined')) as registered,
   (exists(select 1 from p join public.roster_spots r on r.user_id=p.id where r.season_id=p_season)
    or exists(select 1 from p join public.team_staff m on m.user_id=p.id join public.teams t on t.id=m.team_id where t.season_id=p_season)) as on_team,
   exists(select 1 from p join public.legacy_players l on l.claimed_by=p.id) as history_verified)
 select case p_audience
  when 'manual' then not registered and not on_team
  when 'linked_not_registered' then linked and not registered and not on_team
  when 'linked_free_agent' then linked and registered and not on_team
  when 'linked_no_team' then linked and not on_team
  when 'unlinked' then not linked
  when 'history_verified' then history_verified and not registered and not on_team
  when 'all_opted_in' then true
  else false end from flags
$$;
create function public.discord_campaign_audience_reason(p_id text,p_season text,p_audience text,p_current bigint default null) returns text
language sql stable security definer set search_path='' as $$
 select case
 when not exists(select 1 from public.seasons s where s.id=p_season and not s.is_test and s.signups_open) then 'Registration is not open'
 when not exists(select 1 from public.discord_recruitment_preferences p where p.discord_id=p_id and p.allowed) then 'No recorded recruitment permission'
 when exists(select 1 from public.profiles p join public.bans b on b.user_id=p.id where p.discord_id=p_id) then 'Banned account'
 when exists(select 1 from public.profiles p join public.test_players t on t.user_id=p.id where p.discord_id=p_id) then 'Test account'
 when (select count(*) from public.profiles p where p.discord_id=p_id)>1 then 'Ambiguous linked account'
 when not public.discord_campaign_audience_match(p_id,p_season,p_audience) then 'Does not match audience'
 when exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.discord_id=p_id and not c.is_preview and r.status in ('processing','sent') and c.created_at>now()-interval '7 days'
 and (p_current is null or r.id<>p_current)) then 'Recently contacted'
 else null end
$$;

create function public.discord_preview_campaign_audience(p_season text,p_audience text,p_ids text[] default '{}')
returns table(discord_id text,player text,reason text)
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_audience is null or p_audience not in ('manual','linked_not_registered','linked_free_agent','linked_no_team','unlinked','history_verified','all_opted_in') then raise exception 'Invalid audience'; end if;
 if not exists(select 1 from public.seasons s where s.id=p_season and not s.is_test and s.signups_open) then raise exception 'Select a live season with registration open'; end if;
 if p_audience='manual' then
  if coalesce(cardinality(p_ids),0) not between 1 and 100 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[0-9]{15,20}$') then raise exception 'Provide 1 to 100 valid Discord IDs'; end if;
  return query select x,coalesce((select coalesce(nullif(p.gamertag,''),p.discord_name) from public.profiles p where p.discord_id=x limit 1),x),public.discord_campaign_audience_reason(x,p_season,p_audience,null) from (select distinct unnest(p_ids) x) a order by x;
 else
  return query select pref.discord_id,coalesce((select coalesce(nullif(p.gamertag,''),p.discord_name) from public.profiles p where p.discord_id=pref.discord_id limit 1),pref.discord_id),null::text
  from public.discord_recruitment_preferences pref
  where pref.allowed and public.discord_campaign_audience_reason(pref.discord_id,p_season,p_audience,null) is null
  order by pref.discord_id limit 100;
 end if;
end $$;

create function public.discord_queue_campaign_audience(p_season text,p_audience text,p_ids text[],p_title text,p_body text,p_color text,p_test boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare cid bigint; n integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_audience is null or p_audience not in ('manual','linked_not_registered','linked_free_agent','linked_no_team','unlinked','history_verified','all_opted_in') then raise exception 'Invalid audience'; end if;
 if p_test then return public.discord_queue_campaign(p_season,'{}',p_title,p_body,p_color,true); end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 if not exists(select 1 from public.seasons where id=p_season and not is_test and signups_open) then raise exception 'Select a live season with registration open'; end if;
 if coalesce(length(trim(p_title)),0) not between 1 and 256 or coalesce(length(trim(p_body)),0) not between 1 and 3500 or coalesce(p_color,'') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid message'; end if;
 if coalesce(cardinality(p_ids),0) not between 1 and 100 or exists(select 1 from unnest(p_ids) x where x is null or x !~ '^[0-9]{15,20}$') then raise exception 'Provide 1 to 100 previewed Discord IDs'; end if;
 perform pg_advisory_xact_lock(827501);
 if exists(select 1 from public.discord_dm_campaigns c where not c.is_preview and c.cancelled_at is null and exists(select 1 from public.discord_dm_recipients r where r.campaign_id=c.id and r.status in ('pending','processing'))) then raise exception 'Finish or cancel the current campaign first'; end if;
 insert into public.discord_dm_campaigns(season_id,title,body,color,created_by,is_preview,audience) values(p_season,trim(p_title),trim(p_body),p_color,auth.uid(),false,p_audience) returning id into cid;
 insert into public.discord_dm_recipients(campaign_id,discord_id)
 select cid,x from (select distinct unnest(p_ids) x) a where public.discord_campaign_audience_reason(x,p_season,p_audience,null) is null;
 get diagnostics n=row_count;
 if n=0 then raise exception 'No eligible recipients'; end if;
 return cid;
end $$;

create or replace function public.discord_claim_campaign_dm() returns table(id bigint,discord_id text,title text,body text,color text,is_preview boolean)
language plpgsql security definer set search_path='' as $$
declare rid bigint;
begin
 perform pg_advisory_xact_lock(827501);
 update public.discord_dm_recipients set status='failed',result='Delivery outcome unknown; not retried',finished_at=now() where status='processing' and claimed_at<now()-interval '5 minutes';
 if exists(select 1 from public.discord_dm_recipients where status='processing' or claimed_at>now()-interval '20 seconds') then return; end if;
 update public.discord_dm_recipients r set status='skipped',result=public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id),finished_at=now()
 from public.discord_dm_campaigns c where r.campaign_id=c.id and r.status='pending' and not c.is_preview and public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id) is not null;
 select r.id into rid from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.status='pending' and c.cancelled_at is null order by c.is_preview desc,r.id limit 1 for update of r skip locked;
 if rid is null then return; end if;
 update public.discord_dm_recipients r set status='processing',claimed_at=now() where r.id=rid;
 return query select r.id,r.discord_id,c.title,c.body,c.color,c.is_preview from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id where r.id=rid;
end $$;
create or replace function public.discord_validate_campaign_dm(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.discord_dm_recipients r join public.discord_dm_campaigns c on c.id=r.campaign_id
 where r.id=p_id and r.status='processing' and c.cancelled_at is null
 and (c.is_preview or public.discord_campaign_audience_reason(r.discord_id,c.season_id,c.audience,r.id) is null))
$$;
revoke execute on function public.discord_campaign_audience_match(text,text,text),public.discord_campaign_audience_reason(text,text,text,bigint),public.discord_preview_campaign_audience(text,text,text[]),public.discord_queue_campaign_audience(text,text,text[],text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.discord_preview_campaign_audience(text,text,text[]),public.discord_queue_campaign_audience(text,text,text[],text,text,text,boolean) to authenticated;
