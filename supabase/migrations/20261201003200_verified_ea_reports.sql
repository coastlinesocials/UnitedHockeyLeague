-- Authoritative EA reports: only trusted Worker may submit imported player stats.
-- Keep legacy score-writing functions private and retain staff-only override.
alter function public.report_game(bigint,bigint,int,int,text,jsonb,boolean) rename to uhl_report_game_internal;
alter function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb) rename to uhl_submit_report_internal;
revoke execute on function public.uhl_report_game_internal(bigint,bigint,int,int,text,jsonb,boolean), public.uhl_submit_report_internal(bigint,bigint,int,int,text,jsonb,text,jsonb) from public,anon,authenticated;
create or replace function public.uhl_submit_report_internal(gid bigint,tid bigint,hs int,aws int,how text,players jsonb,method text,segments jsonb default '[]') returns text
language plpgsql security definer set search_path='' as $$
declare g public.games;seg jsonb;mid text;plat text;linked bigint;result text;coverage text[];period text;
begin
 select * into g from public.games where id=gid for update;
 if g.id is null or tid is null or tid not in(g.home_id,g.away_id) then raise exception 'Invalid game or team';end if;
 if not public.is_support() and not public.is_team_mgmt(tid) then raise exception 'Only team management or staff may report';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting is unavailable';end if;
 if method not in ('ea','manual','screenshot') or method is null then raise exception 'Invalid source';end if;
 if jsonb_typeof(players) is distinct from 'array' or jsonb_array_length(players)=0 then raise exception 'Select the players who appeared';end if;
 if method='ea' then
 if jsonb_typeof(segments) is distinct from 'array' or jsonb_array_length(segments) not between 1 and 10 then raise exception 'Select one or more EA matches';end if;
 coverage:=array[]::text[];
 for seg in select value from jsonb_array_elements(segments) loop
 mid:=seg->>'match_id';plat:=seg->>'platform';
 if mid is null or mid !~ '^[A-Za-z0-9_-]{1,120}$' or plat is distinct from 'common-gen5' or jsonb_typeof(seg->'periods') is distinct from 'array' or jsonb_array_length(seg->'periods')=0 then raise exception 'Invalid EA match or period selection';end if;
 for period in select value from jsonb_array_elements_text(seg->'periods') loop
 if period not in ('P1','P2','P3','OT1','OT2','OT3','OT4') then raise exception 'Invalid period';end if;
 coverage:=array_append(coverage,period);
 end loop;
 insert into public.uhl_ea_match_links(platform,match_id,game_id) values(plat,mid,gid) on conflict do nothing;
 select l.game_id into linked from public.uhl_ea_match_links l where l.platform=plat and l.match_id=mid;
 if linked is distinct from gid then raise exception 'EA match % already belongs to another official game',mid;end if;
 end loop;
 if not coverage @> array['P1','P2','P3'] then raise exception 'Select all three regulation periods';end if;
 if (select count(distinct x->>'match_id') from jsonb_array_elements(segments)x)<>jsonb_array_length(segments) then raise exception 'Duplicate EA records';end if;
 else segments:='[]'::jsonb;end if;
 result:=public.uhl_report_game_internal(gid,tid,hs,aws,how,players,false);
 insert into public.uhl_game_report_sources(game_id,team_id,method,segments,submitted_by) values(gid,tid,method,segments,auth.uid())
 on conflict(game_id,team_id) do update set method=excluded.method,segments=excluded.segments,submitted_by=excluded.submitted_by,submitted_at=now();
 return result;
end $$;

alter table public.game_players add column ea_stats jsonb;
-- Managers can propose club details; a lead must independently verify the club ID.
alter table public.teams add column ea_verified_club_id text;
create unique index uhl_one_verified_club_per_season on public.teams(season_id,ea_verified_club_id) where ea_verified_club_id is not null;
create or replace function public.set_team_ea(tid bigint,cname text,cid text) returns void language plpgsql security definer set search_path='' as $
begin
 if not (public.is_lead() or exists(select 1 from public.team_staff where team_id=tid and user_id=auth.uid() and role in ('owner','gm'))) then raise exception 'Only the owner or GM can change this';end if;
 cid:=nullif(trim(cid),'');
 if cid is not null and cid !~ '^[0-9]{1,30}
