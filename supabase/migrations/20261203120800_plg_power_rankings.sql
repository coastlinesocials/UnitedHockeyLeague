-- Independent Pro League placement ranking ledger. No ranking policy is activated by migration.
alter table public.plg_events add column planned_rank_weight numeric(8,3) not null default 1 check(planned_rank_weight between 0 and 100);
create table public.plg_power_rules (
 id bigint generated always as identity primary key,
 window_days int not null check(window_days between 1 and 3650),
 recent_events int check(recent_events between 1 and 500),
 best_results int check(best_results between 1 and 500),
 recent_scope text not null check(recent_scope in ('league','player')),
 minimum_gp int not null check(minimum_gp between 1 and 100),
 points jsonb not null,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 check(recent_events is null or best_results is null or best_results<=recent_events)
);
create table public.plg_power_state (
 singleton boolean primary key default true check(singleton),
 rule_id bigint references public.plg_power_rules(id),
 published_at timestamptz
);
insert into public.plg_power_state(singleton) values(true);
create table public.plg_power_events (
 id bigint generated always as identity primary key,
 official_event_id bigint unique references public.plg_events(id) on delete restrict,
 source_key text not null unique check(length(source_key) between 1 and 240),
 source_name text not null check(length(source_name) between 1 and 120),
 source_ref text not null check(length(source_ref) between 1 and 1000),
 name text not null check(length(name) between 1 and 160),
 completed_on date not null,
 field_size int not null check(field_size between 2 and 512),
 weight numeric(8,3) not null check(weight between 0 and 100),
 status text not null default 'draft' check(status in ('draft','approved','withdrawn')),
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 approved_at timestamptz
);
create table public.plg_power_orgs (
 id bigint generated always as identity primary key,
 normalized_name text not null,
 name text not null,
 owner_id uuid not null references public.profiles(id) on delete restrict,
 unique(normalized_name,owner_id)
);
create table public.plg_power_finishes (
 id bigint generated always as identity primary key,
 ranking_event_id bigint not null references public.plg_power_events(id) on delete cascade,
 official_team_id bigint references public.plg_teams(id) on delete restrict,
 org_id bigint references public.plg_power_orgs(id),
 team_name text not null check(length(team_name) between 1 and 120),
 placement int not null check(placement between 1 and 512),
 unique(ranking_event_id,team_name),
 unique(ranking_event_id,id),
 unique(ranking_event_id,official_team_id)
);
create table public.plg_power_appearances (
 ranking_event_id bigint not null,
 finish_id bigint not null,
 user_id uuid not null references public.profiles(id) on delete restrict,
 gp int not null check(gp between 1 and 10000),
 primary key(ranking_event_id,user_id),
 foreign key(ranking_event_id,finish_id) references public.plg_power_finishes(ranking_event_id,id) on delete cascade
);
create index plg_power_appearances_user on public.plg_power_appearances(user_id);
create table public.plg_power_audit (
 id bigint generated always as identity primary key,
 actor uuid references public.profiles(id) on delete set null,
 action text not null,
 target_id bigint,
 details jsonb not null default '{}',
 at timestamptz not null default now()
);
create table public.plg_power_snapshots (
 id bigint generated always as identity primary key,
 rule_id bigint not null references public.plg_power_rules(id),
 event_id bigint references public.plg_events(id) on delete restrict,
 as_of date not null,
 label text not null check(length(label) between 1 and 160),
 payload jsonb not null,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table public.plg_power_rules enable row level security;
alter table public.plg_power_state enable row level security;
alter table public.plg_power_events enable row level security;
alter table public.plg_power_orgs enable row level security;
alter table public.plg_power_finishes enable row level security;
alter table public.plg_power_appearances enable row level security;
alter table public.plg_power_audit enable row level security;
alter table public.plg_power_snapshots enable row level security;
revoke all on public.plg_power_rules,public.plg_power_state,public.plg_power_events,public.plg_power_orgs,public.plg_power_finishes,public.plg_power_appearances,public.plg_power_audit,public.plg_power_snapshots from public,anon,authenticated;

create function public.plg_power_require_admin() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.plg_lead() then raise exception 'Pro League administrator only';end if;
end $$;
create function public.plg_power_plan_weight(p_event bigint,p_weight numeric) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 perform public.plg_power_require_admin();
 select * into e from public.plg_events where id=p_event and status<>'cancelled' for update;
 if e.id is null then raise exception 'Event unavailable';end if;
 if exists(select 1 from public.plg_power_events where official_event_id=p_event) then raise exception 'Use the staged event ledger to change an existing result weight';end if;
 update public.plg_events set planned_rank_weight=p_weight where id=e.id;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'plan_event_weight',e.id,jsonb_build_object('previous',e.planned_rank_weight,'new',p_weight));
