-- Automatic expiry of approved main UHL IR periods.
-- All cutoffs are Eastern local time, including daylight saving transitions.
create extension if not exists pg_cron;
alter table public.uhl_ir_requests add column period_kind text not null default 'regular' check(period_kind in ('regular','playoff'));
update public.uhl_ir_requests q set period_kind='playoff'
where exists(select 1 from public.games g where g.season_id=q.season_id and g.kind='playoff' and g.starts_at=q.starts_at);
create function public.uhl_ir_end(sid text,p_kind text,wk int,duration int,first_at timestamptz) returns timestamptz
language sql stable security definer set search_path='' as $$
 select ((max((g.starts_at at time zone 'America/New_York')::date)+1)+time '12:00') at time zone 'America/New_York'
 from public.games g where g.season_id=sid and g.kind=p_kind and g.status<>'cancelled'
 and (case when p_kind='regular' then g.week=wk+duration-1
 else date_trunc('week',g.starts_at at time zone 'America/New_York')=date_trunc('week',first_at at time zone 'America/New_York')+make_interval(weeks=>duration-1) end)
$$;
-- Recalculate existing open periods where the ending week's schedule is available.
update public.uhl_ir_requests q set ends_at=public.uhl_ir_end(q.season_id,q.period_kind,q.start_week,q.weeks,q.starts_at)
where q.status in ('pending','approved') and public.uhl_ir_end(q.season_id,q.period_kind,q.start_week,q.weeks,q.starts_at)>q.starts_at;
create or replace function public.uhl_ir_submit(tid bigint,uid uuid,wk int,duration int,replacement uuid,p_reason text,p_evidence text) returns bigint language plpgsql security definer set search_path='' as $$
declare sid text;s public.seasons;c jsonb;start_at timestamptz;end_at timestamptz;prev_game timestamptz;rid bigint;used int;
begin
 if not public.is_team_mgmt(tid) and not public.is_support() then raise exception 'Team management or staff only';end if;
 select season_id into sid from public.teams where id=tid;select * into s from public.seasons where id=sid;
 if not public.uhl_main(sid) or s.phase='complete' then raise exception 'IR unavailable';end if;
 perform public.uhl_lock_season(sid);c:=public.uhl_compliance_config(sid);
 if duration not between 1 and 2 then raise exception 'Choose one or two full weeks';end if;
 if s.phase='playoffs' then
   -- Playoff week number is ISO calendar week of the next scheduled playoff game.
   select min(g.starts_at) into start_at from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' and extract(week from g.starts_at at time zone 'America/New_York')=wk and g.starts_at>now();
   if start_at is null then raise exception 'Choose the upcoming playoff week';end if;
   if exists(select 1 from public.games g where g.season_id=sid and g.kind='playoff' and g.status<>'cancelled' and date_trunc('week',g.starts_at at time zone 'America/New_York')=date_trunc('week',start_at at time zone 'America/New_York') and g.starts_at<=now()) then raise exception 'IR must be approved before the first game of the week';end if;
   end_at:=(date_trunc('week',start_at at time zone 'America/New_York')+make_interval(weeks=>duration)) at time zone 'America/New_York';
 else
   start_at:=public.uhl_week_start(sid,wk);
   end_at:=public.uhl_week_start(sid,wk+duration);
   if start_at is null or wk+duration-1>s.weeks then raise exception 'Choose valid regular season weeks';end if;
   if end_at is null then end_at:=((date_trunc('week',start_at at time zone 'America/New_York')+make_interval(weeks=>duration)) at time zone 'America/New_York');end if;
   select max(g.starts_at) into prev_game from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk-1 and g.status<>'cancelled';
   if prev_game is not null and (now()<prev_game or exists(select 1 from public.games g where g.season_id=sid and g.kind='regular' and g.week=wk-1 and g.status not in ('final','cancelled'))) then raise exception 'Previous league week must finish first';end if;
 end if;
 end_at:=public.uhl_ir_end(sid,case when s.phase='playoffs' then 'playoff' else 'regular' end,wk,duration,start_at);
 if end_at is null then raise exception 'The final week of the requested IR period must have scheduled games';end if;
 if now()>=start_at then raise exception 'IR requests must be approved before the first game';end if;
 if not exists(select 1 from public.roster_spots r where r.team_id=tid and r.user_id=uid and r.status='active') then raise exception 'Player must be active';end if;
 if replacement is not null and not exists(select 1 from public.roster_spots r where r.team_id=tid and r.user_id=replacement and r.status='camp') then raise exception 'Replacement must be in training camp';end if;
 if exists(select 1 from public.uhl_ir_requests q where q.season_id=sid and q.status in ('pending','approved') and (q.user_id in (uid,replacement) or q.replacement_id in (uid,replacement))) then raise exception 'Player already has an IR request or assignment';end if;
 select coalesce(sum(q.weeks),0) into used from public.uhl_ir_requests q where q.season_id=sid and q.user_id=uid and q.status in ('approved','ended');
 if s.phase<>'playoffs' and used+duration>(c->>'ir_weeks')::int then raise exception 'Season IR allowance exceeded';end if;
 insert into public.uhl_ir_requests(season_id,team_id,user_id,replacement_id,start_week,weeks,starts_at,ends_at,reason,evidence,requested_by,period_kind) values(sid,tid,uid,replacement,wk,duration,start_at,end_at,trim(p_reason),trim(p_evidence),auth.uid(),case when s.phase='playoffs' then 'playoff' else 'regular' end) returning id into rid;
 return rid;
