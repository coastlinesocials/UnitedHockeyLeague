-- Auditable, explicitly requested Discord administration jobs.
create table if not exists public.discord_admin_jobs (
 id bigint generated always as identity primary key,
 action text not null check(action in ('role_create','role_edit','channel_create','channel_rename','member_lookup','member_role','channel_access','team_mapping','sync_now')),
 payload jsonb not null,
 status text not null default 'pending' check(status in ('pending','processing','completed','failed')),
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 result jsonb
);
alter table public.discord_admin_jobs enable row level security;
revoke all on public.discord_admin_jobs from anon,authenticated;
grant select on public.discord_admin_jobs to authenticated;
grant select,update on public.discord_admin_jobs to service_role;
drop policy if exists discord_admin_jobs_lead on public.discord_admin_jobs;
create policy discord_admin_jobs_lead on public.discord_admin_jobs for select to authenticated using(public.is_lead());
create or replace function public.discord_request_admin(p_action text,p_payload jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>4000 then raise exception 'Invalid request'; end if;
 if p_action='team_mapping' and exists(select 1 from public.discord_automation_settings where id and team_sync) then raise exception 'Disable team sync before editing mappings'; end if;
 if exists(select 1 from public.discord_admin_jobs where status='pending' and created_at>now()-interval '10 minutes' and created_by=auth.uid() and action=p_action and payload=p_payload) then raise exception 'Identical request already pending'; end if;
 insert into public.discord_admin_jobs(action,payload) values(p_action,p_payload) returning id into jid;
 return jid;
end $$;
create or replace function public.discord_claim_admin() returns setof public.discord_admin_jobs language plpgsql security definer set search_path='' as $admin_claim$
begin
 update public.discord_admin_jobs set status='failed',finished_at=now(),result=jsonb_build_object('message','Request expired before processing') where status='pending' and created_at<=now()-interval '10 minutes';
 return query update public.discord_admin_jobs set status='processing' where id=(select id from public.discord_admin_jobs where status='pending' and created_at>now()-interval '10 minutes' order by id limit 1 for update skip locked) returning *;
end $admin_claim$;
create or replace function public.discord_finish_admin(p_id bigint,p_status text,p_result jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('completed','failed') then raise exception 'Invalid result'; end if;
 update public.discord_admin_jobs set status=p_status,result=p_result,finished_at=now() where id=p_id and status='processing';
end $$;
create or replace function public.discord_find_linked_players(p_search text) returns table(discord_id text,player text,signup_status text,teams text[],management text[]) language sql stable security definer set search_path='' as $$
 select p.discord_id,coalesce(p.gamertag,p.discord_name,'Player'),
 (select s.status from public.signups s where s.season_id='s9' and s.user_id=p.id),
 array(select t.name from public.teams t join public.roster_spots r on r.team_id=t.id where t.season_id='s9' and r.user_id=p.id),
 array(select t.name||' ('||m.role||')' from public.teams t join public.team_staff m on m.team_id=t.id where t.season_id='s9' and m.user_id=p.id)
 from public.profiles p where public.is_lead() and p.discord_id ~ '^[0-9]{15,20}$' and char_length(trim(p_search))>=2 and (strpos(lower(coalesce(p.gamertag,'')),lower(trim(p_search)))>0 or strpos(lower(coalesce(p.discord_name,'')),lower(trim(p_search)))>0 or p.discord_id=p_search)
 order by coalesce(p.gamertag,p.discord_name,'Player') limit 30
$$;
create or replace function public.discord_update_team_mapping(p_team text,p_player text,p_management text) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.discord_automation_settings where id and team_sync) then raise exception 'Disable team sync before editing mappings'; end if;
 if p_player=p_management or exists(select 1 from public.discord_team_roles where team_name<>p_team and (player_role in (p_player,p_management) or management_role in (p_player,p_management))) then raise exception 'Roles must be unique across mappings'; end if;
 if not exists(select 1 from public.discord_team_roles where team_name=p_team) then raise exception 'Unknown team'; end if;
 update public.discord_team_roles set player_role=p_player,management_role=p_management where team_name=p_team;
end $$;
revoke execute on function public.discord_request_admin(text,jsonb),public.discord_claim_admin(),public.discord_finish_admin(bigint,text,jsonb),public.discord_find_linked_players(text),public.discord_update_team_mapping(text,text,text) from public,anon,authenticated;
grant execute on function public.discord_request_admin(text,jsonb),public.discord_find_linked_players(text) to authenticated;
grant execute on function public.discord_claim_admin(),public.discord_finish_admin(bigint,text,jsonb),public.discord_update_team_mapping(text,text,text) to service_role;
