-- Opt-in nickname reconciliation, independent of role or message automation.
alter table public.discord_automation_settings
  add column nickname_sync boolean not null default false,
  add column nickname_exempt_roles text[] not null default '{}';
alter table public.discord_bot_state
  add column nickname_supported boolean not null default false,
  add column nickname_capability_at timestamptz,
  add column nickname_manage_permission boolean not null default false,
  add column nickname_preview jsonb not null default '{}';

create table public.discord_nickname_jobs (
  id bigint generated always as identity primary key,
  discord_id text check (discord_id ~ '^[0-9]{15,20}$'),
  preview boolean not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  status text not null default 'pending' check (status in ('pending','processing','completed','failed')),
  result jsonb
);
create unique index discord_nickname_one_pending
  on public.discord_nickname_jobs(coalesce(discord_id,''),preview) where status='pending';
create table public.discord_nickname_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null check(source in ('automatic','rejoin','manual')),
  job_id bigint references public.discord_nickname_jobs(id) on delete set null,
  result jsonb not null
);
create index discord_nickname_runs_time on public.discord_nickname_runs(created_at);
alter table public.discord_nickname_jobs enable row level security;
alter table public.discord_nickname_runs enable row level security;
revoke all on public.discord_nickname_jobs,public.discord_nickname_runs from public,anon,authenticated;
grant select on public.discord_nickname_jobs,public.discord_nickname_runs to authenticated;
grant select on public.discord_nickname_jobs,public.discord_nickname_runs to service_role;
create policy nickname_jobs_lead on public.discord_nickname_jobs for select to authenticated using(public.is_lead());
create policy nickname_runs_lead on public.discord_nickname_runs for select to authenticated using(public.is_lead());

-- One scalar snapshot avoids PostgREST row truncation. A single member can be
-- revalidated against the current settings and profile immediately before a write.
create function public.discord_nickname_snapshot(p_discord_id text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'enabled',s.nickname_sync,'exempt_roles',s.nickname_exempt_roles,
   'members',coalesce((
     select jsonb_agg(jsonb_build_object('discord_id',p.discord_id,'gamertag',p.gamertag,
       'platform',p.platform,'xbox_gt',p.xbox_gt,'psn_id',p.psn_id) order by p.discord_id,p.id)
     from public.profiles p
     where p.discord_id ~ '^[0-9]{15,20}$' and (p_discord_id is null or p.discord_id=p_discord_id)
       and not exists(select 1 from public.test_players t where t.user_id=p.id)
       and not exists(select 1 from public.bans b where b.user_id=p.id)
   ),'[]'::jsonb)
 ) from public.discord_automation_settings s where s.id;
$$;

create function public.discord_save_nickname_settings(p_enabled boolean,p_exempt_roles text[])
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_enabled is null or p_exempt_roles is null or cardinality(p_exempt_roles)>100
   or exists(select 1 from unnest(p_exempt_roles) r where r is null or r !~ '^[0-9]{15,20}$')
 then raise exception 'Invalid nickname settings'; end if;
 if p_enabled and not exists(select 1 from public.discord_bot_state s where s.id
   and s.heartbeat>now()-interval '3 minutes' and s.nickname_supported and s.nickname_capability_at>now()-interval '3 minutes' and not s.dry_run
   and s.member_intent and s.nickname_manage_permission)
 then raise exception 'Nickname-capable live bot, Server Members Intent and Manage Nicknames required'; end if;
 update public.discord_automation_settings set nickname_sync=p_enabled,
   nickname_exempt_roles=array(select distinct r from unnest(p_exempt_roles) r order by r),updated_at=now() where id;
 -- Disabling is a kill switch. Unsent apply requests cannot execute later after re-enable.
 if not p_enabled then
  update public.discord_nickname_jobs set status='failed',finished_at=now(),
    result=jsonb_build_object('error','Nickname synchronization disabled') where status='pending' and not preview;
 end if;
