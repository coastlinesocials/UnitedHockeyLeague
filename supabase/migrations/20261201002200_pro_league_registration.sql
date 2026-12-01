-- Independent registration position; players need not sign up for the traditional UHL season.
alter table public.plg_entries add column primary_pos text check(primary_pos in ('C','LW','RW','LD','RD','G'));
drop function public.plg_join(bigint);
create function public.plg_join(p_event bigint,p_position text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.plg_require_open(p_event);
 if not exists(select 1 from public.profiles where id=auth.uid() and nullif(trim(gamertag),'') is not null) then raise exception 'Set your gamertag on My account first'; end if;
 if p_position is null or p_position not in ('C','LW','RW','LD','RD','G') then raise exception 'Choose your event position';end if;
 insert into public.plg_entries(event_id,user_id,primary_pos) values(p_event,auth.uid(),p_position) on conflict do nothing;
end $$;
revoke execute on function public.plg_join(bigint,text) from public,anon;
grant execute on function public.plg_join(bigint,text) to authenticated;
create or replace function public.plg_list() returns setof public.plg_events language sql stable security definer set search_path='' as $$
 select * from public.plg_events where status<>'draft' or public.plg_staff_access() is not null order by created_at desc
$$;
create or replace function public.plg_view(p_event bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.plg_events; me uuid:=auth.uid(); mt bigint; mr text; registered boolean;
begin
 select * into e from public.plg_events where id=p_event and (status<>'draft' or public.plg_staff_access() is not null);
 if e.id is null then raise exception 'Event not available';end if;
 select team_id,role into mt,mr from public.plg_rosters where event_id=e.id and user_id=me;
 select exists(select 1 from public.plg_entries where event_id=e.id and user_id=me) into registered;
 return jsonb_build_object('event',to_jsonb(e),'registered',registered,'my_team',mt,'my_role',mr,'team_count',(select count(*) from public.plg_teams where event_id=e.id),'player_count',(select count(*) from public.plg_entries where event_id=e.id),
 'teams',coalesce((select jsonb_agg(to_jsonb(t)-'owner_id'||jsonb_build_object('roster',coalesce((select jsonb_agg(jsonb_build_object('id',r.user_id,'name',public.player_name(r.user_id),'pos',en.primary_pos,'role',r.role) order by r.role,public.player_name(r.user_id)) from public.plg_rosters r join public.profiles p on p.id=r.user_id join public.plg_entries en on en.event_id=r.event_id and en.user_id=r.user_id where r.team_id=t.id),'[]')) order by t.id) from public.plg_teams t where t.event_id=e.id and (t.status<>'draft' or t.id=mt or public.plg_staff_access() is not null)),'[]'),
 'offers',coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('team_name',t.name,'player',public.player_name(o.user_id)) order by o.id desc) from public.plg_offers o join public.plg_teams t on t.id=o.team_id where o.event_id=e.id and o.status='pending' and (o.user_id=me or (o.team_id=mt and mr in ('owner','gm','agm')))),'[]'),
 'free_agents',case when mr in ('owner','gm','agm') and e.status='open' then coalesce((select jsonb_agg(to_jsonb(x)) from (select p.id,public.player_name(p.id) as name,en.primary_pos as pos from public.plg_entries en join public.profiles p on p.id=en.user_id where en.event_id=e.id and not exists(select 1 from public.plg_rosters r where r.event_id=e.id and r.user_id=p.id) and not exists(select 1 from public.bans b where b.user_id=p.id) and not exists(select 1 from public.plg_releases l where l.event_id=e.id and l.user_id=p.id and (e.release_rule='event' or (e.release_rule='same_team' and l.team_id=mt))) order by 2)x),'[]') else '[]'::jsonb end,
 'games',case when e.status in ('published','complete') or public.plg_staff_access() is not null then coalesce((select jsonb_agg(to_jsonb(g) order by starts_at,id) from public.plg_games g where event_id=e.id),'[]') else '[]'::jsonb end);
end $$;
