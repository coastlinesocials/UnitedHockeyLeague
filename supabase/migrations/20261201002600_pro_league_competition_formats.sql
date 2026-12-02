-- Competition formats and series. Pro League only.
alter table public.plg_events add column competition jsonb not null default '{"format":"full","match_games":1,"repeats":1,"groups":4,"group_assignment":"random","swiss_rounds":6,"frequency":"night","matchups_per_night":1,"pair_basis":"points","repeat_policy":"avoid","seed":"random","finish":"fixed","qualify_wins":3,"eliminate_losses":3,"publish":"staff","auto_pair":true,"points_basis":"game","win_points":2,"ot_loss_points":1,"loss_points":0,"draw_points":1,"tiebreak":"goal_diff","playoff_teams":8,"playoff_games":3,"rest_minutes":0}'::jsonb, add column pairing_error text;
-- Preserve the capacity of pre-existing single-game events.
update public.plg_events set competition=jsonb_set(competition,'{matchups_per_night}',to_jsonb(cardinality(game_times)));
alter table public.plg_teams add column group_no int, add column seed_no int;
alter table public.plg_games add column batch_no int not null default 1, add column matchup_no int, add column game_no int not null default 1, add column voided boolean not null default false, add column visible boolean not null default true;
update public.plg_games set matchup_no=round;
alter table public.plg_games alter column matchup_no set not null;
create table public.plg_byes(event_id bigint not null,team_id bigint not null,matchup_no int not null,batch_no int not null,primary key(event_id,team_id,matchup_no),foreign key(event_id,team_id) references public.plg_teams(event_id,id) on delete cascade);
alter table public.plg_byes enable row level security;
revoke all on public.plg_byes from public,anon,authenticated;
create function public.plg_config(p jsonb,p_times time[],p_limit int) returns jsonb language plpgsql immutable set search_path='' as $$
declare c jsonb;k text;m int;n int;
begin
 if p is null or jsonb_typeof(p)<>'object' then raise exception 'Invalid competition settings';end if;
 c:='{"format":"full","match_games":1,"repeats":1,"groups":4,"group_assignment":"random","swiss_rounds":6,"frequency":"night","matchups_per_night":1,"pair_basis":"points","repeat_policy":"avoid","seed":"random","finish":"fixed","qualify_wins":3,"eliminate_losses":3,"publish":"staff","auto_pair":true,"points_basis":"game","win_points":2,"ot_loss_points":1,"loss_points":0,"draw_points":1,"tiebreak":"goal_diff","playoff_teams":8,"playoff_games":3,"rest_minutes":0}'::jsonb||p;
 foreach k in array array['format','group_assignment','frequency','pair_basis','repeat_policy','seed','finish','publish','points_basis','tiebreak'] loop
 if jsonb_typeof(c->k) is distinct from 'string' then raise exception 'Invalid option %',k;end if;end loop;
 if c->>'format' not in ('full','group','swiss','custom') or c->>'group_assignment' not in ('random','seeded','manual') or c->>'frequency' not in ('matchup','night','week') or c->>'pair_basis' not in ('points','series','game') or c->>'repeat_policy' not in ('avoid','never','allow') or c->>'seed' not in ('random','manual') or c->>'finish' not in ('fixed','threshold') or c->>'publish' not in ('auto','staff') or c->>'points_basis' not in ('game','series') or c->>'tiebreak' not in ('goal_diff','wins','opponent_strength') or jsonb_typeof(c->'auto_pair') is distinct from 'boolean' then raise exception 'Invalid competition option';end if;
 foreach k in array array['match_games','repeats','groups','swiss_rounds','matchups_per_night','qualify_wins','eliminate_losses','win_points','ot_loss_points','loss_points','draw_points','playoff_teams','playoff_games','rest_minutes'] loop
 if jsonb_typeof(c->k) is distinct from 'number' or (c->>k)!~'^[0-9]+$' then raise exception 'Invalid numeric setting: %',k;end if;end loop;
 m:=(c->>'match_games')::int;n:=(c->>'matchups_per_night')::int;
 if m not in (1,2,3,5,7) or (c->>'playoff_games')::int not in (1,3,5,7) or (c->>'repeats')::int not between 1 and 4 or (c->>'groups')::int not between 2 and 16 or (c->>'swiss_rounds')::int not between 1 and 32 or n not between 1 and 12 or (c->>'qualify_wins')::int not between 1 and 32 or (c->>'eliminate_losses')::int not between 1 and 32 or (c->>'playoff_teams')::int not between 0 and 64 or (c->>'rest_minutes')::int not between 0 and 180 then raise exception 'Competition setting outside allowed range';end if;
 foreach k in array array['win_points','ot_loss_points','loss_points','draw_points'] loop if (c->>k)::int not between 0 and 20 then raise exception 'Points must be 0–20';end if;end loop;
 if c->>'format'='group' and (c->>'groups')::int>p_limit/2 then raise exception 'At least two teams per group required';end if;
 if m*n>cardinality(p_times) then raise exception 'Add enough puck drop times for every reserved game';end if;
 if (c->>'rest_minutes')::int>0 and exists(select 1 from generate_series(1,n-1) i where extract(epoch from (p_times[i*m+1]-p_times[i*m]))/60<(c->>'rest_minutes')::int) then raise exception 'Increase the gap between series';end if;
 return c;