end $$;

create function public.discord_request_nickname_sync(p_discord_id text,p_preview boolean)
returns bigint language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_preview is null or (p_discord_id is not null and p_discord_id !~ '^[0-9]{15,20}$') then raise exception 'Invalid nickname request'; end if;
 if not exists(select 1 from public.discord_bot_state s where s.id and s.nickname_supported and s.nickname_capability_at>now()-interval '3 minutes'
   and s.member_intent and s.heartbeat>now()-interval '3 minutes'
   and (p_preview or (not s.dry_run and s.nickname_manage_permission))) then raise exception 'Nickname-capable bot and Server Members Intent required'; end if;
 perform 1 from public.discord_automation_settings where id for update;
 if not p_preview and not exists(select 1 from public.discord_automation_settings where id and nickname_sync) then raise exception 'Enable nickname synchronization first'; end if;
 if p_discord_id is not null and not exists(select 1 from public.profiles p where p.discord_id=p_discord_id
   and not exists(select 1 from public.test_players t where t.user_id=p.id)
   and not exists(select 1 from public.bans b where b.user_id=p.id)) then raise exception 'No eligible linked account'; end if;
 if exists(select 1 from public.discord_nickname_jobs where status in ('pending','processing') and preview=p_preview and discord_id is not distinct from p_discord_id) then raise exception 'Identical nickname request already pending'; end if;
 insert into public.discord_nickname_jobs(discord_id,preview) values(p_discord_id,p_preview) returning id into jid;
 return jid;
end $$;

create function public.discord_claim_nickname_job()
returns setof public.discord_nickname_jobs language plpgsql security definer set search_path='' as $$
begin
 update public.discord_nickname_jobs set status='failed',finished_at=now(),
   result=jsonb_build_object('error','Request expired; submit a new request')
 where (status='pending' and created_at<now()-interval '10 minutes')
    or (status='processing' and claimed_at<now()-interval '30 minutes');
 return query update public.discord_nickname_jobs set status='processing',claimed_at=now()
 where id=(select j.id from public.discord_nickname_jobs j where j.status='pending'
   and (j.preview or exists(select 1 from public.discord_automation_settings where id and nickname_sync))
   order by j.id limit 1 for update skip locked) returning *;
end $$;

create function public.discord_finish_nickname_run(p_job bigint,p_source text,p_result jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_source not in ('automatic','manual','rejoin') or p_result is null or jsonb_typeof(p_result)<>'object'
 then raise exception 'Invalid nickname run'; end if;
 if p_job is not null then
  update public.discord_nickname_jobs set status=case when coalesce(p_result->>'error','')<>'' or coalesce((p_result->>'failed')::int,0)>0 then 'failed' else 'completed' end,
    finished_at=now(),result=p_result where id=p_job and status='processing';
 end if;
 update public.discord_bot_state set nickname_preview=p_result where id;
 if p_source='manual' or coalesce((p_result->>'applied')::int,0)>0 or coalesce((p_result->>'failed')::int,0)>0 or coalesce(p_result->>'error','')<>'' then
  insert into public.discord_nickname_runs(source,job_id,result) values(p_source,p_job,p_result);
 end if;
 delete from public.discord_nickname_runs where created_at<now()-interval '30 days';
 delete from public.discord_nickname_jobs where finished_at<now()-interval '30 days';
end $$;

revoke execute on function public.discord_nickname_snapshot(text),public.discord_save_nickname_settings(boolean,text[]),public.discord_request_nickname_sync(text,boolean),public.discord_claim_nickname_job(),public.discord_finish_nickname_run(bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.discord_save_nickname_settings(boolean,text[]),public.discord_request_nickname_sync(text,boolean) to authenticated;
grant execute on function public.discord_nickname_snapshot(text),public.discord_claim_nickname_job(),public.discord_finish_nickname_run(bigint,text,jsonb) to service_role;
