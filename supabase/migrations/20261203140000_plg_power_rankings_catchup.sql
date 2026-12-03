-- Catch up for 20261203120800_plg_power_rankings.sql, which was edited after it was first written.
-- If the database applied an earlier copy of that file, this brings it to the final version. Safe to run either way.
alter table public.plg_events add column if not exists planned_rank_weight numeric(8,3) not null default 1 check(planned_rank_weight between 0 and 100);
create or replace function public.plg_power_plan_weight(p_event bigint,p_weight numeric) returns void language plpgsql security definer set search_path='' as $$
declare e public.plg_events;
begin
 perform public.plg_power_require_admin();
 select * into e from public.plg_events where id=p_event and status<>'cancelled' for update;
 if e.id is null then raise exception 'Event unavailable';end if;
 if exists(select 1 from public.plg_power_events where official_event_id=p_event) then raise exception 'Use the staged event ledger to change an existing result weight';end if;
 update public.plg_events set planned_rank_weight=p_weight where id=e.id;
 insert into public.plg_power_audit(actor,action,target_id,details) values(auth.uid(),'plan_event_weight',e.id,jsonb_build_object('previous',e.planned_rank_weight,'new',p_weight));
end $$;
create or replace function public.plg_power_stage_official(p_event bigint,p_weight numeric,p_placements jsonb)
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
create or replace function public.plg_power_event_action(p_id bigint,p_action text,p_weight numeric default null)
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
create or replace function public.plg_power_board_internal(p_rule bigint,p_as_of date,p_event bigint default null)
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
revoke execute on function public.plg_power_plan_weight(bigint,numeric),public.plg_power_stage_official(bigint,numeric,jsonb),public.plg_power_event_action(bigint,text,numeric),public.plg_power_board_internal(bigint,date,bigint) from public,anon,authenticated;
grant execute on function public.plg_power_plan_weight(bigint,numeric),public.plg_power_stage_official(bigint,numeric,jsonb),public.plg_power_event_action(bigint,text,numeric) to authenticated;