end $$;
create function public.plg_create_competition(p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean,p_competition jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare eid bigint;c jsonb;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 c:=public.plg_config(p_competition,public.plg_normalize_times(p_times),p_limit);
 eid:=public.plg_admin_create(p_name,p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,p_times,p_timezone,p_management);
 update public.plg_events set competition=c where id=eid;return eid;
end $$;
create function public.plg_edit_competition(p_event bigint,p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean,p_competition jsonb) returns void language plpgsql security definer set search_path='' as $$
declare c jsonb;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 c:=public.plg_config(p_competition,public.plg_normalize_times(p_times),p_limit);
 perform public.plg_update_draft(p_event,p_name,p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,p_times,p_timezone,p_management);
 update public.plg_events set competition=c where id=p_event;
end $$;
create function public.plg_insert_match(e public.plg_events,a bigint,h bigint,mr int,bn int,d date,slot int,vis boolean) returns int language plpgsql security definer set search_path='' as $$
declare k int;m int:=(e.competition->>'match_games')::int;ts timestamptz;
begin
 if a=h or slot<1 or slot+m-1>cardinality(e.game_times) then raise exception 'Invalid matchup';end if;
 for k in 1..m loop
 ts:=(d+e.game_times[slot+k-1]) at time zone e.timezone;
 if exists(select 1 from public.plg_games g where g.event_id=e.id and g.starts_at=ts and (g.home_id in (a,h) or g.away_id in (a,h))) then raise exception 'Team already scheduled at this time';end if;
 insert into public.plg_games(event_id,round,home_id,away_id,starts_at,matchup_no,batch_no,game_no,visible) values(e.id,(mr-1)*m+k,case when k%2=1 then h else a end,case when k%2=1 then a else h end,ts,mr,bn,k,vis);
 end loop;return m;
end $$;
create function public.plg_match_records(p_event bigint) returns table(team_id bigint,matchup_no int,opponent bigint,won int,lost int,drawn int,gw int,gl int,gf bigint,ga bigint,otl int,finished boolean) language sql stable security definer set search_path='' as $$
 with sides as (select g.matchup_no,g.home_id team_id,g.away_id opponent,g.home_score f,g.away_score a,g.overtime,g.finalized_at,g.voided from public.plg_games g where g.event_id=p_event and g.kind='regular' union all select g.matchup_no,g.away_id,g.home_id,g.away_score,g.home_score,g.overtime,g.finalized_at,g.voided from public.plg_games g where g.event_id=p_event and g.kind='regular'), agg as (
 select s.team_id,s.matchup_no,s.opponent,count(*) filter(where not s.voided and s.finalized_at is not null and f>a)::int gw,count(*) filter(where not s.voided and s.finalized_at is not null and f<a)::int gl,coalesce(sum(f) filter(where not s.voided and s.finalized_at is not null),0) gf,coalesce(sum(a) filter(where not s.voided and s.finalized_at is not null),0) ga,count(*) filter(where not s.voided and s.finalized_at is not null and f<a and overtime)::int otl,bool_and(s.voided or s.finalized_at is not null) finished from sides s group by 1,2,3)
 select a.team_id,a.matchup_no,a.opponent,(a.finished and a.gw>a.gl)::int,(a.finished and a.gw<a.gl)::int,(a.finished and a.gw=a.gl)::int,a.gw,a.gl,a.gf,a.ga,a.otl,a.finished from agg a
$$;
create function public.plg_rank(p_event bigint)
returns table(team_id bigint,sw bigint,sl bigint,sd bigint,gw bigint,gl bigint,otl bigint,gf bigint,ga bigint,pts bigint,strength bigint,pair_score bigint)
language sql stable security definer set search_path='' as $$
 with cfg as (
   select e.competition as c from public.plg_events e where e.id=p_event
 ), records as (
   select mr.* from public.plg_match_records(p_event) mr where mr.finished
 ), byes as (
   select b.team_id,count(*) as n
   from public.plg_byes b
   where b.event_id=p_event
     and exists(select 1 from public.plg_games g where g.event_id=b.event_id and g.batch_no=b.batch_no and g.visible)
     and not exists(select 1 from public.plg_games g where g.event_id=b.event_id and g.batch_no=b.batch_no and (not g.visible or (not g.voided and g.finalized_at is null)))
   group by b.team_id
 ), sums as (
   select t.id,
     coalesce(sum(r.won),0)+coalesce(b.n,0) as sw,
     coalesce(sum(r.lost),0) as sl,
     coalesce(sum(r.drawn),0) as sd,
     coalesce(sum(r.gw),0) as gw,
     coalesce(sum(r.gl),0) as gl,
     coalesce(sum(r.otl),0) as otl,
     coalesce(sum(r.gf),0)::bigint as gf,
     coalesce(sum(r.ga),0)::bigint as ga,
     coalesce(b.n,0) as bye
   from public.plg_teams t
   left join records r on r.team_id=t.id
   left join byes b on b.team_id=t.id
   where t.event_id=p_event and t.status='confirmed'
   group by t.id,b.n
 ), points as (
   select s.*,cfg.c,
     case when cfg.c->>'points_basis'='series' then
       s.sw*(cfg.c->>'win_points')::int+s.sl*(cfg.c->>'loss_points')::int+s.sd*(cfg.c->>'draw_points')::int
     else
       s.gw*(cfg.c->>'win_points')::int+s.otl*(cfg.c->>'ot_loss_points')::int
       +(s.gl-s.otl)*(cfg.c->>'loss_points')::int+s.bye*(cfg.c->>'win_points')::int
     end::bigint as pts
   from sums s cross join cfg
 )
 select p.id,p.sw,p.sl,p.sd,p.gw,p.gl,p.otl,p.gf,p.ga,p.pts,
   coalesce((select sum(q.pts) from records r join points q on q.id=r.opponent where r.team_id=p.id),0)::bigint,
   (case p.c->>'pair_basis' when 'series' then p.sw*2+p.sd when 'game' then p.gw else p.pts end)::bigint
 from points p
$$;
create function public.plg_set_seed(p_event bigint,p_team bigint,p_group int,p_seed int) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event and status='locked' for update;
 if e.id is null or exists(select 1 from public.plg_games where event_id=p_event) then raise exception 'Assignments can only change before generation';end if;
 if p_group is not null and p_group not between 1 and (e.competition->>'groups')::int then raise exception 'Invalid group';end if;
 if p_seed is not null and p_seed not between 1 and 64 then raise exception 'Invalid seed';end if;
 if p_seed is not null and exists(select 1 from public.plg_teams where event_id=p_event and id<>p_team and seed_no=p_seed) then raise exception 'Seed already assigned';end if;
 update public.plg_teams set group_no=p_group,seed_no=p_seed where event_id=p_event and id=p_team and status='confirmed';if not found then raise exception 'Team unavailable';end if;
end $$;
create function public.plg_round_robin(e public.plg_events) returns int language plpgsql security definer set search_path='' as $$
declare c jsonb:=e.competition; ids bigint[];n int;grp int;ng int;rep int;r int;j int;mr int;d date;slot int;m int:=(c->>'match_games')::int;pernight int:=(c->>'matchups_per_night')::int;a bigint;h bigint;tmp bigint;total int:=0;
begin
 ng:=case when c->>'format'='group' then (c->>'groups')::int else 1 end;
 if ng>1 and c->>'group_assignment'='manual' and exists(select 1 from public.plg_teams where event_id=e.id and status='confirmed' and group_no is null) then raise exception 'Assign every team to a group first';end if;
 if ng>1 and c->>'group_assignment'='seeded' and exists(select 1 from public.plg_teams where event_id=e.id and status='confirmed' and seed_no is null) then raise exception 'Assign every team a seed first';end if;
 if ng>1 and c->>'group_assignment'<>'manual' then
 with ranked as(select id,row_number() over(order by case when c->>'group_assignment'='seeded' then seed_no end nulls last,case when c->>'group_assignment'='random' then random() end,id) rn from public.plg_teams where event_id=e.id and status='confirmed') update public.plg_teams t set group_no=((ranked.rn-1)%ng+1)::int from ranked where t.id=ranked.id;
 end if;
 for grp in 1..ng loop
 select array_agg(id order by coalesce(seed_no,2147483647),id) into ids from public.plg_teams where event_id=e.id and status='confirmed' and (ng=1 or group_no=grp);
 n:=coalesce(cardinality(ids),0);if n<2 then raise exception 'Each group needs at least two confirmed teams';end if;
 if n%2=1 then ids:=array_append(ids,null::bigint);n:=n+1;end if;
 d:=greatest(e.first_game_date,(now() at time zone e.timezone)::date);slot:=1;mr:=0;
 while not(extract(isodow from d)::int=any(e.game_days)) or (d+e.game_times[1]) at time zone e.timezone<=now() loop d:=d+1;end loop;
 for rep in 1..(c->>'repeats')::int loop
 for r in 1..n-1 loop
 while not(extract(isodow from d)::int=any(e.game_days)) loop d:=d+1;end loop;
 mr:=mr+1;
 for j in 1..n/2 loop
 a:=ids[j];h:=ids[n+1-j];if a is not null and h is not null then if (r+j+rep)%2=0 then tmp:=a;a:=h;h:=tmp;end if;total:=total+public.plg_insert_match(e,a,h,mr,1,d,slot,true);end if;
 end loop;
 tmp:=ids[n];ids:=array[ids[1],tmp]||ids[2:n-1];slot:=slot+m;if slot>pernight*m then slot:=1;d:=d+1;end if;
 end loop;end loop;end loop;return total;
end $$;

-- Swiss: snapshot the ranking before a batch; subsequent opponents are selected from that frozen order.
create function public.plg_swiss_batch(e public.plg_events,vis boolean) returns int language plpgsql security definer set search_path='' as $$
declare c jsonb:=e.competition;m int:=(c->>'match_games')::int;pernight int:=(c->>'matchups_per_night')::int;
 bn int;mr int;limit_r int;rounds int;slot int;d date;last_day date;last_time time;active bigint[];remaining bigint[];a bigint;h bigint;bye bigint;k int;total int:=0;freq text:=c->>'frequency';
begin
 if exists(select 1 from public.plg_games where event_id=e.id and (not visible or (not voided and finalized_at is null))) then raise exception 'Finalize and publish the existing batch first';end if;
 select coalesce(max(batch_no),0)+1,coalesce(max(matchup_no),0),max((starts_at at time zone e.timezone)::date) into bn,mr,last_day from public.plg_games where event_id=e.id and kind='regular';
 mr:=greatest(mr,coalesce((select max(matchup_no) from public.plg_byes where event_id=e.id),0));
 limit_r:=(c->>'swiss_rounds')::int;
 if mr>=limit_r then return 0;end if;
 select array_agg(r.team_id order by r.pair_score desc,case when c->>'tiebreak'='opponent_strength' then r.strength when c->>'tiebreak'='wins' then r.gw else r.gf-r.ga end desc,coalesce(t.seed_no,2147483647),r.team_id) into active from public.plg_rank(e.id) r join public.plg_teams t on t.id=r.team_id where c->>'finish'='fixed' or (r.sw<(c->>'qualify_wins')::int and r.sl<(c->>'eliminate_losses')::int);
 if coalesce(cardinality(active),0)<2 then return 0;end if;
 if bn=1 and c->>'seed'='random' then select array_agg(x order by random()) into active from unnest(active) x;end if;
 if bn=1 and c->>'seed'='manual' and exists(select 1 from public.plg_teams where event_id=e.id and status='confirmed' and seed_no is null) then raise exception 'Assign a seed to every confirmed team';end if;
 slot:=1;d:=coalesce(last_day+1,e.first_game_date);
 if last_day is not null and freq='week' then d:=date_trunc('week',last_day::timestamp)::date+7;end if;
 if last_day is not null and freq='matchup' then
 select max((starts_at at time zone e.timezone)::time) into last_time from public.plg_games where event_id=e.id and (starts_at at time zone e.timezone)::date=last_day;
 select min(i) into slot from generate_series(1,pernight*m,m) i where e.game_times[i]>last_time and (last_day+e.game_times[i]) at time zone e.timezone>now();
 if slot is not null then d:=last_day;else slot:=1;end if;
 end if;
 if d<(now() at time zone e.timezone)::date then d:=(now() at time zone e.timezone)::date;slot:=1;end if;
 while not(extract(isodow from d)::int=any(e.game_days)) or (d+e.game_times[slot]) at time zone e.timezone<=now() loop d:=d+1;slot:=1;end loop;
 rounds:=case freq when 'week' then pernight*(select count(distinct day) from unnest(e.game_days) day where day>=extract(isodow from d)::int) when 'night' then pernight else 1 end;
 rounds:=least(rounds,limit_r-mr);
 for k in 1..rounds loop
 mr:=mr+1;remaining:=active;
 if cardinality(remaining)%2=1 then
 select u.x into bye from unnest(remaining) with ordinality u(x,ord) order by (select count(*) from public.plg_byes b where b.event_id=e.id and b.team_id=u.x),ord desc limit 1;
 insert into public.plg_byes values(e.id,bye,mr,bn);remaining:=array_remove(remaining,bye);
 end if;
 while cardinality(remaining)>0 loop
 a:=remaining[1];remaining:=array_remove(remaining,a);
 select u.x into h from unnest(remaining) with ordinality u(x,ord)
 where c->>'repeat_policy'<>'never' or not exists(select 1 from public.plg_games g where g.event_id=e.id and ((g.home_id=a and g.away_id=u.x) or (g.away_id=a and g.home_id=u.x)))
 order by case when c->>'repeat_policy'='avoid' and exists(select 1 from public.plg_games g where g.event_id=e.id and ((g.home_id=a and g.away_id=u.x) or (g.away_id=a and g.home_id=u.x))) then 1 else 0 end,ord limit 1;
 if h is null then raise exception 'No valid non-repeat pairing found. Staff review required.';end if;
 remaining:=array_remove(remaining,h);total:=total+public.plg_insert_match(e,a,h,mr,bn,d,slot,vis);
 end loop;
 slot:=slot+m;if slot>pernight*m then slot:=1;d:=d+1;while not(extract(isodow from d)::int=any(e.game_days)) loop d:=d+1;end loop;end if;
 end loop;return total;
end $$;
create or replace function public.plg_finalize(p_event bigint) returns int language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event for update;
 if e.id is null or e.status<>'open' or clock_timestamp()<e.registration_deadline then raise exception 'Wait until the registration deadline';end if;
 update public.plg_teams t set status=case when t.status='ready' and (select count(*) from public.plg_rosters r where r.team_id=t.id and not exists(select 1 from public.bans b where b.user_id=r.user_id))>=e.roster_min and not exists(select 1 from public.bans b where b.user_id=t.owner_id) then 'confirmed' else 'disqualified' end where t.event_id=e.id;
 update public.plg_offers set status='withdrawn' where event_id=e.id and status='pending';
 update public.plg_events set status='locked',pairing_error=null where id=e.id;
 return 0;
end $$;
create function public.plg_generate(p_event bigint) returns int language plpgsql security definer set search_path='' as $$
declare e public.plg_events;n int;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event for update;
 if e.id is null or e.status not in ('locked','published') then raise exception 'Validate teams first';end if;
 if e.competition->>'format'='custom' then raise exception 'Use manual matchup creation';end if;
 if e.competition->>'format'='swiss' then n:=public.plg_swiss_batch(e,e.status='published' and e.competition->>'publish'='auto');
 elsif e.status='locked' and not exists(select 1 from public.plg_games where event_id=e.id) then n:=public.plg_round_robin(e);
 else raise exception 'Schedule already exists';end if;
 update public.plg_events set pairing_error=null where id=e.id;return n;
end $$;
create or replace function public.plg_publish(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 perform 1 from public.plg_events where id=p_event and status in ('locked','published') for update;
 if not found or not exists(select 1 from public.plg_games where event_id=p_event) then raise exception 'No schedule to publish';end if;
 update public.plg_games set visible=true where event_id=p_event and not visible;
 update public.plg_events set status='published' where id=p_event;
end $$;
create function public.plg_manual_match(p_event bigint,p_home bigint,p_away bigint,p_date date,p_slot int) returns int language plpgsql security definer set search_path='' as $$
declare e public.plg_events;mr int;m int;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event and status='locked' for update;
 if e.id is null or e.competition->>'format'<>'custom' then raise exception 'Only an unpublished custom schedule can add matchups';end if;
 m:=(e.competition->>'match_games')::int;
 if p_home=p_away or (select count(*) from public.plg_teams where event_id=e.id and status='confirmed' and id in (p_home,p_away))<>2 or p_date<e.first_game_date or not(extract(isodow from p_date)::int=any(e.game_days)) or p_slot<1 or (p_slot-1)%m<>0 or p_slot+m-1>(e.competition->>'matchups_per_night')::int*m or (p_date+e.game_times[p_slot]) at time zone e.timezone<=now() then raise exception 'Invalid teams, date or slot';end if;
 -- Shared matchup number for every game at the same slot, independent of team.
 select coalesce(max(matchup_no),0)+1 into mr from public.plg_games where event_id=e.id;
 return public.plg_insert_match(e,p_away,p_home,mr,1,p_date,p_slot,true);
end $$;
create function public.plg_remove_match(p_event bigint,p_game bigint) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;g public.plg_games;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event and status='locked' for update;
 if e.id is null or e.competition->>'format'<>'custom' then raise exception 'Only custom draft schedules can remove matchups';end if;
 select * into g from public.plg_games where event_id=p_event and id=p_game;
 if g.id is null then raise exception 'Game unavailable';end if;
 delete from public.plg_games where event_id=p_event and matchup_no=g.matchup_no;
end $$;
-- Move a whole matchup to an unused slot before publishing; preserves its opponent and series identity.
create function public.plg_move_match(p_event bigint,p_game bigint,p_date date,p_slot int) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;g public.plg_games;m int;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event and status in ('locked','published') for update;
 select * into g from public.plg_games where event_id=p_event and id=p_game;
 if e.id is null or g.id is null or (e.status='published' and g.visible) then raise exception 'Only unpublished matchups may be moved';end if;
 m:=(e.competition->>'match_games')::int;
 if p_date<e.first_game_date or not(extract(isodow from p_date)::int=any(e.game_days)) or p_slot<1 or (p_slot-1)%m<>0 or p_slot+m-1>(e.competition->>'matchups_per_night')::int*m or (p_date+e.game_times[p_slot]) at time zone e.timezone<=now() then raise exception 'Invalid date or time slot';end if;
 if exists(select 1 from public.plg_games x where x.event_id=e.id and x.matchup_no<>g.matchup_no and x.starts_at in (select (p_date+e.game_times[i]) at time zone e.timezone from generate_series(p_slot,p_slot+m-1)i) and (x.home_id in (g.home_id,g.away_id) or x.away_id in (g.home_id,g.away_id))) then raise exception 'Team already scheduled at this time';end if;
 -- A round contains multiple teams; update only this pair.
 if exists(select 1 from public.plg_games x where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id) and x.finalized_at is not null) then raise exception 'Matchup has results';end if;
 update public.plg_games x set starts_at=(p_date+e.game_times[p_slot+x.game_no-1]) at time zone e.timezone where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id);
