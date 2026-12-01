-- Open-roster Pro League competitions, isolated from NHL/AHL. No event is seeded.
create table public.plg_events (
 id bigint generated always as identity primary key,
 name text not null check(char_length(trim(name)) between 3 and 80),
 status text not null default 'draft' check(status in ('draft','open','locked','published','complete','cancelled')),
 registration_deadline timestamptz not null, first_game_date date not null,
 game_days smallint[] not null default '{1,2}' check(cardinality(game_days)>0 and game_days <@ array[1,2,3,4,5,6,7]::smallint[]),
 game_time time not null default '21:00',
 timezone text not null default 'America/Toronto' check(timezone in ('America/Toronto','America/Vancouver','America/Chicago')),
 roster_min int not null default 6 check(roster_min between 2 and 30),
 roster_max int not null default 12 check(roster_max between roster_min and 30),
 team_limit int not null default 32 check(team_limit between 2 and 64),
 release_rule text not null default 'same_team' check(release_rule in ('none','same_team','event')),
 allow_management boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.plg_entries (
 event_id bigint references public.plg_events(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade,
 joined_at timestamptz not null default now(), primary key(event_id,user_id)
);
create table public.plg_teams (
 id bigint generated always as identity primary key, event_id bigint not null references public.plg_events(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete restrict,
 name text check(char_length(trim(name)) between 2 and 60), abbr text check(abbr ~ '^[A-Z0-9]{2,4}$'),
 club_name text check(char_length(trim(club_name)) between 2 and 60), logo_path text,
 status text not null default 'draft' check(status in ('draft','ready','confirmed','disqualified')),
 unique(event_id,owner_id), unique(event_id,id)
);
create unique index plg_team_name on public.plg_teams(event_id,lower(name));
create unique index plg_team_abbr on public.plg_teams(event_id,abbr);
create table public.plg_rosters (
 event_id bigint not null, team_id bigint not null, user_id uuid not null,
 role text not null default 'player' check(role in ('owner','gm','agm','player')),
 joined_at timestamptz not null default now(), primary key(event_id,user_id),
 foreign key(event_id,team_id) references public.plg_teams(event_id,id) on delete cascade,
 foreign key(event_id,user_id) references public.plg_entries(event_id,user_id) on delete cascade
);
create unique index plg_management_role on public.plg_rosters(team_id,role) where role in ('owner','gm','agm');
create table public.plg_offers (
 id bigint generated always as identity primary key, event_id bigint not null, team_id bigint not null, user_id uuid not null,
 role text not null check(role in ('gm','agm','player')), sent_by uuid not null references public.profiles(id),
 status text not null default 'pending' check(status in ('pending','accepted','declined','withdrawn')),
 created_at timestamptz not null default now(),
 foreign key(event_id,team_id) references public.plg_teams(event_id,id) on delete cascade,
 foreign key(event_id,user_id) references public.plg_entries(event_id,user_id) on delete cascade
);
create unique index plg_pending_offer on public.plg_offers(team_id,user_id) where status='pending';
create table public.plg_releases (
 id bigint generated always as identity primary key, event_id bigint not null, team_id bigint not null, user_id uuid not null,
 released_by uuid not null references public.profiles(id), released_at timestamptz not null default now(),
 foreign key(event_id,team_id) references public.plg_teams(event_id,id) on delete cascade,
 foreign key(event_id,user_id) references public.plg_entries(event_id,user_id) on delete cascade
);
create table public.plg_games (
 id bigint generated always as identity primary key, event_id bigint not null references public.plg_events(id) on delete cascade,
 round int not null, home_id bigint not null, away_id bigint not null, starts_at timestamptz not null,
 foreign key(event_id,home_id) references public.plg_teams(event_id,id),
 foreign key(event_id,away_id) references public.plg_teams(event_id,id),
 check(home_id<>away_id), unique(event_id,round,home_id),unique(event_id,round,away_id)
);
alter table public.plg_events enable row level security;
alter table public.plg_entries enable row level security;
alter table public.plg_teams enable row level security;
alter table public.plg_rosters enable row level security;
alter table public.plg_offers enable row level security;
alter table public.plg_releases enable row level security;
alter table public.plg_games enable row level security;
revoke all on public.plg_events,public.plg_entries,public.plg_teams,public.plg_rosters,public.plg_offers,public.plg_releases,public.plg_games from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('plg-logos','plg-logos',true,2097152,array['image/png','image/jpeg','image/webp']) on conflict(id) do nothing;
create policy plg_logo_owner_upload on storage.objects for insert to authenticated
 with check(bucket_id='plg-logos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy plg_logo_owner_delete on storage.objects for delete to authenticated
 using(bucket_id='plg-logos' and (storage.foldername(name))[1]=auth.uid()::text);
create function public.plg_lead() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.my_staff_role() in ('lead','founder','commish'),false)
$$;
create function public.plg_admin_create(p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_time time,p_timezone text,p_management boolean)
 returns bigint language plpgsql security definer set search_path='' as $$
declare eid bigint;
begin
 if not public.plg_lead() then raise exception 'Leadership only'; end if;
 if p_deadline<=now() or ((p_start+p_time) at time zone p_timezone)<=p_deadline then raise exception 'Choose a future deadline and a later first game date'; end if;
 insert into public.plg_events(name,registration_deadline,first_game_date,roster_min,roster_max,team_limit,release_rule,game_days,game_time,timezone,allow_management)
 values(trim(p_name),p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,p_time,p_timezone,p_management) returning id into eid;
 return eid;
end $$;
create function public.plg_open(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Leadership only'; end if;
 update public.plg_events set status='open' where id=p_event and status='draft' and registration_deadline>now();
 if not found then raise exception 'Event is not a valid draft'; end if;
end $$;
create function public.plg_require_open(p_event bigint) returns public.plg_events language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 select * into e from public.plg_events where id=p_event for update;
 if e.id is null or e.status<>'open' or clock_timestamp()>=e.registration_deadline then raise exception 'Registration and roster changes are closed'; end if;
 if auth.uid() is null or exists(select 1 from public.bans where user_id=auth.uid()) then raise exception 'Account not eligible'; end if;
 return e;
end $$;
create function public.plg_join(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.plg_require_open(p_event);
 if not exists(select 1 from public.profiles where id=auth.uid() and nullif(trim(gamertag),'') is not null and primary_pos is not null) then raise exception 'Complete your gamertag and position on My account first'; end if;
 insert into public.plg_entries(event_id,user_id) values(p_event,auth.uid()) on conflict do nothing;
end $$;
create function public.plg_create_team(p_event bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare e public.plg_events; tid bigint;
begin
 e:=public.plg_require_open(p_event);
 if exists(select 1 from public.no_management where user_id=auth.uid()) then raise exception 'Management eligibility required'; end if;
 if not exists(select 1 from public.plg_entries where event_id=p_event and user_id=auth.uid()) then raise exception 'Register first'; end if;
 if exists(select 1 from public.plg_rosters where event_id=p_event and user_id=auth.uid()) then raise exception 'You already belong to a team'; end if;
 if (select count(*) from public.plg_teams where event_id=p_event)>=e.team_limit then raise exception 'Team limit reached'; end if;
 if e.release_rule='event' and exists(select 1 from public.plg_releases where event_id=p_event and user_id=auth.uid()) then raise exception 'Released players cannot join another team'; end if;
 insert into public.plg_teams(event_id,owner_id) values(p_event,auth.uid()) returning id into tid;
 insert into public.plg_rosters(event_id,team_id,user_id,role) values(p_event,tid,auth.uid(),'owner');
 update public.plg_offers set status='withdrawn' where event_id=p_event and user_id=auth.uid() and status='pending';
 return tid;
end $$;
create function public.plg_save_team(p_event bigint,p_team bigint,p_name text,p_abbr text,p_club text,p_logo text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.plg_require_open(p_event);
 if not exists(select 1 from public.plg_teams where event_id=p_event and id=p_team and owner_id=auth.uid()) then raise exception 'Owner only'; end if;
 if length(trim(coalesce(p_name,'')))<2 or length(trim(coalesce(p_club,'')))<2 or upper(trim(coalesce(p_abbr,''))) !~ '^[A-Z0-9]{2,4}$' then raise exception 'Team name, abbreviation and EA club name are required'; end if;
 if p_logo is not null and (split_part(p_logo,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='plg-logos' and name=p_logo)) then raise exception 'Invalid logo'; end if;
 update public.plg_teams set name=trim(p_name),abbr=upper(trim(p_abbr)),club_name=trim(p_club),logo_path=coalesce(p_logo,logo_path),status='ready' where id=p_team;
end $$;
create function public.plg_check_candidate(e public.plg_events,p_team bigint,p_user uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_role not in ('player','gm','agm') then raise exception 'Invalid role'; end if;
 if not exists(select 1 from public.plg_entries where event_id=e.id and user_id=p_user) or exists(select 1 from public.bans where user_id=p_user) then raise exception 'Player not eligible'; end if;
 if exists(select 1 from public.plg_rosters where event_id=e.id and user_id=p_user) then raise exception 'Player already on a team'; end if;
 if e.release_rule<>'none' and exists(select 1 from public.plg_releases where event_id=e.id and user_id=p_user and (e.release_rule='event' or team_id=p_team)) then raise exception 'Release rule prevents this acquisition'; end if;
 if p_role<>'player' and (not e.allow_management or exists(select 1 from public.no_management where user_id=p_user) or exists(select 1 from public.plg_rosters where team_id=p_team and role=p_role)) then raise exception 'Management position unavailable'; end if;
 if (select count(*) from public.plg_rosters where team_id=p_team)>=e.roster_max then raise exception 'Roster full'; end if;
end $$;
create function public.plg_offer(p_event bigint,p_team bigint,p_user uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 e:=public.plg_require_open(p_event);
 if not exists(select 1 from public.plg_rosters where event_id=p_event and team_id=p_team and user_id=auth.uid() and (role='owner' or (role in ('gm','agm') and p_role='player'))) or exists(select 1 from public.no_management where user_id=auth.uid()) then raise exception 'Not authorized'; end if;
 if not exists(select 1 from public.plg_teams where event_id=p_event and id=p_team and status='ready') then raise exception 'Complete team setup first'; end if;
 perform public.plg_check_candidate(e,p_team,p_user,p_role);
 insert into public.plg_offers(event_id,team_id,user_id,role,sent_by) values(p_event,p_team,p_user,p_role,auth.uid());
end $$;
create function public.plg_respond(p_event bigint,p_offer bigint,p_accept boolean) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events; o public.plg_offers;
begin
 e:=public.plg_require_open(p_event);
 select * into o from public.plg_offers where id=p_offer and event_id=p_event and user_id=auth.uid() and status='pending' for update;
 if o.id is null then raise exception 'Offer not available'; end if;
 if p_accept then
 perform public.plg_check_candidate(e,o.team_id,o.user_id,o.role);
 insert into public.plg_rosters(event_id,team_id,user_id,role) values(e.id,o.team_id,o.user_id,o.role);
 update public.plg_offers set status='accepted' where id=o.id;
 update public.plg_offers set status='withdrawn' where event_id=e.id and user_id=o.user_id and status='pending';
 else update public.plg_offers set status='declined' where id=o.id; end if;
end $$;
create function public.plg_release(p_event bigint,p_team bigint,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.plg_require_open(p_event);
 if not exists(select 1 from public.plg_rosters where event_id=p_event and team_id=p_team and user_id=auth.uid() and role='owner') and not public.plg_lead() then raise exception 'Owner or leadership only'; end if;
 delete from public.plg_rosters where event_id=p_event and team_id=p_team and user_id=p_user and role<>'owner';
 if not found then raise exception 'Player not found or is the owner'; end if;
 insert into public.plg_releases(event_id,team_id,user_id,released_by) values(p_event,p_team,p_user,auth.uid());
 update public.plg_offers set status='withdrawn' where event_id=p_event and team_id=p_team and user_id=p_user and status='pending';
end $$;
create function public.plg_withdraw_offer(p_event bigint,p_offer bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.plg_require_open(p_event);
 update public.plg_offers o set status='withdrawn' where o.id=p_offer and o.event_id=p_event and o.status='pending' and (o.sent_by=auth.uid() or exists(select 1 from public.plg_teams t where t.id=o.team_id and t.owner_id=auth.uid()));
 if not found then raise exception 'Offer not available'; end if;
end $$;
-- Deadline processing is staff initiated; schedule is a single round robin with one round per configured game night.
create function public.plg_finalize(p_event bigint) returns int language plpgsql security definer set search_path='' as $$
declare e public.plg_events; ids bigint[]; n int; rnd int; j int; d date; a bigint; h bigint; lastid bigint; count_games int:=0;
begin
 if not public.plg_lead() then raise exception 'Leadership only'; end if;
 select * into e from public.plg_events where id=p_event for update;
 if e.id is null or e.status<>'open' or clock_timestamp()<e.registration_deadline then raise exception 'Wait until the registration deadline'; end if;
 update public.plg_teams t set status=case when t.status='ready' and (select count(*) from public.plg_rosters r where r.team_id=t.id and not exists(select 1 from public.bans b where b.user_id=r.user_id))>=e.roster_min and not exists(select 1 from public.bans b where b.user_id=t.owner_id) then 'confirmed' else 'disqualified' end where t.event_id=e.id;
 update public.plg_offers set status='withdrawn' where event_id=e.id and status='pending';
 select array_agg(id order by id) into ids from public.plg_teams where event_id=e.id and status='confirmed';
 n:=coalesce(cardinality(ids),0);
 if n>=2 then
 if n%2=1 then ids:=array_append(ids,null::bigint);n:=n+1;end if;
 d:=e.first_game_date;
 for rnd in 1..n-1 loop
 while not (extract(isodow from d)::smallint=any(e.game_days)) loop d:=d+1;end loop;
 for j in 1..n/2 loop
 a:=ids[j];h:=ids[n+1-j];
 if a is not null and h is not null then
 if (rnd+j)%2=0 then lastid:=a;a:=h;h:=lastid;end if;
 insert into public.plg_games(event_id,round,home_id,away_id,starts_at) values(e.id,rnd,h,a,(d+e.game_time) at time zone e.timezone);count_games:=count_games+1;
 end if;
 end loop;
 lastid:=ids[n];ids:=array[ids[1],lastid]||ids[2:n-1];d:=d+1;
 end loop;
 end if;
 update public.plg_events set status='locked' where id=e.id;
 return count_games;
end $$;
create function public.plg_publish(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Leadership only'; end if;
 update public.plg_events set status='published' where id=p_event and status='locked' and exists(select 1 from public.plg_games where event_id=p_event);
 if not found then raise exception 'No schedule to publish';end if;
end $$;
-- Public data only for visible events; private offers only for their recipient or authorized team managers.
create function public.plg_list() returns setof public.plg_events language sql stable security definer set search_path='' as $$
 select * from public.plg_events where status<>'draft' or public.plg_lead() order by created_at desc
$$;
create function public.plg_view(p_event bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.plg_events; me uuid:=auth.uid(); mt bigint; mr text; registered boolean;
begin
 select * into e from public.plg_events where id=p_event and (status<>'draft' or public.plg_lead());
 if e.id is null then raise exception 'Event not available';end if;
 select team_id,role into mt,mr from public.plg_rosters where event_id=e.id and user_id=me;
 select exists(select 1 from public.plg_entries where event_id=e.id and user_id=me) into registered;
 return jsonb_build_object('event',to_jsonb(e),'registered',registered,'my_team',mt,'my_role',mr,'team_count',(select count(*) from public.plg_teams where event_id=e.id),'player_count',(select count(*) from public.plg_entries where event_id=e.id),
 'teams',coalesce((select jsonb_agg(to_jsonb(t)-'owner_id'||jsonb_build_object('roster',coalesce((select jsonb_agg(jsonb_build_object('id',r.user_id,'name',public.player_name(r.user_id),'pos',p.primary_pos,'role',r.role) order by r.role,public.player_name(r.user_id)) from public.plg_rosters r join public.profiles p on p.id=r.user_id where r.team_id=t.id),'[]')) order by t.id) from public.plg_teams t where t.event_id=e.id and (t.status<>'draft' or t.id=mt or public.plg_lead())),'[]'),
 'offers',coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('team_name',t.name,'player',public.player_name(o.user_id)) order by o.id desc) from public.plg_offers o join public.plg_teams t on t.id=o.team_id where o.event_id=e.id and o.status='pending' and (o.user_id=me or (o.team_id=mt and mr in ('owner','gm','agm')))),'[]'),
 'free_agents',case when mr in ('owner','gm','agm') and e.status='open' then coalesce((select jsonb_agg(to_jsonb(x)) from (select p.id,public.player_name(p.id) as name,p.primary_pos as pos from public.plg_entries en join public.profiles p on p.id=en.user_id where en.event_id=e.id and not exists(select 1 from public.plg_rosters r where r.event_id=e.id and r.user_id=p.id) and not exists(select 1 from public.bans b where b.user_id=p.id) and not exists(select 1 from public.plg_releases l where l.event_id=e.id and l.user_id=p.id and (e.release_rule='event' or (e.release_rule='same_team' and l.team_id=mt))) order by 2)x),'[]') else '[]'::jsonb end,
 'games',case when e.status in ('published','complete') or public.plg_lead() then coalesce((select jsonb_agg(to_jsonb(g) order by starts_at,id) from public.plg_games g where event_id=e.id),'[]') else '[]'::jsonb end);
end $$;
-- Deny default PUBLIC execute on all helper/mutation functions, then explicitly grant only intended endpoints.
do $$
declare f record;
begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'plg\_%' escape '\' loop
 execute format('revoke execute on function %s from public,anon,authenticated',f.signature);
 if f.signature::text not like 'plg_require_open(%' and f.signature::text not like 'plg_check_candidate(%' and f.signature::text not like 'plg_lead(%' and f.signature::text not like 'public.plg_require_open(%' and f.signature::text not like 'public.plg_check_candidate(%' and f.signature::text not like 'public.plg_lead(%' then
 execute format('grant execute on function %s to authenticated',f.signature);
 end if;
 end loop;
end $$;
grant execute on function public.plg_list(),public.plg_view(bigint) to anon;