end $$;

-- Private worker callable by the scheduler and by the existing staff-only manual fallback.
create function public.uhl_ir_expire_internal(sid text) returns int
language plpgsql security definer set search_path='' as $$
declare q public.uhl_ir_requests;n int:=0;due timestamptz;restored boolean;returned boolean;
begin
 if not public.uhl_main(sid) then return 0;end if;
 perform public.uhl_lock_season(sid);
 for q in select * from public.uhl_ir_requests where season_id=sid and status='approved' order by id for update loop
 begin
 due:=public.uhl_ir_end(q.season_id,q.period_kind,q.start_week,q.weeks,q.starts_at);
 -- If the ending week has no games left on the schedule, retain the last approved cutoff.
 due:=coalesce(due,q.ends_at);
 if due is distinct from q.ends_at and due>q.starts_at then
 update public.uhl_ir_requests set ends_at=due where id=q.id;
 end if;
 if due>now() then continue;end if;
 restored:=false;returned:=false;
 perform set_config('uhl.ir_approved','1',true);
 if q.replacement_id is not null then
 update public.roster_spots set status='camp' where team_id=q.team_id and user_id=q.replacement_id and status='active';
 returned:=found;
 end if;
 update public.roster_spots set status='active' where team_id=q.team_id and user_id=q.user_id and status='ir' and not exists(select 1 from public.bans b where b.user_id=q.user_id);
 restored:=found;
 perform set_config('uhl.ir_approved','',true);
 update public.uhl_ir_requests set status='ended' where id=q.id;
 insert into public.uhl_compliance_audit(season_id,actor,action,reason,detail)
 values(sid,auth.uid(),'IR ended','Approved period expired at noon Eastern',jsonb_build_object('request_id',q.id,'scheduled_expiry',due,'player_restored',restored,'replacement_returned',returned));
 n:=n+1;
 exception when others then
 raise warning 'IR expiry request % failed: %',q.id,sqlerrm;
 end;
 end loop;
 return n;
end $$;
create or replace function public.uhl_ir_expire(sid text) returns int
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_support() then raise exception 'Staff only';end if;
 return public.uhl_ir_expire_internal(sid);
end $$;
create function public.uhl_ir_expire_all() returns void
language plpgsql security definer set search_path='' as $$
declare s record;
begin
 for s in select distinct q.season_id from public.uhl_ir_requests q where q.status='approved' order by q.season_id loop
 begin
 perform public.uhl_ir_expire_internal(s.season_id);
 exception when others then raise warning 'IR expiry season % failed: %',s.season_id,sqlerrm;end;
 end loop;
end $$;
revoke execute on function public.uhl_ir_end(text,text,int,int,timestamptz),public.uhl_ir_expire_internal(text),public.uhl_ir_expire_all() from public,anon,authenticated;
-- Run each minute so local noon is observed regardless of UTC offset.
select cron.schedule('uhl-main-ir-expiration-v1','* * * * *','select public.uhl_ir_expire_all();');

create or replace function public.guard_roster() returns trigger language plpgsql security definer set search_path='' as $$
declare t record;mx smallint;n int;
begin
 select season_id into t from public.teams where id=new.team_id;
 if t.season_id is distinct from new.season_id then raise exception 'That team is not in this season';end if;
 if exists(select 1 from public.bans where user_id=new.user_id) and not (tg_op='UPDATE' and old.status='active' and new.status='camp' and coalesce(current_setting('uhl.ir_approved',true),'')='1') then raise exception 'That player is banned';end if;
 if public.uhl_main(new.season_id) then
 perform public.uhl_lock_season(new.season_id);
 if tg_op='INSERT' or (new.team_id,new.status,new.contract_amount,new.contract_seasons) is distinct from (old.team_id,old.status,old.contract_amount,old.contract_seasons) then
 perform public.uhl_assert_unlocked(new.season_id);
 if coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and (new.status='ir' or (tg_op='UPDATE' and old.status='ir')) then raise exception 'Use the approved IR workflow';end if;
 if tg_op='UPDATE' and old.status='active' and new.status='camp' and coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' then raise exception 'Active players must pass through waivers';end if;
 if tg_op='UPDATE' and coalesce(current_setting('uhl.ir_approved',true),'')<>'1' and coalesce(current_setting('uhl.compliance_override',true),'')<>'1' and exists(select 1 from public.uhl_ir_requests q where q.season_id=new.season_id and q.status='approved' and (q.user_id=new.user_id or q.replacement_id=new.user_id)) then raise exception 'Player is in an approved IR period';end if;
 end if;
 elsif new.status='active' and coalesce(current_setting('uhl.bulk',true),'')<>'1' then
 select roster_max into mx from public.seasons where id=new.season_id;
 select count(*) into n from public.roster_spots where team_id=new.team_id and status='active' and id is distinct from new.id;
 if n>=mx then raise exception 'That team already has % active players (the max)',mx;end if;
 end if;
 return new;
end $$;