end $$;
revoke execute on function public.plg_power_plan_weight(bigint,numeric) from public,anon,authenticated;
grant execute on function public.plg_power_plan_weight(bigint,numeric) to authenticated;
create function public.plg_power_normalize(p_name text) returns text language sql immutable set search_path='' as $$
 select lower(regexp_replace(trim(p_name),'\s+',' ','g'))
$$;
create function public.plg_power_save_rule(p_window int,p_recent int,p_best int,p_scope text,p_min_gp int,p_points jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare rid bigint; x record; prev int:=0;
begin
 perform public.plg_power_require_admin();
 if p_points is null or jsonb_typeof(p_points)<>'array' then raise exception 'Placement points must be an array';end if;
 if jsonb_array_length(p_points) not between 1 and 512 then raise exception 'Set at least one placement band';end if;
 for x in select * from jsonb_to_recordset(p_points) as v(through int,points numeric) loop
  if x.through is null or x.through<=prev or x.through>512 or x.points is null or x.points<0 or x.points>1000000 then raise exception 'Placement bands must increase; points must be between zero and one million';end if;
  prev:=x.through;
 end loop;
 insert into public.plg_power_rules(window_days,recent_events,best_results,recent_scope,minimum_gp,points,created_by)
 values(p_window,p_recent,p_best,p_scope,p_min_gp,p_points,auth.uid()) returning id into rid;
 insert into public.plg_power_audit(actor,action,target_id) values(auth.uid(),'save_rule',rid);
 return rid;
end $$;
create function public.plg_power_publish_rule(p_rule bigint) returns void language plpgsql security definer set search_path='' as $$
declare prior bigint;
begin
 perform public.plg_power_require_admin();
 select rule_id into prior from public.plg_power_state where singleton for update;
 if not exists(select 1 from public.plg_power_rules where id=p_rule) then raise exception 'Rule version not found';end if;
 update public.plg_power_state set rule_id=p_rule,published_at=now() where singleton;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'publish_rule',p_rule,jsonb_build_object('previous',prior));
end $$;

