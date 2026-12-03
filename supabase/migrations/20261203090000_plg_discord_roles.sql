-- Pro League Discord synchronization. Opt-in separately from UHL.
alter table public.discord_automation_settings add column plg_sync boolean not null default false,
 add column plg_event_id bigint references public.plg_events(id) on delete set null;
alter table public.discord_bot_state add column plg_preview jsonb not null default '{}';
create table public.discord_plg_resources (
 resource_key text primary key check(resource_key ~ '^(role:(staff|participant|owner|management|team:[0-9]+)|channel:(category|staff|announcements|management|shoutbox|scrims))$'),
 discord_id text not null unique check(discord_id ~ '^[0-9]{15,20}$'),
 created_at timestamptz not null default now()
);
alter table public.discord_plg_resources enable row level security;
revoke all on public.discord_plg_resources from public,anon,authenticated;
grant select,insert,delete on public.discord_plg_resources to service_role;

create function public.discord_plg_select(p_event bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform 1 from public.discord_automation_settings where id for update;
 if exists(select 1 from public.discord_automation_settings where id and plg_sync) then raise exception 'Disable Pro League sync before changing event'; end if;
 if p_event is not null and not exists(select 1 from public.plg_events e where e.id=p_event and e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)) then raise exception 'Choose an active real Pro League event'; end if;
 update public.discord_automation_settings set plg_event_id=p_event,updated_at=now() where id;
 update public.discord_bot_state set plg_preview='{}'::jsonb where id;
end $$;

create function public.discord_set_plg_sync(p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare chosen bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 select plg_event_id into chosen from public.discord_automation_settings where id for update;
 if p_enabled and not exists(select 1 from public.discord_bot_state s where s.id and not s.dry_run and s.member_intent and s.heartbeat>now()-interval '3 minutes' and s.plg_preview->>'ready'='true' and (s.plg_preview->>'event_id')::bigint is not distinct from chosen and (s.plg_preview->>'at')::timestamptz>now()-interval '5 minutes') then raise exception 'A fresh successful Pro League preview from the live bot is required'; end if;
 update public.discord_automation_settings set plg_sync=p_enabled,updated_at=now() where id;
end $$;

-- One complete snapshot, not a paginated client query. Only explicitly selected real event
-- can have participant/team effects. PLG staff assignments are independent of event selection.
create function public.discord_plg_snapshot()
returns jsonb language sql stable security definer set search_path='' as $$
 with selected as (
  select e.id from public.plg_events e join public.discord_automation_settings s on s.id and s.plg_event_id=e.id
  where e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)
 ), active_teams as (
  select t.id,t.name,t.event_id from public.plg_teams t join selected s on s.id=t.event_id
  where t.status<>'disqualified'
 ), membership as (
  select r.user_id,r.team_id,r.role from public.plg_rosters r join active_teams t on t.id=r.team_id and t.event_id=r.event_id
  where not exists(select 1 from public.bans b where b.user_id=r.user_id)
 ), eligible as (
  select en.user_id from public.plg_entries en join selected s on s.id=en.event_id
  where not exists(select 1 from public.bans b where b.user_id=en.user_id)
 ), desired as (
  select p.discord_id,
   exists(select 1 from public.plg_staff st where st.user_id=p.id) as staff,
   exists(select 1 from eligible x where x.user_id=p.id) as participant,
   exists(select 1 from membership m where m.user_id=p.id and m.role='owner') as owner,
   exists(select 1 from membership m where m.user_id=p.id and m.role in ('gm','agm')) as management,
   array(select m.team_id from membership m join active_teams t on t.id=m.team_id where m.user_id=p.id and nullif(trim(t.name),'') is not null order by m.team_id) as teams
  from public.profiles p where p.discord_id ~ '^[0-9]{15,20}$'
   and (exists(select 1 from eligible x where x.user_id=p.id) or exists(select 1 from public.plg_staff st where st.user_id=p.id))
 )
 select jsonb_build_object(
  'event_id',(select plg_event_id from public.discord_automation_settings where id),
  'active_event',(select id from selected),
  'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'status',e.status) order by e.id desc) from public.plg_events e where e.status in ('open','locked','published') and not coalesce((to_jsonb(e)->>'is_test')::boolean,false)),'[]'::jsonb),
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) order by t.id) from active_teams t where nullif(trim(t.name),'') is not null),'[]'::jsonb),
  'members',coalesce((select jsonb_agg(to_jsonb(d) order by d.discord_id) from desired d),'[]'::jsonb)
 )
$$;
revoke execute on function public.discord_plg_select(bigint),public.discord_set_plg_sync(boolean),public.discord_plg_snapshot() from public,anon,authenticated;
grant execute on function public.discord_plg_select(bigint),public.discord_set_plg_sync(boolean) to authenticated;
grant execute on function public.discord_plg_snapshot() to service_role;
