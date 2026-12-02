-- Multiple daily puck-drop slots; preserve existing single-slot seasons.
alter table public.plg_events add column game_times time[];
update public.plg_events set game_times=array[game_time];
alter table public.plg_events alter column game_times set not null;
alter table public.plg_events alter column game_times set default array['21:00'::time];
alter table public.plg_events add constraint plg_game_times_valid check(cardinality(game_times) between 1 and 12 and array_position(game_times,null::time) is null and game_time=game_times[1]);
create function public.plg_normalize_times(p_times time[]) returns time[] language plpgsql immutable set search_path='' as $$
declare slots time[];
begin
 if p_times is null or array_ndims(p_times)<>1 or cardinality(p_times) not between 1 and 12 or array_position(p_times,null::time) is not null then raise exception 'Choose between 1 and 12 valid game times'; end if;
 select array_agg(distinct t order by t) into slots from unnest(p_times) as x(t);
 if cardinality(slots)<>cardinality(p_times) then raise exception 'Game times must be unique'; end if;
 if exists(select 1 from unnest(slots) as x(t) where t='24:00'::time or extract(second from t)<>0) then raise exception 'Choose valid minute-based puck drop times'; end if;
 return slots;
end $$;
revoke execute on function public.plg_normalize_times(time[]) from public,anon,authenticated;
drop function public.plg_admin_create(text,timestamptz,date,int,int,int,text,smallint[],time,text,boolean);
drop function public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time,text,boolean);
create function public.plg_admin_create(p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean)
 returns bigint language plpgsql security definer set search_path='' as $$
declare eid bigint; slots time[];
begin
 if not public.plg_lead() then raise exception 'Leadership only'; end if;
 slots:=public.plg_normalize_times(p_times);
 if p_deadline<=now() or ((p_start+slots[1]) at time zone p_timezone)<=p_deadline then raise exception 'Choose a future deadline and a later first game date'; end if;
 insert into public.plg_events(name,registration_deadline,first_game_date,roster_min,roster_max,team_limit,release_rule,game_days,game_time,game_times,timezone,allow_management)
 values(trim(p_name),p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,slots[1],slots,p_timezone,p_management) returning id into eid;
 return eid;
end $$;
create function public.plg_update_draft(p_event bigint,p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean) returns void language plpgsql security definer set search_path='' as $$
declare slots time[];
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 slots:=public.plg_normalize_times(p_times);
 if p_deadline<=now() or ((p_start+slots[1]) at time zone p_timezone)<=p_deadline then raise exception 'Choose a future deadline and a later first game date';end if;
 update public.plg_events set name=trim(p_name),registration_deadline=p_deadline,first_game_date=p_start,roster_min=p_min,roster_max=p_max,team_limit=p_limit,release_rule=p_release,game_days=p_days,game_time=slots[1],game_times=slots,timezone=p_timezone,allow_management=p_management where id=p_event and status='draft';
 if not found then raise exception 'Only a draft can be edited';end if;
end $$;
create or replace function public.plg_finalize(p_event bigint) returns int language plpgsql security definer set search_path='' as $$
declare e public.plg_events; ids bigint[]; n int; rnd int; j int; d date; a bigint; h bigint; lastid bigint; count_games int:=0; slot int:=1;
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
 insert into public.plg_games(event_id,round,home_id,away_id,starts_at) values(e.id,rnd,h,a,(d+e.game_times[slot]) at time zone e.timezone);count_games:=count_games+1;
 end if;
 end loop;
 lastid:=ids[n];ids:=array[ids[1],lastid]||ids[2:n-1];slot:=slot+1; if slot>cardinality(e.game_times) then slot:=1;d:=d+1;end if;
 end loop;
 end if;
 update public.plg_events set status='locked' where id=e.id;
 return count_games;
end $$;
revoke execute on function public.plg_admin_create(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean),public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean) from public,anon,authenticated;
grant execute on function public.plg_admin_create(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean),public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean) to authenticated;