end $$;
-- Automatically advance Swiss only once all the current batch's required games are final.
create or replace function public.plg_record_result(p_event bigint,p_game bigint,p_home int,p_away int,p_ot boolean) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;g public.plg_games;m int;hw int;aw int;first_home bigint;first_away bigint;
begin
 if public.plg_staff_access() is null then raise exception 'Pro League staff only';end if;
 select * into e from public.plg_events where id=p_event and status='published' for update;
 if e.id is null then raise exception 'Publish the schedule before recording results';end if;
 select * into g from public.plg_games where event_id=p_event and id=p_game and visible for update;
 if g.id is null or g.voided then raise exception 'Game unavailable or not required';end if;
 if p_home is null or p_away is null or p_home=p_away or p_ot is null then raise exception 'Enter a decisive final score';end if;
 if e.competition->>'format'='swiss' and exists(select 1 from public.plg_games where event_id=p_event and batch_no>g.batch_no) then raise exception 'Earlier Swiss results are locked after next batch generation';end if;
 m:=(e.competition->>'match_games')::int;
 if m>1 and exists(select 1 from public.plg_games x where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id) and x.game_no<g.game_no and x.finalized_at is null) then raise exception 'Record earlier games in the series first';end if;
 if m>1 and g.finalized_at is not null and exists(select 1 from public.plg_games x where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id) and x.game_no>g.game_no and x.finalized_at is not null) then raise exception 'Cannot change earlier series results after later games are finalized';end if;
 update public.plg_games set home_score=p_home,away_score=p_away,overtime=p_ot,finalized_at=now() where id=p_game;
 if m in (3,5,7) then
 select count(*) filter(where (x.home_id=g.home_id and x.home_score>x.away_score) or (x.away_id=g.home_id and x.away_score>x.home_score)),count(*) filter(where (x.home_id=g.away_id and x.home_score>x.away_score) or (x.away_id=g.away_id and x.away_score>x.home_score)) into hw,aw from public.plg_games x where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id) and x.finalized_at is not null;
 update public.plg_games x set voided=(greatest(hw,aw)>=m/2+1) where x.event_id=e.id and x.matchup_no=g.matchup_no and x.home_id in (g.home_id,g.away_id) and x.away_id in (g.home_id,g.away_id) and x.finalized_at is null and x.game_no>g.game_no;
 end if;
 if e.competition->>'format'='swiss' and (e.competition->>'auto_pair')::boolean and not exists(select 1 from public.plg_games where event_id=e.id and (not visible or (not voided and finalized_at is null))) then
 begin
 perform public.plg_swiss_batch(e,e.competition->>'publish'='auto');
 update public.plg_events set pairing_error=null where id=e.id;
 exception when others then
 update public.plg_events set pairing_error=left(sqlerrm,300) where id=e.id;
 end;
 end if;
