-- Display aggregated regional distances rounded to 5 km, not 100 km.
-- Retain the three-player minimum and use unrounded overall distance only internally.
create function public.gd_rank_internal(gid bigint) returns table(server_id bigint,name text,priority integer,away_km integer,home_km integer,overall_km integer,away_count bigint,home_count bigint,raw_overall_km double precision)
language sql stable security definer set search_path = '' as $$
  with distances as (
    select s.id,s.name,s.priority,l.team_id,
      case when s.lat is not null and p.user_id is not null then
      6371*acos(greatest(-1::double precision,least(1::double precision,
        sin(radians(p.lat))*sin(radians(s.lat))+cos(radians(p.lat))*cos(radians(s.lat))*cos(radians(p.lon-s.lon)))))
      end km, p.user_id located
    from public.game_day_servers s cross join public.games g
    left join public.game_lineups l on l.game_id=g.id and l.team_id in(g.away_id,g.home_id)
    left join public.game_day_location p on p.user_id=l.user_id and p.updated_at>now()-interval '90 days'
    where g.id=gid and s.enabled
  ), ag as (
    select d.id,d.name,d.priority,
      avg(km) filter(where team_id=g.away_id) av,avg(km) filter(where team_id=g.home_id) hv,avg(km) ov,
      count(located) filter(where team_id=g.away_id) ac,count(located) filter(where team_id=g.home_id) hc
    from distances d cross join public.games g where g.id=gid group by d.id,d.name,d.priority
  )
  select id,name,priority,case when ac>=3 then (round(av/5)*5)::int end,
   case when hc>=3 then (round(hv/5)*5)::int end,
   case when ac>=3 and hc>=3 then (round(ov/5)*5)::int end,ac,hc,case when ac>=3 and hc>=3 then ov end from ag
$$;
revoke execute on function public.gd_rank_internal(bigint) from public,anon,authenticated;

create or replace function public.gd_rank(gid bigint) returns table(server_id bigint,name text,priority integer,away_km integer,home_km integer,overall_km integer,away_count bigint,home_count bigint)
language sql stable security definer set search_path = '' as $$
 select r.server_id,r.name,r.priority,r.away_km,r.home_km,r.overall_km,r.away_count,r.home_count
 from public.gd_rank_internal(gid) r
$$;

create or replace function public.gd_finalize(gid bigint) returns void language plpgsql security definer set search_path = '' as $$
declare g public.games%rowtype; p public.game_day_private%rowtype; cfg public.game_day_settings%rowtype; choice bigint;
begin
  select * into g from public.games where id=gid for update;
  if not found or g.status<>'scheduled' then return; end if;
  select * into cfg from public.game_day_settings;
  select * into p from public.game_day_private where game_id=gid for update;
  if not found or p.chosen_id is not null then return; end if;
  if not p.veto_closed and now()>=g.starts_at-make_interval(mins=>cfg.veto_minutes) then
    update public.game_day_private set veto_closed=true where game_id=gid;
    insert into public.game_day_audit(game_id,action) values(gid,'veto expired');
  end if;
  if now()>=g.starts_at-make_interval(mins=>cfg.choice_minutes) then
    select r.server_id into choice from public.gd_rank_internal(gid) r where r.server_id is distinct from p.veto_id
      order by r.raw_overall_km nulls last,r.priority,r.server_id limit 1;
    if choice is not null then
      update public.game_day_private set chosen_id=choice,veto_closed=true where game_id=gid;
      insert into public.game_day_audit(game_id,action,server_id) values(gid,'automatic selection',choice);
    end if;
  end if;
end $$;

create or replace function public.gd_get(gid bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.games%rowtype; p public.game_day_private%rowtype; cfg public.game_day_settings%rowtype;
  member boolean; staff boolean; opened boolean; rows jsonb; phase text;
begin
  if auth.uid() is null then return null; end if;
  select * into g from public.games where id=gid;
  if not found then return null; end if;
  member := public.on_team(g.home_id) or public.on_team(g.away_id);
  staff := coalesce(public.is_support(),false);
  if not (member or staff) or not public.schedule_visible(g.season_id) then return null; end if;
  perform public.gd_finalize(gid);
  select * into p from public.game_day_private where game_id=gid;
  select * into cfg from public.game_day_settings;
  opened := now()>=g.starts_at-make_interval(mins=>cfg.open_minutes);
  phase := case when g.status<>'scheduled' then 'closed' when p.chosen_id is not null then 'finalized'
    when not opened then 'not open' when now()>=g.starts_at then 'closed'
    when p.veto_closed then 'home selection' else 'away veto' end;
  if opened and (member or staff) then
    select coalesce(jsonb_agg((to_jsonb(r)-'raw_overall_km') order by r.raw_overall_km nulls last,r.priority,r.server_id),'[]'::jsonb)
    into rows from public.gd_rank_internal(gid) r;
  else
    select coalesce(jsonb_agg(jsonb_build_object('server_id',id,'name',name,'priority',priority) order by priority,id),'[]'::jsonb)
    into rows from public.game_day_servers where enabled;
  end if;
  return jsonb_build_object('code',case when member then p.code end,'phase',phase,
    'veto_id',p.veto_id,'chosen_id',p.chosen_id,
    'veto_name',(select name from public.game_day_servers where id=p.veto_id),
    'chosen_name',(select name from public.game_day_servers where id=p.chosen_id),
    'servers',rows,'can_veto',phase='away veto' and public.is_team_mgmt(g.away_id),
    'can_choose',phase='home selection' and public.is_team_mgmt(g.home_id) and now()<g.starts_at-make_interval(mins=>cfg.choice_minutes),
    'staff',staff,'member',member,'has_location',exists(select 1 from public.game_day_location where user_id=auth.uid()),
    'opens_at',g.starts_at-make_interval(mins=>cfg.open_minutes),'veto_at',g.starts_at-make_interval(mins=>cfg.veto_minutes),
    'choice_at',g.starts_at-make_interval(mins=>cfg.choice_minutes),
    'audit',case when staff then (select coalesce(jsonb_agg(jsonb_build_object('action',a.action,'server',s.name,'at',a.created_at) order by a.id desc),'[]'::jsonb) from public.game_day_audit a left join public.game_day_servers s on s.id=a.server_id where a.game_id=gid) end);
end $$;
