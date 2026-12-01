-- Pro League operational pages; all data stays event scoped.
alter table public.plg_games add column home_score smallint check(home_score between 0 and 99),
 add column away_score smallint check(away_score between 0 and 99),
 add column overtime boolean not null default false,
 add column finalized_at timestamptz,
 add constraint plg_result_consistent check ((home_score is null and away_score is null and finalized_at is null) or (home_score is not null and away_score is not null and home_score<>away_score and finalized_at is not null));
create table public.plg_content (
 id bigint generated always as identity primary key,
 kind text not null check(kind in ('news','media','rules')),
 title text not null check(length(trim(title)) between 1 and 150),
 body text not null check(length(trim(body)) between 1 and 20000),
 published boolean not null default false,
 author uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.plg_content enable row level security;
revoke all on public.plg_content from public,anon,authenticated;
create function public.plg_content_list() returns table(id bigint,kind text,title text,body text,published boolean,updated_at timestamptz) language sql stable security definer set search_path='' as $$
 select c.id,c.kind,c.title,c.body,c.published,c.updated_at from public.plg_content c where c.published or public.plg_staff_access() is not null order by c.updated_at desc
$$;
create function public.plg_content_save(p_id bigint,p_kind text,p_title text,p_body text,p_published boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 if p_id is null then insert into public.plg_content(kind,title,body,published,author) values(p_kind,trim(p_title),trim(p_body),p_published,auth.uid());
 else update public.plg_content set title=trim(p_title),body=trim(p_body),published=p_published,updated_at=now() where id=p_id and kind=p_kind;
 if not found then raise exception 'Content not found';end if;end if;
end $$;
create function public.plg_record_result(p_event bigint,p_game bigint,p_home int,p_away int,p_ot boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.plg_staff_access() is null then raise exception 'Pro League staff only';end if;
 perform 1 from public.plg_events where id=p_event and status='published' for update;
 if not found then raise exception 'Publish the schedule before recording results';end if;
 if p_home is null or p_away is null or p_home=p_away or p_ot is null then raise exception 'Enter a decisive final score';end if;
 update public.plg_games set home_score=p_home,away_score=p_away,overtime=p_ot,finalized_at=now() where id=p_game and event_id=p_event;
 if not found then raise exception 'Game not found in this event';end if;
end $$;
create function public.plg_operations(p_event bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.plg_events; staff boolean:=public.plg_staff_access() is not null;
begin
 select * into e from public.plg_events where id=p_event and (status<>'draft' or staff);
 if e.id is null then raise exception 'Event unavailable';end if;
 return jsonb_build_object(
 'players',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',public.player_name(p.id),'pos',en.primary_pos,'team_id',r.team_id,'role',r.role) order by public.player_name(p.id)) from public.plg_entries en join public.profiles p on p.id=en.user_id left join public.plg_rosters r on r.event_id=en.event_id and r.user_id=en.user_id where en.event_id=e.id and (staff or not exists(select 1 from public.bans b where b.user_id=en.user_id))),'[]'),
 'transactions',coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (
 select r.released_at as at,'Release'::text as kind,public.player_name(r.user_id) as player,t.name as team from public.plg_releases r join public.plg_teams t on t.id=r.team_id where r.event_id=e.id and t.name is not null
 union all select o.created_at,'Accepted '||o.role,public.player_name(o.user_id),t.name from public.plg_offers o join public.plg_teams t on t.id=o.team_id where o.event_id=e.id and o.status='accepted' and t.name is not null
 ) x),'[]'));
end $$;
create function public.plg_update_draft(p_event bigint,p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_time time,p_timezone text,p_management boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 if p_deadline<=now() or ((p_start+p_time) at time zone p_timezone)<=p_deadline then raise exception 'Choose a future deadline and a later first game date';end if;
 update public.plg_events set name=trim(p_name),registration_deadline=p_deadline,first_game_date=p_start,roster_min=p_min,roster_max=p_max,team_limit=p_limit,release_rule=p_release,game_days=p_days,game_time=p_time,timezone=p_timezone,allow_management=p_management where id=p_event and status='draft';
 if not found then raise exception 'Only a draft can be edited';end if;
end $$;
create function public.plg_complete(p_event bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 perform 1 from public.plg_events where id=p_event and status='published' for update;
 if not found then raise exception 'Event is not published';end if;
 if exists(select 1 from public.plg_games where event_id=p_event and finalized_at is null) then raise exception 'All scheduled games must have final scores';end if;
 update public.plg_events set status='complete' where id=p_event;
end $$;
revoke execute on function public.plg_content_list(),public.plg_content_save(bigint,text,text,text,boolean),public.plg_record_result(bigint,bigint,int,int,boolean),public.plg_operations(bigint),public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time,text,boolean),public.plg_complete(bigint) from public,anon,authenticated;
grant execute on function public.plg_content_list(),public.plg_operations(bigint) to anon,authenticated;
grant execute on function public.plg_content_save(bigint,text,text,text,boolean),public.plg_record_result(bigint,bigint,int,int,boolean),public.plg_update_draft(bigint,text,timestamptz,date,int,int,int,text,smallint[],time,text,boolean),public.plg_complete(bigint) to authenticated;