alter table public.uhl_game_report_sources add column period_scores jsonb, add column verified_at timestamptz;
create table public.uhl_ea_report_audit(
 id bigint generated always as identity primary key,
 game_id bigint not null references public.games(id) on delete cascade,
 team_id bigint not null references public.teams(id),
 submitted_by uuid not null, fetched_at timestamptz not null default now(),
 segments jsonb not null, raw_records jsonb not null, period_scores jsonb not null
);
create table public.uhl_report_review(
 id bigint generated always as identity primary key,
 game_id bigint not null references public.games(id) on delete cascade,
 team_id bigint not null references public.teams(id),
 submitted_by uuid not null, submitted_at timestamptz not null default now(),
 method text not null check(method in ('manual','screenshot')),
 hs int not null, aws int not null, how text not null, players jsonb not null,
 evidence text not null check(char_length(trim(evidence)) between 5 and 2000),
 status text not null default 'pending' check(status in ('pending','approved','rejected','superseded')),
 reviewed_by uuid, reviewed_at timestamptz
);
alter table public.uhl_ea_report_audit enable row level security;
alter table public.uhl_report_review enable row level security;
revoke all on public.uhl_ea_report_audit,public.uhl_report_review from public,anon,authenticated;
grant select on public.uhl_report_review to authenticated;
create policy "Staff and own management can view report review" on public.uhl_report_review for select to authenticated using(public.is_support() or public.is_team_mgmt(team_id));
-- Set caller identity only from a verified Worker service-role call, never browser input.
create function public.uhl_ea_report_context(gid bigint,tid bigint,actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g public.games; out jsonb;
begin
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 select * into g from public.games where id=gid;
 if actor is null or g.id is null or tid is null or tid not in(g.home_id,g.away_id) or not (public.is_support() or public.is_team_mgmt(tid)) then raise exception 'Not authorized';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting unavailable';end if;
 select jsonb_build_object('game',to_jsonb(g),'home_club',case when h.ea_verified_club_id=h.ea_club_id then h.ea_verified_club_id end,'away_club',case when a.ea_verified_club_id=a.ea_club_id then a.ea_verified_club_id end,'roster',coalesce((select jsonb_agg(jsonb_build_object('user_id',p.id,'gamertag',p.gamertag,'ea_id',p.ea_id,'xbox_gt',p.xbox_gt,'psn_id',p.psn_id)) from public.roster_spots s join public.profiles p on p.id=s.user_id where s.team_id=tid and s.status in ('active','camp')),'[]'::jsonb)) into out from public.teams h,public.teams a where h.id=g.home_id and a.id=g.away_id;
 return out;
end $$;
create function public.uhl_commit_verified_ea(gid bigint,tid bigint,actor uuid,hs int,aws int,how text,players jsonb,segments jsonb,period_scores jsonb,raw_records jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare result text;p jsonb;ctx jsonb;g public.games;other_report public.uhl_game_report_sources;
begin
 ctx:=public.uhl_ea_report_context(gid,tid,actor);
 select * into g from public.games where id=gid for update;
 if ctx->>'home_club' is null or ctx->>'away_club' is null then raise exception 'Staff must verify both EA club IDs';end if;
 if exists(select 1 from jsonb_array_elements(raw_records) x where not (x->'clubs' ? (ctx->>'home_club')) or not (x->'clubs' ? (ctx->>'away_club'))) then raise exception 'EA club verification changed; reload records';end if;
 select * into other_report from public.uhl_game_report_sources where game_id=gid and team_id<>tid and verified_at is not null;
 if other_report.game_id is not null and (other_report.period_scores is distinct from uhl_commit_verified_ea.period_scores or (select array_agg(x->>'match_id' order by x->>'match_id') from jsonb_array_elements(other_report.segments)x) is distinct from (select array_agg(x->>'match_id' order by x->>'match_id') from jsonb_array_elements(segments)x)) then raise exception 'Other team submitted different EA records or period scores. Open a dispute ticket for staff review.';end if;
 -- Re-establish identity within this transaction for the existing game writer.
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 if jsonb_typeof(raw_records) is distinct from 'array' or jsonb_array_length(raw_records)<>jsonb_array_length(segments) or octet_length(raw_records::text)>2000000 then raise exception 'Invalid source records';end if;
 result:=public.uhl_submit_report_internal(gid,tid,hs,aws,how,players,'ea',segments);
 for p in select value from jsonb_array_elements(players) loop
 update public.game_players set ea_stats=p->'ea_stats' where game_id=gid and team_id=tid and user_id=(p->>'user_id')::uuid;
 end loop;
 update public.uhl_game_report_sources set verified_at=now(),period_scores=uhl_commit_verified_ea.period_scores where game_id=gid and team_id=tid;
 insert into public.uhl_ea_report_audit(game_id,team_id,submitted_by,segments,raw_records,period_scores) values(gid,tid,actor,segments,raw_records,period_scores);
 update public.uhl_report_review set status='superseded',reviewed_at=now() where game_id=gid and team_id=tid and status='pending';
 return result;
end $$;
revoke execute on function public.uhl_ea_report_context(bigint,bigint,uuid),public.uhl_commit_verified_ea(bigint,bigint,uuid,int,int,text,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.uhl_ea_report_context(bigint,bigint,uuid),public.uhl_commit_verified_ea(bigint,bigint,uuid,int,int,text,jsonb,jsonb,jsonb,jsonb) to service_role;
-- Existing staff score entry remains available. Direct manager bypass is denied.
create function public.report_game(gid bigint,tid bigint,hs int,aws int,how text,players jsonb default null,finalize boolean default false) returns text
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_support() then raise exception 'Use verified EA reporting or submit a fallback for staff review';end if;
 return public.uhl_report_game_internal(gid,tid,hs,aws,how,players,finalize);
end $$;
revoke execute on function public.report_game(bigint,bigint,int,int,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.report_game(bigint,bigint,int,int,text,jsonb,boolean) to authenticated;
-- Browser may only queue manual/OCR fallback. Nothing enters official statistics until reviewed.
create function public.uhl_submit_game_report(gid bigint,tid bigint,hs int,aws int,how text,players jsonb,method text,segments jsonb default '[]',evidence text default null) returns text
language plpgsql security definer set search_path='' as $$
declare g public.games;
begin
 if method is null or method not in ('manual','screenshot') then raise exception 'EA reports must be verified by the server';end if;
 select * into g from public.games where id=gid for update;
 if g.id is null or tid is null or tid not in(g.home_id,g.away_id) or not (public.is_support() or public.is_team_mgmt(tid)) then raise exception 'Not authorized';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting unavailable';end if;
 if hs is null or aws is null or hs not between 0 and 99 or aws not between 0 and 99 or hs=aws or how is null or how not in ('reg','ot','so') or (how<>'reg' and abs(hs-aws)<>1) then raise exception 'Invalid score';end if;
 if jsonb_typeof(players) is distinct from 'array' or jsonb_array_length(players) not between 1 and 30 or octet_length(players::text)>30000 then raise exception 'Invalid player rows';end if;
 if evidence is null or char_length(trim(evidence)) not between 5 and 2000 then raise exception 'Provide a screenshot, clip or ticket reference for staff review';end if;
 if (select count(distinct x->>'user_id') from jsonb_array_elements(players)x)<>jsonb_array_length(players) then raise exception 'Duplicate or missing player';end if;
 if exists(select 1 from jsonb_array_elements(players)x where coalesce(x->>'pos','') not in ('C','LW','RW','LD','RD','G') or not exists(select 1 from public.roster_spots rs where rs.team_id=tid and rs.user_id=(x->>'user_id')::uuid and rs.status in ('active','camp'))) then raise exception 'Select eligible roster players and positions';end if;
 if exists(select 1 from jsonb_array_elements(players)x cross join unnest(array['g','a','pm','sog','hits','pim','sa','ga']) k where (x->>k) is null or (x->>k)::int < case when k='pm' then -30 else 0 end or (x->>k)::int > case when k in ('g','a','pm') then 30 else 99 end) then raise exception 'Invalid player statistic';end if;
 if (select coalesce(sum((x->>'g')::int),0) from jsonb_array_elements(players)x)<>(case when tid=g.home_id then hs else aws end)-(case when how='so' and ((tid=g.home_id and hs>aws) or (tid=g.away_id and aws>hs)) then 1 else 0 end) then raise exception 'Player goals must equal the team score';end if;
 if exists(select 1 from public.uhl_game_report_sources s where s.game_id=gid and s.team_id=tid and s.verified_at is not null) then raise exception 'Verified EA statistics cannot be replaced by fallback. Open a dispute ticket.';end if;
 update public.uhl_report_review set status='superseded',reviewed_at=now() where game_id=gid and team_id=tid and status='pending';
 insert into public.uhl_report_review(game_id,team_id,submitted_by,method,hs,aws,how,players,evidence) values(gid,tid,auth.uid(),method,hs,aws,how,players,trim(evidence));
 return 'pending_review';
end $$;
revoke execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb,text) to authenticated;
create function public.uhl_review_fallback_report(rid bigint,approve boolean) returns text
language plpgsql security definer set search_path='' as $$
declare r public.uhl_report_review;g public.games;result text;
begin
 if not public.is_support() then raise exception 'Only staff may review';end if;
 select * into r from public.uhl_report_review where id=rid;
 if r.id is null then raise exception 'Report not found';end if;
 select * into g from public.games where id=r.game_id for update;
 select * into r from public.uhl_report_review where id=rid for update;
 if r.status<>'pending' then raise exception 'Report already reviewed';end if;
 if approve is null then raise exception 'Choose approval or rejection';end if;
 if approve then
 if g.forfeit or g.status in ('cancelled','postponed') or g.locked then raise exception 'Game is locked or unavailable; staff must resolve it first';end if;
 if exists(select 1 from public.uhl_game_report_sources s where s.game_id=r.game_id and s.team_id=r.team_id and s.verified_at is not null) then raise exception 'Verified EA statistics cannot be replaced';end if;
 result:=public.uhl_report_game_internal(r.game_id,r.team_id,r.hs,r.aws,r.how,r.players,false);
 insert into public.uhl_game_report_sources(game_id,team_id,method,segments,submitted_by) values(r.game_id,r.team_id,r.method,'[]'::jsonb,r.submitted_by) on conflict(game_id,team_id) do update set method=excluded.method,segments=excluded.segments,submitted_by=excluded.submitted_by,submitted_at=now(),verified_at=null,period_scores=null;
 end if;
 update public.uhl_report_review set status=case when approve then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=rid;
 return case when approve then result else 'rejected' end;
end $$;
revoke execute on function public.uhl_review_fallback_report(bigint,boolean) from public,anon,authenticated;
grant execute on function public.uhl_review_fallback_report(bigint,boolean) to authenticated;
 then raise exception 'Enter a numeric EA club ID';end if;
 if public.is_lead() then
 update public.teams set ea_club_name=nullif(trim(cname),''),ea_club_id=cid,ea_verified_club_id=cid where id=tid;
 else
 update public.teams set ea_club_name=nullif(trim(cname),''),ea_club_id=cid where id=tid;
 end if;
end $;
alter table public.uhl_game_report_sources add column period_scores jsonb, add column verified_at timestamptz;
create table public.uhl_ea_report_audit(
 id bigint generated always as identity primary key,
 game_id bigint not null references public.games(id) on delete cascade,
 team_id bigint not null references public.teams(id),
 submitted_by uuid not null, fetched_at timestamptz not null default now(),
 segments jsonb not null, raw_records jsonb not null, period_scores jsonb not null
);
create table public.uhl_report_review(
 id bigint generated always as identity primary key,
 game_id bigint not null references public.games(id) on delete cascade,
 team_id bigint not null references public.teams(id),
 submitted_by uuid not null, submitted_at timestamptz not null default now(),
 method text not null check(method in ('manual','screenshot')),
 hs int not null, aws int not null, how text not null, players jsonb not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','superseded')),
 reviewed_by uuid, reviewed_at timestamptz
);
alter table public.uhl_ea_report_audit enable row level security;
alter table public.uhl_report_review enable row level security;
revoke all on public.uhl_ea_report_audit,public.uhl_report_review from public,anon,authenticated;
grant select on public.uhl_report_review to authenticated;
create policy "Staff and own management can view report review" on public.uhl_report_review for select to authenticated using(public.is_support() or public.is_team_mgmt(team_id));
-- Set caller identity only from a verified Worker service-role call, never browser input.
create function public.uhl_ea_report_context(gid bigint,tid bigint,actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g public.games; out jsonb;
begin
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 select * into g from public.games where id=gid;
 if actor is null or g.id is null or tid is null or tid not in(g.home_id,g.away_id) or not (public.is_support() or public.is_team_mgmt(tid)) then raise exception 'Not authorized';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting unavailable';end if;
 select jsonb_build_object('game',to_jsonb(g),'home_club',h.ea_club_id,'away_club',a.ea_club_id,'roster',coalesce((select jsonb_agg(jsonb_build_object('user_id',p.id,'gamertag',p.gamertag,'ea_id',p.ea_id,'xbox_gt',p.xbox_gt,'psn_id',p.psn_id)) from public.roster_spots s join public.profiles p on p.id=s.user_id where s.team_id=tid and s.status in ('active','camp')),'[]'::jsonb)) into out from public.teams h,public.teams a where h.id=g.home_id and a.id=g.away_id;
 return out;
end $$;
create function public.uhl_commit_verified_ea(gid bigint,tid bigint,actor uuid,hs int,aws int,how text,players jsonb,segments jsonb,period_scores jsonb,raw_records jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare result text;p jsonb;
begin
 perform public.uhl_ea_report_context(gid,tid,actor);
 -- Re-establish identity within this transaction for the existing game writer.
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 if jsonb_typeof(raw_records) is distinct from 'array' or jsonb_array_length(raw_records)<>jsonb_array_length(segments) or octet_length(raw_records::text)>2000000 then raise exception 'Invalid source records';end if;
 result:=public.uhl_submit_report_internal(gid,tid,hs,aws,how,players,'ea',segments);
 for p in select value from jsonb_array_elements(players) loop
 update public.game_players set ea_stats=p->'ea_stats' where game_id=gid and team_id=tid and user_id=(p->>'user_id')::uuid;
 end loop;
 update public.uhl_game_report_sources set verified_at=now(),period_scores=uhl_commit_verified_ea.period_scores where game_id=gid and team_id=tid;
 insert into public.uhl_ea_report_audit(game_id,team_id,submitted_by,segments,raw_records,period_scores) values(gid,tid,actor,segments,raw_records,period_scores);
 update public.uhl_report_review set status='superseded',reviewed_at=now() where game_id=gid and team_id=tid and status='pending';
 return result;
end $$;
revoke execute on function public.uhl_ea_report_context(bigint,bigint,uuid),public.uhl_commit_verified_ea(bigint,bigint,uuid,int,int,text,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.uhl_ea_report_context(bigint,bigint,uuid),public.uhl_commit_verified_ea(bigint,bigint,uuid,int,int,text,jsonb,jsonb,jsonb,jsonb) to service_role;
-- Existing staff score entry remains available. Direct manager bypass is denied.
create function public.report_game(gid bigint,tid bigint,hs int,aws int,how text,players jsonb default null,finalize boolean default false) returns text
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_support() then raise exception 'Use verified EA reporting or submit a fallback for staff review';end if;
 return public.uhl_report_game_internal(gid,tid,hs,aws,how,players,finalize);
end $$;
revoke execute on function public.report_game(bigint,bigint,int,int,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.report_game(bigint,bigint,int,int,text,jsonb,boolean) to authenticated;
-- Browser may only queue manual/OCR fallback. Nothing enters official statistics until reviewed.
create function public.uhl_submit_game_report(gid bigint,tid bigint,hs int,aws int,how text,players jsonb,method text,segments jsonb default '[]') returns text
language plpgsql security definer set search_path='' as $$
declare g public.games;
begin
 if method is null or method not in ('manual','screenshot') then raise exception 'EA reports must be verified by the server';end if;
 select * into g from public.games where id=gid for update;
 if g.id is null or tid is null or tid not in(g.home_id,g.away_id) or not (public.is_support() or public.is_team_mgmt(tid)) then raise exception 'Not authorized';end if;
 if g.forfeit or g.status in ('cancelled','postponed') or now()<g.starts_at-interval '10 minutes' or not public.game_window_open(g) then raise exception 'Game reporting unavailable';end if;
 if hs is null or aws is null or hs not between 0 and 99 or aws not between 0 and 99 or hs=aws or how is null or how not in ('reg','ot','so') or (how<>'reg' and abs(hs-aws)<>1) then raise exception 'Invalid score';end if;
 if jsonb_typeof(players) is distinct from 'array' or jsonb_array_length(players) not between 1 and 30 or octet_length(players::text)>30000 then raise exception 'Invalid player rows';end if;
 if exists(select 1 from public.uhl_game_report_sources s where s.game_id=gid and s.team_id=tid and s.verified_at is not null) then raise exception 'Verified EA statistics cannot be replaced by fallback. Open a dispute ticket.';end if;
 update public.uhl_report_review set status='superseded',reviewed_at=now() where game_id=gid and team_id=tid and status='pending';
 insert into public.uhl_report_review(game_id,team_id,submitted_by,method,hs,aws,how,players) values(gid,tid,auth.uid(),method,hs,aws,how,players);
 return 'pending_review';
end $$;
revoke execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.uhl_submit_game_report(bigint,bigint,int,int,text,jsonb,text,jsonb,text) to authenticated;
create function public.uhl_review_fallback_report(rid bigint,approve boolean) returns text
language plpgsql security definer set search_path='' as $$
declare r public.uhl_report_review;g public.games;result text;
begin
 if not public.is_support() then raise exception 'Only staff may review';end if;
 select * into r from public.uhl_report_review where id=rid;
 if r.id is null then raise exception 'Report not found';end if;
 select * into g from public.games where id=r.game_id for update;
 select * into r from public.uhl_report_review where id=rid for update;
 if r.status<>'pending' then raise exception 'Report already reviewed';end if;
 if approve is null then raise exception 'Choose approval or rejection';end if;
 if approve then
 if g.forfeit or g.status in ('cancelled','postponed') or g.locked then raise exception 'Game is locked or unavailable; staff must resolve it first';end if;
 if exists(select 1 from public.uhl_game_report_sources s where s.game_id=r.game_id and s.team_id=r.team_id and s.verified_at is not null) then raise exception 'Verified EA statistics cannot be replaced';end if;
 result:=public.uhl_report_game_internal(r.game_id,r.team_id,r.hs,r.aws,r.how,r.players,false);
 insert into public.uhl_game_report_sources(game_id,team_id,method,segments,submitted_by) values(r.game_id,r.team_id,r.method,'[]'::jsonb,r.submitted_by) on conflict(game_id,team_id) do update set method=excluded.method,segments=excluded.segments,submitted_by=excluded.submitted_by,submitted_at=now(),verified_at=null,period_scores=null;
 end if;
 update public.uhl_report_review set status=case when approve then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=rid;
 return case when approve then result else 'rejected' end;
end $$;
revoke execute on function public.uhl_review_fallback_report(bigint,boolean) from public,anon,authenticated;
grant execute on function public.uhl_review_fallback_report(bigint,boolean) to authenticated;

-- Public results expose only derived period scores and source, not raw EA records or submitter IDs.
create function public.uhl_public_report_summary(gid bigint) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('team_id',r.team_id,'method',r.method,'verified',r.verified_at is not null,'period_scores',r.period_scores)),'[]'::jsonb)
 from public.uhl_game_report_sources r join public.games g on g.id=r.game_id
 where r.game_id=gid and public.schedule_visible(g.season_id)
$$;
revoke execute on function public.uhl_public_report_summary(bigint) from public,anon,authenticated;
grant execute on function public.uhl_public_report_summary(bigint) to anon,authenticated;