-- Staff explicitly enter final placements. Never infer tournament finish from preliminary standings.
create function public.plg_power_stage_official(p_event bigint,p_weight numeric,p_placements jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare e public.plg_events; rid bigint; x record; t public.plg_teams; fid bigint; oid bigint; n int; dt date;
begin
 perform public.plg_power_require_admin();
 select * into e from public.plg_events where id=p_event and status='complete' for update;
 if e.id is null then raise exception 'Only completed official Pro League events can be staged';end if;
 select count(*) into n from public.plg_teams where event_id=p_event and status='confirmed';
 select max((g.finalized_at at time zone 'UTC')::date) into dt from public.plg_games g where g.event_id=p_event and not g.voided and g.visible and g.finalized_at is not null;
 if n<2 or dt is null then raise exception 'Event needs completed games and at least two confirmed teams';end if;
 if p_placements is null or jsonb_typeof(p_placements)<>'array' then raise exception 'Enter final placements';end if;
 if jsonb_array_length(p_placements)<>n then raise exception 'Provide one placement for every confirmed team';end if;
 if (select count(distinct v.team_id) from jsonb_to_recordset(p_placements) as v(team_id bigint,placement int))<>n then raise exception 'Duplicate or missing team';end if;
 if exists(select 1 from public.plg_game_players p join public.plg_games g on g.id=p.game_id where g.event_id=p_event and not g.voided and g.visible and g.finalized_at is not null group by p.user_id having count(distinct p.team_id)>1) then raise exception 'A player appeared for multiple teams; resolve placement attribution before ranking this event';end if;
 insert into public.plg_power_events(official_event_id,source_key,source_name,source_ref,name,completed_on,field_size,weight,created_by)
 values(e.id,'official:'||e.id,'UHL Pro League','Official event '||e.id,e.name,dt,n,p_weight,auth.uid()) returning id into rid;
 update public.plg_events set planned_rank_weight=p_weight where id=e.id;
 for x in select * from jsonb_to_recordset(p_placements) as v(team_id bigint,placement int) loop
  select * into t from public.plg_teams where id=x.team_id and event_id=e.id and status='confirmed';
  if t.id is null or x.placement is null or x.placement not between 1 and n then raise exception 'Invalid final placement or team';end if;
  insert into public.plg_power_orgs(normalized_name,name,owner_id) values(public.plg_power_normalize(t.name),t.name,t.owner_id)
  on conflict(normalized_name,owner_id) do update set name=excluded.name returning id into oid;
  insert into public.plg_power_finishes(ranking_event_id,official_team_id,org_id,team_name,placement)
  values(rid,t.id,oid,t.name,x.placement) returning id into fid;
  insert into public.plg_power_appearances(ranking_event_id,finish_id,user_id,gp)
  select rid,fid,p.user_id,count(*)::int from public.plg_game_players p join public.plg_games g on g.id=p.game_id
  where g.event_id=e.id and g.visible and not g.voided and g.finalized_at is not null and p.team_id=t.id and t.id in (g.home_id,g.away_id) group by p.user_id;
 end loop;
 if not exists(select 1 from public.plg_power_appearances where ranking_event_id=rid) then raise exception 'No verified individual box score appearances';end if;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'stage_official',rid,jsonb_build_object('event',e.id));
 return rid;
end $$;

-- External imports use verified UHL account UUIDs and documented appearances.
-- Unmatched players are omitted; no invented identities or official career stats.
create function public.plg_power_stage_external(p_source text,p_key text,p_ref text,p_name text,p_completed date,p_field int,p_weight numeric,p_results jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare rid bigint; fid bigint; t record; p record;
begin
 perform public.plg_power_require_admin();
 if p_completed is null or p_completed>current_date then raise exception 'Completion date must be in the past or today';end if;
 if nullif(trim(p_source),'') is null or nullif(trim(p_key),'') is null or nullif(trim(p_ref),'') is null then raise exception 'Source, unique event identifier and evidence reference are required';end if;
 if p_results is null or jsonb_typeof(p_results)<>'array' then raise exception 'Import must contain team results';end if;
 if jsonb_array_length(p_results) not between 1 and p_field then raise exception 'Invalid number of team results';end if;
 if (select count(distinct public.plg_power_normalize(v.team)) from jsonb_to_recordset(p_results) as v(team text))<>jsonb_array_length(p_results) then raise exception 'Duplicate team names';end if;
 insert into public.plg_power_events(source_key,source_name,source_ref,name,completed_on,field_size,weight,created_by)
 values('external:'||public.plg_power_normalize(p_source)||':'||trim(p_key),trim(p_source),trim(p_ref),trim(p_name),p_completed,p_field,p_weight,auth.uid()) returning id into rid;
 for t in select * from jsonb_to_recordset(p_results) as v(team text,placement int,players jsonb) loop
  if nullif(trim(t.team),'') is null or t.placement is null or t.placement not between 1 and p_field or t.players is null or jsonb_typeof(t.players)<>'array' then raise exception 'Invalid team result';end if;
  if jsonb_array_length(t.players)>100 then raise exception 'Too many players on imported team';end if;
  insert into public.plg_power_finishes(ranking_event_id,team_name,placement) values(rid,trim(t.team),t.placement) returning id into fid;
  for p in select * from jsonb_to_recordset(t.players) as v(user_id uuid,gp int) loop
   if p.user_id is null or p.gp is null or p.gp<1 then raise exception 'Verified account and positive games played required';end if;
   insert into public.plg_power_appearances(ranking_event_id,finish_id,user_id,gp) values(rid,fid,p.user_id,p.gp);
  end loop;
 end loop;
 if not exists(select 1 from public.plg_power_appearances where ranking_event_id=rid) then raise exception 'Import at least one verified player appearance';end if;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'stage_external',rid,jsonb_build_object('source',p_source,'reference',p_ref));
 return rid;