end $$;
create or replace function public.plg_complete(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;mr int;active int;
begin
 if not public.plg_lead() then raise exception 'Leadership only';end if;
 select * into e from public.plg_events where id=p_event and status='published' for update;
 if e.id is null then raise exception 'Event is not published';end if;
 if exists(select 1 from public.plg_games where event_id=p_event and (not visible or (not voided and finalized_at is null))) then raise exception 'All required games must be published and finalized';end if;
 if e.competition->>'format'='swiss' then
 select greatest(coalesce((select max(matchup_no) from public.plg_games where event_id=p_event),0),coalesce((select max(matchup_no) from public.plg_byes where event_id=p_event),0)) into mr;
 select count(*) into active from public.plg_rank(e.id) r where e.competition->>'finish'='fixed' or (r.sw<(e.competition->>'qualify_wins')::int and r.sl<(e.competition->>'eliminate_losses')::int);
 if mr<(e.competition->>'swiss_rounds')::int and (e.competition->>'finish'='fixed' or active>=2) then raise exception 'Swiss stage has remaining rounds';end if;
 end if;
 update public.plg_events set status='complete' where id=p_event;
end $$;
create function public.plg_competition_view(p_event bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.plg_events;staff boolean:=public.plg_staff_access() is not null;
begin
 select * into e from public.plg_events where id=p_event and (status in ('published','complete') or staff);
 if e.id is null then return jsonb_build_object('ranks','[]'::jsonb,'byes','[]'::jsonb);end if;
 return jsonb_build_object('ranks',coalesce((select jsonb_agg(to_jsonb(r)) from public.plg_rank(e.id) r),'[]'),'byes',coalesce((select jsonb_agg(to_jsonb(b)) from public.plg_byes b where b.event_id=e.id and (staff or exists(select 1 from public.plg_games g where g.event_id=b.event_id and g.batch_no=b.batch_no and g.visible))),'[]'));
end $$;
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
 'games',case when e.status in ('published','complete') or public.plg_staff_access() is not null then coalesce((select jsonb_agg(to_jsonb(g) order by starts_at,id) from public.plg_games g where event_id=e.id and (visible or public.plg_staff_access() is not null)),'[]') else '[]'::jsonb end);
end $$;

-- Remove public execution of helpers and grant only the intended endpoints.
revoke execute on function public.plg_config(jsonb,time[],int),public.plg_insert_match(public.plg_events,bigint,bigint,int,int,date,int,boolean),public.plg_match_records(bigint),public.plg_rank(bigint),public.plg_round_robin(public.plg_events),public.plg_swiss_batch(public.plg_events,boolean) from public,anon,authenticated;
revoke execute on function public.plg_admin_create(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean),public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean) from public,anon,authenticated;
revoke execute on function public.plg_create_competition(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb),public.plg_edit_competition(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb),public.plg_set_seed(bigint,bigint,int,int),public.plg_generate(bigint),public.plg_manual_match(bigint,bigint,bigint,date,int),public.plg_remove_match(bigint,bigint),public.plg_move_match(bigint,bigint,date,int),public.plg_competition_view(bigint) from public,anon,authenticated;
grant execute on function public.plg_create_competition(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb),public.plg_edit_competition(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb),public.plg_set_seed(bigint,bigint,int,int),public.plg_generate(bigint),public.plg_manual_match(bigint,bigint,bigint,date,int),public.plg_remove_match(bigint,bigint),public.plg_move_match(bigint,bigint,date,int) to authenticated;
grant execute on function public.plg_competition_view(bigint) to anon,authenticated;

