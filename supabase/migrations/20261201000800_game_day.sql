-- UHL game day: private match codes, server catalog, selection and audit.
-- Never put codes on public.games (which is publicly selectable).
create table public.game_day_servers (
  id bigint generated always as identity primary key,
  name text not null unique check (length(name) between 1 and 80),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  priority integer not null default 100,
  enabled boolean not null default true,
  check ((lat is null) = (lon is null))
);
insert into public.game_day_servers(name,priority) values
 ('NA - North East',20),('NA - East',30),('NA - Central',10);
create table public.game_day_settings (
  singleton boolean primary key default true check(singleton),
  open_minutes integer not null default 1440,
  veto_minutes integer not null default 15,
  choice_minutes integer not null default 5,
  check(open_minutes > veto_minutes and veto_minutes > choice_minutes and choice_minutes > 0)
);
insert into public.game_day_settings default values;
create table public.game_day_private (
  game_id bigint primary key references public.games(id) on delete cascade,
  code text not null check(code ~ '^UHL[0-9]{4}$'),
  veto_id bigint references public.game_day_servers(id),
  chosen_id bigint references public.game_day_servers(id),
  veto_closed boolean not null default false,
  check(veto_id is null or chosen_id is null or veto_id <> chosen_id)
);
create table public.game_day_location (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  lat double precision not null check(lat between -90 and 90),
  lon double precision not null check(lon between -180 and 180),
  updated_at timestamptz not null default now()
);
create table public.game_day_audit (
  id bigint generated always as identity primary key,
  game_id bigint not null references public.games(id) on delete cascade,
  actor uuid references public.profiles(id) on delete set null,
  action text not null,
  server_id bigint references public.game_day_servers(id),
  created_at timestamptz not null default now()
);
alter table public.game_day_servers enable row level security;
alter table public.game_day_settings enable row level security;
alter table public.game_day_private enable row level security;
alter table public.game_day_location enable row level security;
alter table public.game_day_audit enable row level security;
revoke all on public.game_day_servers, public.game_day_settings, public.game_day_private, public.game_day_location, public.game_day_audit from public, anon, authenticated;

create function public.gd_allocate(gid bigint) returns void language plpgsql security definer set search_path = '' as $$
declare g public.games%rowtype; c text; seed int;
begin
  select * into g from public.games where id=gid;
  if not found then return; end if;
  perform pg_advisory_xact_lock(817204::bigint);
  if exists(select 1 from public.game_day_private where game_id=gid) then return; end if;
  seed := floor(random()*10000)::int;
  for i in 0..9999 loop
    c := 'UHL'||lpad(((seed+i)%10000)::text,4,'0');
    if not exists(select 1 from public.game_day_private p join public.games x on x.id=p.game_id
       where p.code=c and x.starts_at between g.starts_at-interval '24 hours' and g.starts_at+interval '24 hours') then
      insert into public.game_day_private(game_id,code) values(gid,c); return;
    end if;
  end loop;
  raise exception 'No available game code';
end $$;
create function public.gd_game_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if TG_OP='INSERT' then perform public.gd_allocate(new.id);
  elsif new.starts_at is distinct from old.starts_at then
    perform pg_advisory_xact_lock(817204::bigint);
    if exists(select 1 from public.game_day_private p join public.game_day_private q on q.code=p.code and q.game_id<>p.game_id
      join public.games x on x.id=q.game_id where p.game_id=new.id and x.starts_at between new.starts_at-interval '24 hours' and new.starts_at+interval '24 hours') then
      raise exception 'Reschedule would cause a private match code collision';
    end if;
    update public.game_day_private set veto_id=null, chosen_id=null,veto_closed=false where game_id=new.id;
    insert into public.game_day_audit(game_id,actor,action) values(new.id,auth.uid(),'rescheduled');
  end if;
  return new;
end $$;
create trigger gd_game after insert or update of starts_at on public.games for each row execute function public.gd_game_trigger();
do $$ declare g record; begin for g in select id from public.games order by id loop perform public.gd_allocate(g.id); end loop; end $$;

-- Opt-in approximate location, supplied by the site's Cloudflare location endpoint.
-- Self-reported estimates are advisory, not proof of network latency.
create function public.gd_save_location(p_lat double precision,p_lon double precision) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_lat is null or p_lon is null or not(p_lat between -90 and 90 and p_lon between -180 and 180) then raise exception 'Location unavailable'; end if;
  insert into public.game_day_location(user_id,lat,lon) values(auth.uid(),round(p_lat),round(p_lon))
  on conflict(user_id) do update set lat=excluded.lat,lon=excluded.lon,updated_at=now();
end $$;
create function public.gd_clear_location() returns void language sql security definer set search_path = '' as $$
 delete from public.game_day_location where user_id=auth.uid()
$$;
create function public.gd_rank(gid bigint) returns table(server_id bigint,name text,priority integer,away_km integer,home_km integer,overall_km integer,away_count bigint,home_count bigint)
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
  select id,name,priority,case when ac>=3 then (round(av/100)*100)::int end,
   case when hc>=3 then (round(hv/100)*100)::int end,
   case when ac>=3 and hc>=3 then (round(ov/100)*100)::int end,ac,hc from ag
$$;
-- Internal deadline processing is serialized on the game row, also used by the mutation RPC.
create function public.gd_finalize(gid bigint) returns void language plpgsql security definer set search_path = '' as $$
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
    select r.server_id into choice from public.gd_rank(gid) r where r.server_id is distinct from p.veto_id
      order by r.overall_km nulls last,r.priority,r.server_id limit 1;
    if choice is not null then
      update public.game_day_private set chosen_id=choice,veto_closed=true where game_id=gid;
      insert into public.game_day_audit(game_id,action,server_id) values(gid,'automatic selection',choice);
    end if;
  end if;