end $$;

create function public.plg_power_event_action(p_id bigint,p_action text,p_weight numeric default null)
returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_power_events;
begin
 perform public.plg_power_require_admin();
 select * into e from public.plg_power_events where id=p_id for update;
 if e.id is null then raise exception 'Ranking event not found';end if;
 if p_action='approve' then
  if e.status<>'draft' then raise exception 'Only draft results can be approved';end if;
  if e.completed_on>current_date then raise exception 'Event has not completed';end if;
  if e.official_event_id is not null and not exists(select 1 from public.plg_events where id=e.official_event_id and status='complete') then raise exception 'Official event is no longer complete';end if;
  -- Allow tied competition placements (1,2,2,4); no overlapping rank groups.
  if exists(select 1 from (select placement,count(*) n,lead(placement) over(order by placement) nxt from public.plg_power_finishes where ranking_event_id=e.id group by placement) b where nxt<placement+n or placement+n-1>e.field_size) then raise exception 'Placement groups overlap or exceed the field';end if;
  if e.official_event_id is not null and (select min(placement) from public.plg_power_finishes where ranking_event_id=e.id)<>1 then raise exception 'Official results must include first place';end if;
  update public.plg_power_events set status='approved',approved_at=now() where id=e.id;
 elsif p_action='withdraw' then
  if e.status='withdrawn' then raise exception 'Already withdrawn';end if;
  update public.plg_power_events set status='withdrawn' where id=e.id;
 elsif p_action='weight' then
  if e.status='withdrawn' then raise exception 'Withdrawn results cannot be reweighted';end if;
  update public.plg_power_events set weight=p_weight where id=e.id;
 elsif p_action='discard' then
  if e.status<>'draft' then raise exception 'Only an unpublished draft can be discarded; withdraw approved results first';end if;
  insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'discard_draft',e.id,jsonb_build_object('event',to_jsonb(e),'finishes',coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('appearances',coalesce((select jsonb_agg(to_jsonb(a)) from public.plg_power_appearances a where a.finish_id=f.id),'[]'))) from public.plg_power_finishes f where f.ranking_event_id=e.id),'[]')));
  delete from public.plg_power_events where id=e.id;
  return;
 elsif p_action='reopen' then
  if e.status<>'withdrawn' then raise exception 'Withdraw results first';end if;
  update public.plg_power_events set status='draft',approved_at=null where id=e.id;
 else raise exception 'Unknown action';end if;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),p_action,e.id,jsonb_build_object('previous_status',e.status,'previous_weight',e.weight,'new_weight',p_weight));
end $$;

-- Internal calculation. Date cutoff is inclusive (window_days calendar days).
-- Scope league = last N approved ranked events globally; player = last N eligible appearances.
-- Best N by weighted finish points after recency; equal scores prefer recent events.
create function public.plg_power_scores(p_rule bigint,p_as_of date)
returns table(user_id uuid,ranking_event_id bigint,finish_id bigint,completed_on date,placement int,gp int,raw_points numeric,weight numeric,awarded numeric,counted boolean,source_name text,event_name text,team_name text,external boolean)
language sql stable security definer set search_path='' as $$
 with rule as(select * from public.plg_power_rules where id=p_rule),
 eligible_events as(
 select e.*,row_number() over(order by e.completed_on desc,e.id desc) recent_no
 from public.plg_power_events e cross join rule r
 where e.status='approved' and e.weight>0 and e.completed_on between p_as_of-(r.window_days-1) and p_as_of
 ),
 appearances as(
 select a.user_id,e.id ranking_event_id,f.id finish_id,e.completed_on,f.placement,a.gp,
 coalesce((select (band->>'points')::numeric from jsonb_array_elements(r.points) band where (band->>'through')::int>=f.placement order by (band->>'through')::int limit 1),0) raw_points,
 e.weight,e.source_name,e.name event_name,f.team_name,e.official_event_id is null external,
 r.recent_events,r.recent_scope,r.best_results,e.recent_no,
 row_number() over(partition by a.user_id order by e.completed_on desc,e.id desc) player_recent
 from eligible_events e join public.plg_power_appearances a on a.ranking_event_id=e.id
 join public.plg_power_finishes f on f.id=a.finish_id cross join rule r where a.gp>=r.minimum_gp
 ),
 recent as(
 select a.*,round(a.raw_points*a.weight,3) awarded
 from appearances a where a.recent_events is null or case a.recent_scope when 'league' then a.recent_no else a.player_recent end<=a.recent_events
 ),
 best as(
 select a.*,row_number() over(partition by a.user_id order by a.awarded desc,a.completed_on desc,a.ranking_event_id desc) best_no from recent a
 )
 select b.user_id,b.ranking_event_id,b.finish_id,b.completed_on,b.placement,b.gp,b.raw_points,b.weight,b.awarded,(b.best_results is null or b.best_no<=b.best_results),b.source_name,b.event_name,b.team_name,b.external from best b
