-- Structured optional ticket references. Existing tickets and automatic game disputes remain valid.
alter table public.tickets add column referenced_players uuid[] not null default '{}',
 add column referenced_games bigint[] not null default '{}';
alter table public.tickets add constraint ticket_reference_limits check (
 cardinality(referenced_players)<=20 and cardinality(referenced_games)<=20
 and array_position(referenced_players,null) is null and array_position(referenced_games,null) is null
);
create function public.ticket_reference_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.referenced_players is not distinct from old.referenced_players and new.referenced_games is not distinct from old.referenced_games then return new; end if;
   raise exception 'Ticket references cannot be changed after submission';
 end if;
 if exists(select 1 from unnest(new.referenced_players) x where not exists(select 1 from public.profiles p where p.id=x)) then raise exception 'Referenced player unavailable'; end if;
 if exists(select 1 from unnest(new.referenced_games) x where not exists(select 1 from public.games g where g.id=x and public.schedule_visible(g.season_id))) then raise exception 'Referenced game unavailable'; end if;
 new.referenced_players := array(select distinct x from unnest(new.referenced_players) x order by x);
 new.referenced_games := array(select distinct x from unnest(new.referenced_games) x order by x);
 return new;
end $$;
create trigger tickets_reference_guard before insert or update of referenced_players,referenced_games on public.tickets for each row execute function public.ticket_reference_guard();
-- Use invoker rights for searches, honoring existing visibility policies.
create function public.ticket_search_players(p_query text) returns table(id uuid,label text)
language sql stable security invoker set search_path='' as $$
 select p.id,coalesce(nullif(btrim(p.gamertag),''),nullif(btrim(p.discord_name),''),'Account '||left(p.id::text,8))
 from public.profiles p where auth.uid() is not null and length(btrim(p_query)) between 2 and 80
 and (strpos(lower(coalesce(p.gamertag,'')),lower(btrim(p_query)))>0 or strpos(lower(coalesce(p.discord_name,'')),lower(btrim(p_query)))>0)
 order by 2,p.id limit 20
$$;
create function public.ticket_search_games(p_query text,p_season text default null) returns table(id bigint,label text)
language sql stable security invoker set search_path='' as $$
 select g.id, a.name||' at '||h.name||' · '||to_char(g.starts_at at time zone 'America/New_York','Mon DD, YYYY HH12:MI AM')||' ET · '||s.name||' (#'||g.id||')'
 from public.games g join public.teams a on a.id=g.away_id join public.teams h on h.id=g.home_id join public.seasons s on s.id=g.season_id
 where auth.uid() is not null and (p_season is null or g.season_id=p_season)
 and (coalesce(btrim(p_query),'')='' or strpos(lower(a.name||' '||a.abbr||' '||h.name||' '||h.abbr||' '||s.name||' '||to_char(g.starts_at at time zone 'America/New_York','YYYY-MM-DD Mon DD')||' #'||g.id),lower(btrim(p_query)))>0 or g.id::text=btrim(p_query))
 order by abs(extract(epoch from (g.starts_at-now()))),g.id limit 30
$$;
create function public.ticket_reference_details(p_ticket bigint) returns table(kind text,ref_id text,label text)
language sql stable security invoker set search_path='' as $$
 select 'player',x::text,coalesce(nullif(btrim(p.gamertag),''),nullif(btrim(p.discord_name),''),'Account '||left(x::text,8))
 from public.tickets t cross join lateral unnest(t.referenced_players) x left join public.profiles p on p.id=x where t.id=p_ticket
 union all
 select 'game',x::text,coalesce(a.name||' at '||h.name||' · '||to_char(g.starts_at at time zone 'America/New_York','Mon DD, YYYY HH12:MI AM')||' ET','Game #'||x)
 from public.tickets t cross join lateral (select unnest(t.referenced_games) as x union select id from public.games where dispute_ticket=t.id) refs
 left join public.games g on g.id=x left join public.teams a on a.id=g.away_id left join public.teams h on h.id=g.home_id where t.id=p_ticket
$$;
-- Single transaction prevents empty tickets if the message insert fails.
create function public.submit_referenced_ticket(p_category text,p_subject text,p_body text,p_players uuid[],p_games bigint[]) returns bigint
language plpgsql security invoker set search_path='' as $$
declare tid bigint;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 insert into public.tickets(user_id,category,subject,referenced_players,referenced_games)
 values(auth.uid(),p_category,btrim(p_subject),coalesce(p_players,'{}'),coalesce(p_games,'{}')) returning id into tid;
 insert into public.ticket_messages(ticket_id,author,body) values(tid,auth.uid(),btrim(p_body));
 return tid;
end $$;
revoke execute on function public.ticket_search_players(text),public.ticket_search_games(text,text),public.ticket_reference_details(bigint),public.submit_referenced_ticket(text,text,text,uuid[],bigint[]) from public,anon;
grant execute on function public.ticket_search_players(text),public.ticket_search_games(text,text),public.ticket_reference_details(bigint),public.submit_referenced_ticket(text,text,text,uuid[],bigint[]) to authenticated;
