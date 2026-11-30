-- UHL database, part 11: public player timelines, public free agent list and public transactions

-- Who each league log entry is about, so it can show on that player's timeline
alter table public.league_log add column subject uuid references public.profiles (id) on delete set null;
create index league_log_subject on public.league_log (subject);

-- Tag log rows with the player they are about
create or replace function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text;
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' added to ' || tn || ' (' || new.acquired || ')');
    update public.signups set status = 'signed' where user_id = new.user_id and season_id = new.season_id;
  elsif tg_op = 'DELETE' then
    insert into public.league_log (season_id, subject, kind, detail) values (old.season_id, old.user_id, 'roster', who || ' released by ' || tn);
    update public.signups set status = 'bidding_eligible' where user_id = old.user_id and season_id = old.season_id and status = 'signed';
  else
    if new.team_id <> old.team_id then
      select name into tn2 from public.teams where id = old.team_id;
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' moved from ' || tn2 || ' to ' || tn);
    end if;
    if new.status <> old.status then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'roster', who || ' (' || tn || ') ' || case new.status when 'ir' then 'placed on IR' when 'camp' then 'moved to training camp' else 'activated' end);
    end if;
    if new.contract_amount is distinct from old.contract_amount or new.contract_seasons <> old.contract_seasons then
      insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'contract', who || ' (' || tn || ') contract now ' || coalesce('$' || to_char(new.contract_amount, 'FM999,999,999'), 'unset') || ' for ' || new.contract_seasons || ' season' || case when new.contract_seasons > 1 then 's' else '' end);
    end if;
  end if;
  return r;
end $$;

create or replace function public.log_team_staff()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; who text; r record;
begin
  r := coalesce(new, old);
  select name, season_id into t from public.teams where id = r.team_id;
  select coalesce(gamertag, discord_name) into who from public.profiles where id = r.user_id;
  insert into public.league_log (season_id, subject, kind, detail) values (t.season_id, r.user_id, 'management',
    case tg_op when 'INSERT' then coalesce(who, 'Player') || ' named ' || upper(new.role) || ' of ' || t.name
               when 'DELETE' then coalesce(who, 'Player') || ' removed as ' || upper(old.role) || ' of ' || t.name
               else coalesce(who, 'Player') || ' changed from ' || upper(old.role) || ' to ' || upper(new.role) || ' of ' || t.name end);
  return r;
end $$;

create or replace function public.handle_discipline()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare who text;
begin
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = new.user_id;
  if tg_op = 'INSERT' then
    if new.kind = 'ban' then perform public.set_ban(new.user_id, true, new.reason); end if;
    insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'discipline',
      who || ': ' || replace(new.kind, '_', ' ') ||
      case when new.games is not null then ' (' || new.games || ' games)' else '' end ||
      case when new.until_date is not null then ' until ' || new.until_date else '' end ||
      case when new.amount is not null then ' ($' || to_char(new.amount, 'FM999,999,999') || ')' else '' end);
  elsif new.lifted_at is not null and old.lifted_at is null then
    new.lifted_by := (select auth.uid());
    if new.kind = 'ban' then perform public.set_ban(new.user_id, false); end if;
    insert into public.league_log (season_id, subject, kind, detail) values (new.season_id, new.user_id, 'discipline', who || ': ' || replace(new.kind, '_', ' ') || ' lifted');
  end if;
  return new;
end $$;

-- A player's public timeline: site joined, gamertag changes, signups, linked history, roster and management moves, public discipline
create function public.player_timeline(uid uuid)
returns table (at timestamptz, kind text, title text, detail text)
language sql stable security definer set search_path = ''
as $$
  select p.created_at, 'JOINED', 'Joined the new UHL site', null from public.profiles p where p.id = uid
  union all
  select n.changed_at, 'GAMERTAG', 'Changed gamertag', 'Previously ' || n.gamertag from public.profile_names n where n.user_id = uid
  union all
  select s.created_at, 'SIGNED UP', 'Signed up for ' || se.name, null from public.signups s join public.seasons se on se.id = s.season_id where s.user_id = uid and s.status <> 'withdrawn'
  union all
  select l.claimed_at, 'HISTORY', 'Linked their UHL career as ' || l.name, null from public.legacy_players l where l.claimed_by = uid and l.claimed_at is not null
  union all
  select g.created_at, upper(g.kind), g.detail, null from public.league_log g
    where g.subject = uid and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid')
  union all
  select d.created_at, 'DISCIPLINE', initcap(replace(d.kind, '_', ' ')) ||
      case when d.games is not null then ' (' || d.games || ' games)' else '' end, d.reason
    from public.discipline d where d.user_id = uid and d.is_public
  order by 1 desc
$$;
grant execute on function public.player_timeline(uuid) to anon, authenticated;

-- Public free agent list: signed up players who are draft or bidding eligible and not on a roster
create function public.free_agents(sid text)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], status text, nights text[], timezone text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.gamertag, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, s.status, s.nights, p.timezone
  from public.signups s join public.profiles p on p.id = s.user_id
  where s.season_id = sid and s.status in ('draft_eligible', 'bidding_eligible')
    and not exists (select 1 from public.bans b where b.user_id = s.user_id)
    and not exists (select 1 from public.roster_spots r where r.user_id = s.user_id and r.season_id = sid)
  order by p.gamertag
$$;
grant execute on function public.free_agents(text) to anon, authenticated;

-- Public transactions feed for published seasons
create function public.transactions_feed(sid text, lim integer default 200)
returns table (at timestamptz, kind text, detail text, subject uuid)
language sql stable security definer set search_path = ''
as $$
  select g.created_at, g.kind, g.detail, g.subject from public.league_log g join public.seasons s on s.id = g.season_id
  where g.season_id = sid and s.published and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid')
  order by g.created_at desc limit least(lim, 500)
$$;
grant execute on function public.transactions_feed(text, integer) to anon, authenticated;

-- Season signup status shows on public profiles
create function public.player_season(uid uuid)
returns table (season_name text, status text, team_name text, roster_status text)
language sql stable security definer set search_path = ''
as $$
  select se.name, s.status, t.name, r.status
  from public.signups s join public.seasons se on se.id = s.season_id
  left join public.roster_spots r on r.user_id = s.user_id and r.season_id = s.season_id
  left join public.teams t on t.id = r.team_id and se.published
  where s.user_id = uid order by s.created_at desc limit 1
$$;
grant execute on function public.player_season(uuid) to anon, authenticated;