-- Individual regular-season and playoff leaderboards from finalized box scores.
create function public.plg_event_stats(p_event bigint) returns table(user_id uuid, name text, team text, kind text, role text, gp bigint, goals bigint, assists bigint, points bigint, plusminus bigint, shots bigint,hits bigint,pim bigint,sa bigint,ga bigint,wins bigint,losses bigint,otl bigint,shutouts bigint) language sql stable security definer set search_path='' as $$
 select p.user_id,public.player_name(p.user_id),t.name,g.kind,case when p.pos='G' then 'G' else 'S' end,count(*),sum(p.g),sum(p.a),sum(p.g+p.a),sum(p.pm),sum(p.sog),sum(p.hits),sum(p.pim),sum(p.sa),sum(p.ga),
 count(*) filter(where (p.team_id=g.home_id and g.home_score>g.away_score) or (p.team_id=g.away_id and g.away_score>g.home_score)),
 count(*) filter(where not g.overtime and ((p.team_id=g.home_id and g.home_score<g.away_score) or (p.team_id=g.away_id and g.away_score<g.home_score))),
 count(*) filter(where g.overtime and ((p.team_id=g.home_id and g.home_score<g.away_score) or (p.team_id=g.away_id and g.away_score<g.home_score))),count(*) filter(where p.pos='G' and p.ga=0)
 from public.plg_game_players p join public.plg_games g on g.id=p.game_id join public.plg_events e on e.id=g.event_id join public.plg_teams t on t.id=p.team_id
 where g.event_id=p_event and e.status in ('published','complete') and g.visible and not g.voided and g.finalized_at is not null group by p.user_id,t.name,g.kind,case when p.pos='G' then 'G' else 'S' end
$$;
revoke execute on function public.plg_event_stats(bigint) from public,anon,authenticated;
grant execute on function public.plg_event_stats(bigint) to anon,authenticated;