$$;

create function public.plg_power_board_internal(p_rule bigint,p_as_of date,p_event bigint default null)
returns jsonb language sql stable security definer set search_path='' as $$
 with scores as materialized(select * from public.plg_power_scores(p_rule,p_as_of)),
 player_sums as(
 select s.user_id,sum(s.awarded) filter(where s.counted) points,count(*) filter(where s.counted) events,
 bool_or(s.external) filter(where s.counted) external_seed,
 jsonb_agg(to_jsonb(s)-'user_id' order by s.completed_on desc,s.ranking_event_id desc) breakdown
 from scores s group by s.user_id
 ),
 players as(
 select p.*,rank() over(order by p.points desc) rank,public.player_name(p.user_id) name
 from player_sums p where p.events>0
 ),
 clubs as(
 select t.id,t.name,t.abbr,t.owner_id,t.logo_path,e.name event_name
 from public.plg_teams t join public.plg_events e on e.id=t.event_id
 where p_event is not null and t.event_id=p_event and e.status not in ('draft','cancelled') and t.status in ('ready','confirmed')
 ),
 members as(
 select c.id team_id,r.user_id,p.points,p.rank,public.player_name(r.user_id) name,
 row_number() over(partition by c.id order by p.points desc nulls last,r.user_id) n
 from clubs c join public.plg_rosters r on r.team_id=c.id left join players p on p.user_id=r.user_id
 ),
 team_sums as(
 select c.id,c.name,c.abbr,c.logo_path,c.event_name,
 (select count(*) from members m where m.team_id=c.id) roster_count,
 (select count(*) from members m where m.team_id=c.id and m.points is not null) rated_count,
 (select case when count(m.points)=6 then round(sum(m.points)/6,3) end from members m where m.team_id=c.id and m.n<=6) rating,
 coalesce((select jsonb_agg(jsonb_build_object('user_id',m.user_id,'name',m.name,'points',m.points,'rank',m.rank,'counts',m.n<=6 and m.points is not null) order by m.n) from members m where m.team_id=c.id),'[]') members,
 coalesce((select jsonb_agg(jsonb_build_object('event',pe.name,'date',pe.completed_on,'team',f.team_name,'placement',f.placement,'field_size',pe.field_size) order by pe.completed_on desc,pe.id desc)
 from public.plg_power_orgs o join public.plg_power_finishes f on f.org_id=o.id join public.plg_power_events pe on pe.id=f.ranking_event_id
 where o.normalized_name=public.plg_power_normalize(c.name) and o.owner_id=c.owner_id and pe.status='approved' and pe.completed_on<=p_as_of),'[]') history
 from clubs c
 ),
 teams as(select t.*,case when t.rating is not null then rank() over(order by t.rating desc nulls last) end rank from team_sums t)
 select jsonb_build_object(
 'rule', (select to_jsonb(r)-'created_by' from public.plg_power_rules r where id=p_rule),
 'as_of',p_as_of,'event_id',p_event,
 'players',coalesce((select jsonb_agg(to_jsonb(p) order by p.rank,p.name,p.user_id) from players p),'[]'),
 'teams',coalesce((select jsonb_agg(to_jsonb(t) order by t.rank nulls last,t.name,t.id) from teams t),'[]')
 )
