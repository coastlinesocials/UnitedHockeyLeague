-- Canonical display labels. Never use the Discord snowflake as a public display name.
create or replace function public.player_name(uid uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((select coalesce(nullif(btrim(p.gamertag),''),nullif(btrim(p.discord_name),''),'Account '||left(p.id::text,8)) from public.profiles p where p.id=uid),'Account '||coalesce(left(uid::text,8),'unavailable'))
$$;
-- Normalize missing names without assigning a synthetic gamertag to any player.
create or replace function public.guard_gamertag() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 new.gamertag:=nullif(btrim(new.gamertag),'');
 if tg_op='UPDATE' and new.gamertag is distinct from old.gamertag
    and nullif(btrim(old.gamertag),'') is not null
    and (select auth.uid()) is not null
    and coalesce(public.my_staff_role(),'') not in ('lead','founder','commish','staff') then
   raise exception 'Your gamertag is locked. Open an Account ticket and staff will change it for you.';
 end if;
 if new.gamertag is not null and char_length(new.gamertag)>32 then raise exception 'Gamertag must be at most 32 characters'; end if;
 return new;
end $$;
drop trigger if exists profiles_guard_gamertag on public.profiles;
create trigger profiles_guard_gamertag before insert or update of gamertag on public.profiles
 for each row execute function public.guard_gamertag();
-- Prefer a Discord username if the global display name is absent or empty.
create or replace function public.sync_discord_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare nm text:=coalesce(nullif(btrim(new.raw_user_meta_data->'custom_claims'->>'global_name'),''),nullif(btrim(new.raw_user_meta_data->>'full_name'),''),nullif(btrim(new.raw_user_meta_data->>'user_name'),''),nullif(btrim(new.raw_user_meta_data->>'preferred_username'),''),nullif(btrim(new.raw_user_meta_data->>'name'),''));
 av text:=new.raw_user_meta_data->>'avatar_url';
begin
 update public.profiles set discord_name=coalesce(nm,discord_name),avatar_url=coalesce(av,avatar_url)
 where id=new.id and (discord_name is distinct from coalesce(nm,discord_name) or avatar_url is distinct from coalesce(av,avatar_url));
 return new;
end $$;
-- Backfill missing Discord names from verified auth metadata. Do not change existing gamertags.
update public.profiles p set discord_name=coalesce(nullif(btrim(u.raw_user_meta_data->'custom_claims'->>'global_name'),''),nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'user_name'),''),nullif(btrim(u.raw_user_meta_data->>'preferred_username'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''))
from auth.users u where u.id=p.id and nullif(btrim(p.discord_name),'') is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  did text := coalesce(new.raw_user_meta_data ->> 'provider_id', new.raw_user_meta_data ->> 'sub');
begin
  insert into public.profiles (id, discord_id, discord_name, avatar_url, discord_created)
  values (
    new.id,
    did,
    coalesce(nullif(btrim(new.raw_user_meta_data->'custom_claims'->>'global_name'),''),nullif(btrim(new.raw_user_meta_data->>'full_name'),''),nullif(btrim(new.raw_user_meta_data->>'user_name'),''),nullif(btrim(new.raw_user_meta_data->>'preferred_username'),''),nullif(btrim(new.raw_user_meta_data->>'name'),'')),
    new.raw_user_meta_data ->> 'avatar_url',
    case when did ~ '^[0-9]{15,20}$'
         then to_timestamp(((did::bigint >> 22) + 1420070400000) / 1000.0) end
  );
  return new;
end $$;


-- Include incomplete registered accounts in the isolated test player pools.
create or replace function public.free_agents(sid text)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], status text, nights text[], timezone text)
language sql stable security definer set search_path = ''
as $$
  select p.id, public.player_name(p.id), p.avatar_url, p.platform, p.primary_pos, p.secondary_pos,
         case when s.status in ('draft_eligible','bidding_eligible') then s.status else 'bidding_eligible' end,
         coalesce(s.nights, '{}'::text[]), p.timezone
  from public.seasons se
  join public.profiles p on true
  left join public.signups s on s.season_id = se.id and s.user_id = p.id
  where se.id = sid
    and (
      (not se.is_test and s.status in ('draft_eligible','bidding_eligible'))
      or (se.is_test and public.season_visible(se.id))
    )
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.user_id = p.id and r.season_id = sid)
    and not exists (select 1 from public.waivers w where w.user_id = p.id and w.season_id = sid and w.status = 'on')
  order by public.player_name(p.id)
$$;
grant execute on function public.free_agents(text) to anon, authenticated;

create or replace function public.draft_pool(did bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, public.player_name(p.id), p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.drafts d
  join public.seasons se on se.id = d.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = d.season_id and s.user_id = p.id
  where d.id = did and public.season_visible(d.season_id)
    and (s.status = 'draft_eligible' or (se.is_test))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = d.season_id and r.user_id = p.id)
  order by public.player_name(p.id), p.id limit 500
$$;

create or replace function public.bid_pool(wid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, public.player_name(p.id), p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.bid_windows w
  join public.seasons se on se.id = w.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = w.season_id and s.user_id = p.id
  where w.id = wid and public.season_visible(w.season_id)
    and (s.status = 'bidding_eligible' or (se.is_test))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = w.season_id and r.user_id = p.id)
  order by public.player_name(p.id), p.id limit 500
$$;

create or replace function public.team_availability(gid bigint, tid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, primary_pos text, secondary_pos text[], status text, answered boolean, positions text[], suspended text)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, public.player_name(p.id), p.avatar_url, p.primary_pos, p.secondary_pos, r.status, a.user_id is not null, coalesce(a.positions, '{}'), public.suspended_for(r.user_id, gid)
    from public.roster_spots r join public.profiles p on p.id = r.user_id
    left join public.game_availability a on a.game_id = gid and a.user_id = r.user_id
   where r.team_id = tid and r.status in ('active', 'camp') and (public.is_team_mgmt(tid) or public.is_support())
$$;
grant execute on function public.team_availability(bigint, bigint) to authenticated;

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
  select r.user_id, public.player_name(r.user_id), pr.avatar_url,
         (array_agg(r.team_id order by r.starts_at desc))[1],
         (select abbr from public.teams where id = (array_agg(r.team_id order by r.starts_at desc))[1]),
         mode() within group (order by r.pos), r.pos = 'G',
         count(*)::int, sum(r.g)::int, sum(r.a)::int, sum(r.g + r.a)::int, sum(r.pm)::int, sum(r.sog)::int, sum(r.hits)::int, sum(r.pim)::int,
         count(*) filter (where r.won)::int, count(*) filter (where not r.won and r.decided = 'reg')::int, count(*) filter (where not r.won and r.decided <> 'reg')::int,
         sum(r.sa)::int, sum(r.ga)::int, count(*) filter (where r.pos = 'G' and r.ga = 0 and r.sa > 0)::int
    from rows r join public.profiles pr on pr.id = r.user_id
   group by r.user_id, pr.gamertag, pr.avatar_url, r.pos = 'G'
$$;
grant execute on function public.player_stats(text, text) to anon, authenticated;