end $$;
create function public.gd_get(gid bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    select coalesce(jsonb_agg(to_jsonb(r) order by r.overall_km nulls last,r.priority,r.server_id),'[]'::jsonb)
    into rows from public.gd_rank(gid) r;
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
create function public.gd_action(gid bigint, action text, server bigint default null) returns void language plpgsql security definer set search_path = '' as $$
declare g public.games%rowtype; p public.game_day_private%rowtype; cfg public.game_day_settings%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into g from public.games where id=gid for update;
  if not found or not public.schedule_visible(g.season_id) then raise exception 'Game unavailable'; end if;
  perform public.gd_finalize(gid);
  select * into p from public.game_day_private where game_id=gid for update;
  select * into cfg from public.game_day_settings;
  if action in ('override','reset') then
    if not coalesce(public.is_support(),false) then raise exception 'Staff only'; end if;
    if action='reset' then
      if g.status<>'scheduled' or now()>=g.starts_at-make_interval(mins=>cfg.choice_minutes) then raise exception 'Selection deadline passed'; end if;
      update public.game_day_private set chosen_id=null,veto_id=null,veto_closed=false where game_id=gid;
    else
      if not exists(select 1 from public.game_day_servers where id=server and enabled) then raise exception 'Invalid server'; end if;
      update public.game_day_private set chosen_id=server,veto_closed=true,veto_id=case when veto_id=server then null else veto_id end where game_id=gid;
    end if;
  else
    if g.status<>'scheduled' or now()<g.starts_at-make_interval(mins=>cfg.open_minutes) or p.chosen_id is not null then raise exception 'Selection unavailable'; end if;
    if not exists(select 1 from public.game_day_servers where id=server and enabled) then raise exception 'Invalid server'; end if;
    if action='veto' then
      if not public.is_team_mgmt(g.away_id) or p.veto_closed or now()>=g.starts_at-make_interval(mins=>cfg.veto_minutes) then raise exception 'Away veto unavailable'; end if;
      if (select count(*) from public.game_day_servers where enabled)<2 then raise exception 'At least two servers required'; end if;
      update public.game_day_private set veto_id=server,veto_closed=true where game_id=gid;
    elsif action='choose' then
      if not public.is_team_mgmt(g.home_id) or not p.veto_closed or server=p.veto_id or now()>=g.starts_at-make_interval(mins=>cfg.choice_minutes) then raise exception 'Home selection unavailable'; end if;
      update public.game_day_private set chosen_id=server where game_id=gid;
    else raise exception 'Unknown action';
    end if;
  end if;
  insert into public.game_day_audit(game_id,actor,action,server_id) values(gid,auth.uid(),action,server);
end $$;
create function public.gd_config() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_support(),false) then raise exception 'Staff only'; end if;
  return jsonb_build_object('servers',(select jsonb_agg(to_jsonb(s) order by priority,id) from public.game_day_servers s),
    'settings',(select to_jsonb(c) from public.game_day_settings c));
end $$;
create function public.gd_config_server(sid bigint,label text,p_lat double precision,p_lon double precision,p_priority integer,p_enabled boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_lead(),false) then raise exception 'League leadership only'; end if;
  perform pg_advisory_xact_lock(817205::bigint);
  if sid is null then insert into public.game_day_servers(name,lat,lon,priority,enabled) values(label,p_lat,p_lon,p_priority,p_enabled);
  else update public.game_day_servers set name=label,lat=p_lat,lon=p_lon,priority=p_priority,enabled=p_enabled where id=sid; end if;
  if (select count(*) from public.game_day_servers where enabled)<2 then raise exception 'Keep at least two servers enabled'; end if;
end $$;
create function public.gd_config_times(p_open integer,p_veto integer,p_choice integer) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_lead(),false) then raise exception 'League leadership only'; end if;
  update public.game_day_settings set open_minutes=p_open,veto_minutes=p_veto,choice_minutes=p_choice;
end $$;
create function public.gd_tick() returns void language plpgsql security definer set search_path = '' as $$
declare g record; begin
  for g in select x.id from public.games x join public.game_day_private p on p.game_id=x.id cross join public.game_day_settings c
    where x.status='scheduled' and p.chosen_id is null and x.starts_at<=now()+make_interval(mins=>c.veto_minutes)
    and x.starts_at>=now()-interval '1 day' order by x.id
  loop perform public.gd_finalize(g.id); end loop;
end $$;
revoke execute on function public.gd_allocate(bigint),public.gd_game_trigger(),public.gd_rank(bigint),public.gd_finalize(bigint),public.gd_tick() from public,anon,authenticated;
revoke execute on function public.gd_get(bigint),public.gd_action(bigint,text,bigint),public.gd_save_location(double precision,double precision),public.gd_clear_location(),public.gd_config(),public.gd_config_server(bigint,text,double precision,double precision,integer,boolean),public.gd_config_times(integer,integer,integer) from public,anon,authenticated;
grant execute on function public.gd_get(bigint),public.gd_action(bigint,text,bigint),public.gd_save_location(double precision,double precision),public.gd_clear_location(),public.gd_config(),public.gd_config_server(bigint,text,double precision,double precision,integer,boolean),public.gd_config_times(integer,integer,integer) to authenticated;
-- Supabase Cron is optional; deadline processing also runs on authorized reads.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('uhl-game-day-deadlines','* * * * *','select public.gd_tick()');
exception when others then raise notice 'Game day cron not configured: %',sqlerrm; end $$;