$$;
create function public.plg_power_public(p_event bigint default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select public.plg_power_board_internal(s.rule_id,current_date,p_event) from public.plg_power_state s where singleton
$$;
create function public.plg_power_preview(p_rule bigint,p_event bigint default null,p_as_of date default current_date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.plg_power_require_admin();
 if not exists(select 1 from public.plg_power_rules where id=p_rule) then raise exception 'Rule version not found';end if;
 if p_as_of is null or p_as_of>current_date then raise exception 'Invalid ranking date';end if;
 return public.plg_power_board_internal(p_rule,p_as_of,p_event);
end $$;
create function public.plg_power_snapshot(p_event bigint,p_label text)
returns bigint language plpgsql security definer set search_path='' as $$
declare rid bigint; sid bigint;
begin
 perform public.plg_power_require_admin();
 select rule_id into rid from public.plg_power_state where singleton for share;
 if rid is null then raise exception 'Publish a rule first';end if;
 if p_event is not null and not exists(select 1 from public.plg_events where id=p_event and status<>'draft') then raise exception 'Select a non-draft event';end if;
 insert into public.plg_power_snapshots(rule_id,event_id,as_of,label,payload,created_by) values(rid,p_event,current_date,trim(p_label),public.plg_power_board_internal(rid,current_date,p_event),auth.uid()) returning id into sid;
 insert into public.plg_power_audit(actor,action,target_id) values(auth.uid(),'snapshot',sid);
 return sid;
end $$;
create function public.plg_power_admin()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.plg_power_require_admin();
 return jsonb_build_object(
 'active_rule',(select rule_id from public.plg_power_state where singleton),
 'rules',coalesce((select jsonb_agg(to_jsonb(r) order by id desc) from public.plg_power_rules r),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('finishes',coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('players',coalesce((select jsonb_agg(jsonb_build_object('user_id',a.user_id,'name',public.player_name(a.user_id),'gp',a.gp) order by a.gp desc,a.user_id) from public.plg_power_appearances a where a.finish_id=f.id),'[]')) order by f.placement,f.team_name) from public.plg_power_finishes f where f.ranking_event_id=e.id),'[]')) order by e.completed_on desc,e.id desc) from public.plg_power_events e),'[]'),
 'snapshots',coalesce((select jsonb_agg(to_jsonb(s)-'payload' order by id desc) from public.plg_power_snapshots s),'[]'),
 'audit',coalesce((select jsonb_agg(to_jsonb(a) order by id desc) from (select * from public.plg_power_audit order by id desc limit 50)a),'[]')
 );
end $$;
create function public.plg_power_get_snapshot(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.plg_power_require_admin();
 return (select payload from public.plg_power_snapshots where id=p_id);
end $$;
revoke execute on function public.plg_power_require_admin(),public.plg_power_normalize(text),public.plg_power_scores(bigint,date),public.plg_power_board_internal(bigint,date,bigint) from public,anon,authenticated;
revoke execute on function public.plg_power_save_rule(int,int,int,text,int,jsonb),public.plg_power_publish_rule(bigint),public.plg_power_stage_official(bigint,numeric,jsonb),public.plg_power_stage_external(text,text,text,text,date,int,numeric,jsonb),public.plg_power_event_action(bigint,text,numeric),public.plg_power_preview(bigint,bigint,date),public.plg_power_snapshot(bigint,text),public.plg_power_admin(),public.plg_power_get_snapshot(bigint),public.plg_power_public(bigint) from public,anon,authenticated;
grant execute on function public.plg_power_save_rule(int,int,int,text,int,jsonb),public.plg_power_publish_rule(bigint),public.plg_power_stage_official(bigint,numeric,jsonb),public.plg_power_stage_external(text,text,text,text,date,int,numeric,jsonb),public.plg_power_event_action(bigint,text,numeric),public.plg_power_preview(bigint,bigint,date),public.plg_power_snapshot(bigint,text),public.plg_power_admin(),public.plg_power_get_snapshot(bigint) to authenticated;
grant execute on function public.plg_power_public(bigint) to anon,authenticated;
