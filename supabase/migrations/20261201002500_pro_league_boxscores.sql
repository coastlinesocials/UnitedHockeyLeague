-- Pro League player box scores are separate from NHL box scores.
alter table public.plg_games add column kind text not null default 'regular' check(kind in ('regular','playoff'));
create table public.plg_game_players (
 game_id bigint not null references public.plg_games(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete restrict,
 team_id bigint not null references public.plg_teams(id) on delete restrict,
 pos text not null check(pos in ('C','LW','RW','LD','RD','G')),
 g int not null default 0 check(g between 0 and 99), a int not null default 0 check(a between 0 and 99),
 pm int not null default 0 check(pm between -99 and 99), sog int not null default 0 check(sog between 0 and 999),
 hits int not null default 0 check(hits between 0 and 999), pim int not null default 0 check(pim between 0 and 999),
 sa int not null default 0 check(sa between 0 and 999), ga int not null default 0 check(ga between 0 and sa),
 primary key(game_id,user_id), check(pos='G' or (sa=0 and ga=0))
);
create index plg_game_players_user on public.plg_game_players(user_id);
alter table public.plg_game_players enable row level security;
revoke all on public.plg_game_players from public,anon,authenticated;
create function public.plg_save_boxscore(p_event bigint,p_game bigint,p_rows jsonb) returns void language plpgsql security definer set search_path='' as $$
declare gm public.plg_games; r record;
begin
 if public.plg_staff_access() is null then raise exception 'Pro League staff only';end if;
 perform 1 from public.plg_events where id=p_event and status='published' for update;
 if not found then raise exception 'Event must be published';end if;
 select * into gm from public.plg_games where id=p_game and event_id=p_event and finalized_at is not null for update;
 if gm.id is null then raise exception 'Save final score first';end if;
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>60 then raise exception 'Invalid player box score';end if;
 delete from public.plg_game_players where game_id=p_game;
 for r in select * from jsonb_to_recordset(p_rows) as x(user_id uuid,team_id bigint,pos text,g int,a int,pm int,sog int,hits int,pim int,sa int,ga int) loop
 if r.team_id is null or r.team_id not in (gm.home_id,gm.away_id) or not exists(select 1 from public.plg_rosters ro where ro.event_id=p_event and ro.team_id=r.team_id and ro.user_id=r.user_id) then raise exception 'Player must be rostered on a participating team';end if;
 insert into public.plg_game_players(game_id,user_id,team_id,pos,g,a,pm,sog,hits,pim,sa,ga)
 values(p_game,r.user_id,r.team_id,r.pos,coalesce(r.g,0),coalesce(r.a,0),coalesce(r.pm,0),coalesce(r.sog,0),coalesce(r.hits,0),coalesce(r.pim,0),coalesce(r.sa,0),coalesce(r.ga,0));
 end loop;
end $$;
create function public.plg_boxscore(p_event bigint,p_game bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.plg_staff_access() is null then raise exception 'Pro League staff only';end if;
 return coalesce((select jsonb_agg(to_jsonb(p)) from public.plg_game_players p join public.plg_games g on g.id=p.game_id where g.id=p_game and g.event_id=p_event),'[]');
end $$;
create function public.plg_player_career(p_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with career_rows as (
   select g.starts_at as played_at,
     to_jsonb(p) || jsonb_build_object(
       'games', jsonb_build_object(
         'season_id', e.id::text, 'kind', g.kind,
         'starts_at', g.starts_at, 'home_id', g.home_id::text,
         'away_id', g.away_id::text, 'home_score', g.home_score,
         'away_score', g.away_score,
         'decided', case when g.overtime then 'ot' else 'reg' end,
         'status', 'final'
       ),
       'team_id', p.team_id::text,
       'season_name', e.name, 'season_created_at', e.created_at,
       'team_name', t.name, 'team_abbr', t.abbr,
       'opponent_name', o.name, 'opponent_abbr', o.abbr
     ) as payload
   from public.plg_game_players p
   join public.plg_games g on g.id = p.game_id
   join public.plg_events e on e.id = g.event_id
   join public.plg_teams t on t.id = p.team_id
   join public.plg_teams o on o.id = case
     when p.team_id = g.home_id then g.away_id else g.home_id end
   where p.user_id = p_user and g.finalized_at is not null
     and e.status in ('published','complete')
 ), career_history as (
   select e.created_at as season_created_at,
     jsonb_build_object(
       'season', e.name, 'status', e.status, 'position', en.primary_pos,
       'team', t.name, 'role', r.role, 'joined_at', en.joined_at
     ) as payload
   from public.plg_entries en
   join public.plg_events e on e.id = en.event_id
   left join public.plg_rosters r on r.event_id = en.event_id and r.user_id = en.user_id
   left join public.plg_teams t on t.id = r.team_id
   where en.user_id = p_user and e.status <> 'draft'
 )
 select jsonb_build_object(
   'rows', coalesce((select jsonb_agg(c.payload order by c.played_at desc) from career_rows c), '[]'::jsonb),
   'history', coalesce((select jsonb_agg(h.payload order by h.season_created_at desc) from career_history h), '[]'::jsonb)
 );
$$;
revoke execute on function public.plg_save_boxscore(bigint,bigint,jsonb),public.plg_boxscore(bigint,bigint),public.plg_player_career(uuid) from public,anon,authenticated;
grant execute on function public.plg_save_boxscore(bigint,bigint,jsonb),public.plg_boxscore(bigint,bigint) to authenticated;
grant execute on function public.plg_player_career(uuid) to anon,authenticated;
