-- Playing a season needs a gamertag. Until someone adds one, the site shows their Discord name instead.

create or replace function public.require_gamertag() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and nullif(trim(gamertag), '') is null) then
    raise exception 'Add your gamertag on My account before you sign up for a season.';
  end if;
  return new;
end $$;
drop trigger if exists signups_require_gamertag on public.signups;
create trigger signups_require_gamertag before insert on public.signups for each row execute function public.require_gamertag();

-- Stats and lineup screens fall back to the Discord name too
create or replace function public.player_stats(sid text, k text default 'regular')
returns table (user_id uuid, gamertag text, avatar_url text, team_id bigint, team_abbr text, pos text, goalie boolean,
               gp int, g int, a int, pts int, pm int, sog int, hits int, pim int, w int, l int, otl int, sa int, ga int, so int)
language sql stable security definer set search_path = ''
as $$
  with rows as (
    select gp.*, gm.home_id, gm.away_id, gm.home_score, gm.away_score, gm.decided, gm.starts_at,
           (gp.team_id = gm.home_id and gm.home_score > gm.away_score) or (gp.team_id = gm.away_id and gm.away_score > gm.home_score) as won
      from public.game_players gp join public.games gm on gm.id = gp.game_id
     where gm.season_id = sid and gm.kind = k and gm.status = 'final' and not gm.forfeit and public.schedule_visible(sid)
  )
  select r.user_id, coalesce(pr.gamertag, pr.discord_name), pr.avatar_url,
         (array_agg(r.team_id order by r.starts_at desc))[1],
         (select abbr from public.teams where id = (array_agg(r.team_id order by r.starts_at desc))[1]),
         mode() within group (order by r.pos), r.pos = 'G',
         count(*)::int, sum(r.g)::int, sum(r.a)::int, sum(r.g + r.a)::int, sum(r.pm)::int, sum(r.sog)::int, sum(r.hits)::int, sum(r.pim)::int,
         count(*) filter (where r.won)::int, count(*) filter (where not r.won and r.decided = 'reg')::int, count(*) filter (where not r.won and r.decided <> 'reg')::int,
         sum(r.sa)::int, sum(r.ga)::int, count(*) filter (where r.pos = 'G' and r.ga = 0 and r.sa > 0)::int
    from rows r join public.profiles pr on pr.id = r.user_id
   group by r.user_id, pr.gamertag, pr.discord_name, pr.avatar_url, r.pos = 'G'
$$;

create or replace function public.team_availability(gid bigint, tid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, primary_pos text, secondary_pos text[], status text, answered boolean, positions text[], suspended text)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, coalesce(p.gamertag, p.discord_name), p.avatar_url, p.primary_pos, p.secondary_pos, r.status, a.user_id is not null, coalesce(a.positions, '{}'), public.suspended_for(r.user_id, gid)
    from public.roster_spots r join public.profiles p on p.id = r.user_id
    left join public.game_availability a on a.game_id = gid and a.user_id = r.user_id
   where r.team_id = tid and r.status in ('active', 'camp') and (public.is_team_mgmt(tid) or public.is_support())
$$;
