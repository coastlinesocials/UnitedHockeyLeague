-- TEST seasons as a full sandbox.
-- 1) League staff can act as any team in a TEST season: roster requests, waivers, trades, bidding, draft,
--    lineups, management and game reports all accept them, exactly as they would an owner. Real seasons are untouched.
-- 2) Fictional test players: staff fill a TEST season with made up accounts in one tap. They can't log in,
--    they only ever exist inside that one test season, and they're deleted with it.

-- ---------- 1. staff act as any team in a test season ----------
create or replace function public.staff_test_team(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'), false)
          and exists (select 1 from public.teams t join public.seasons s on s.id = t.season_id where t.id = tid and s.is_test) $$;
revoke execute on function public.staff_test_team(bigint) from public, anon;
grant execute on function public.staff_test_team(bigint) to authenticated;

create or replace function public.is_team_mgmt(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.team_staff where team_id = tid and user_id = (select auth.uid())) or public.staff_test_team(tid) $$;

create or replace function public.is_team_owner(tid bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.team_staff where team_id = tid and user_id = (select auth.uid()) and role = 'owner') or public.staff_test_team(tid) $$;

-- ---------- 2. fictional test players ----------
create table public.test_players (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  season_id  text not null references public.seasons (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.test_players enable row level security;
revoke all on public.test_players from public, anon, authenticated;
grant select on public.test_players to anon, authenticated;
create policy "Anyone can see which accounts are fictional test players" on public.test_players for select to anon, authenticated using (true);

create or replace function public.is_test_player(uid uuid) returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.test_players where user_id = uid) $$;
grant execute on function public.is_test_player(uuid) to anon, authenticated;

-- Test players can only ever be placed in their own test season, never a real season or the Pro League.
create or replace function public.guard_test_player() returns trigger language plpgsql security definer set search_path = ''
as $$
declare home text; target text;
begin
  select season_id into home from public.test_players where user_id = new.user_id;
  if home is null then return new; end if;
  if tg_table_name = 'plg_entries' then raise exception 'Test players can''t join the Pro League'; end if;
  if tg_table_name in ('signups', 'roster_spots') then target := new.season_id;
  else select t.season_id into target from public.teams t where t.id = new.team_id; end if;
  if target is distinct from home then raise exception 'Test players only exist inside their own test season'; end if;
  return new;
end $$;
create trigger test_player_guard before insert or update on public.signups for each row execute function public.guard_test_player();
create trigger test_player_guard before insert or update on public.roster_spots for each row execute function public.guard_test_player();
create trigger test_player_guard before insert or update on public.team_staff for each row execute function public.guard_test_player();
create trigger test_player_guard before insert or update on public.offers for each row execute function public.guard_test_player();
create trigger test_player_guard before insert on public.plg_entries for each row execute function public.guard_test_player();

-- Make test players. mode: 'fill' tops every team up to per_team players with a balanced spread of positions;
-- 'draft' or 'bidding' adds count unsigned players to the pool, marked eligible for that.
create or replace function public.uhl_test_players_add(sid text, mode text, n int) returns int language plpgsql security definer set search_path = ''
as $$
declare s record; t record; made int := 0; i int; uid uuid; pos text; tag text; k int; have int; spread text[] := array['C', 'LW', 'RW', 'LD', 'RD', 'G', 'C', 'LW', 'RW', 'LD', 'RD', 'C', 'LW', 'RW', 'G'];
  firsts text[] := array['Blaze','Frost','Rookie','Dangle','Sniper','Grinder','Ace','Ghost','Rocket','Duke','Moose','Blue','Wolf','Turbo','Biscuit','Flash','Maverick','Echo','Riot','Atlas'];
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  select * into s from public.seasons where id = sid;
  if s.id is null or not s.is_test then raise exception 'Test players can only be added to a test season'; end if;
  if mode not in ('fill', 'draft', 'bidding') then raise exception 'Pick fill, draft or bidding'; end if;
  if n is null or n < 1 or n > 40 then raise exception 'Pick between 1 and 40'; end if;
  have := (select count(*) from public.test_players where season_id = sid);
  have := have + (case when mode = 'fill' then n * (select count(*) from public.teams where season_id = sid and active) else n end);
  if have > 800 then raise exception 'That would be more than 800 test players in this season'; end if;
  for t in (select x.id, x.abbr, x.name from public.teams x where x.season_id = sid and x.active and mode = 'fill')
           union all (select null::bigint, null::text, null::text where mode <> 'fill') order by 3 nulls last loop
    have := case when t.id is null then 0 else (select count(*) from public.roster_spots where team_id = t.id) end;
    for i in (have + 1)..n loop
      uid := gen_random_uuid();
      pos := spread[1 + ((i - 1) % array_length(spread, 1))];
      if t.id is null then pos := spread[1 + floor(random() * 15)::int]; end if;
      k := (select count(*) from public.test_players where season_id = sid) + 1;
      tag := 'TEST ' || firsts[1 + ((k - 1) % 20)] || ' ' || lpad(k::text, 3, '0');
      while exists (select 1 from public.profiles where lower(gamertag) = lower(tag)) loop
        k := k + 1; tag := 'TEST ' || firsts[1 + ((k - 1) % 20)] || ' ' || lpad(k::text, 3, '0');
      end loop;
      insert into auth.users (id, raw_user_meta_data, raw_app_meta_data, created_at)
        values (uid, jsonb_build_object('full_name', tag), jsonb_build_object('provider', 'uhl-test'), now());
      if not exists (select 1 from public.profiles where id = uid) then insert into public.profiles (id, discord_name) values (uid, tag); end if;
      insert into public.test_players (user_id, season_id) values (uid, sid);
      update public.profiles set gamertag = tag, discord_name = tag, platform = case when random() < .5 then 'xbox' else 'playstation' end,
        primary_pos = pos, secondary_pos = case when pos = 'G' then '{}'::text[] when pos in ('LD', 'RD') then array[case when pos = 'LD' then 'RD' else 'LD' end] else array['C', 'LW', 'RW']::text[] end,
        jersey = 1 + floor(random() * 98)::int, timezone = 'America/Toronto'
        where id = uid;
      insert into public.signups (season_id, user_id, status, nights)
        values (sid, uid, case when t.id is not null then 'signed' when mode = 'draft' then 'draft_eligible' else 'bidding_eligible' end, coalesce(s.game_nights, '{wed,thu,fri}'));
      if t.id is not null then
        insert into public.roster_spots (season_id, team_id, user_id, status, contract_amount, contract_seasons, acquired)
          values (sid, t.id, uid, 'active', case when s.salary_cap is null then 0 else 500000 end, 1, 'staff');
      end if;
      made := made + 1;
    end loop;
  end loop;
  return made;
end $$;
revoke execute on function public.uhl_test_players_add(text, text, int) from public, anon;
grant execute on function public.uhl_test_players_add(text, text, int) to authenticated;

-- Remove every test player from a test season (and with them their rosters, signups and box score lines).
create or replace function public.uhl_test_players_clear(sid text) returns int language plpgsql security definer set search_path = ''
as $$
declare ids uuid[];
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then raise exception 'Staff only'; end if;
  if not exists (select 1 from public.seasons where id = sid and is_test) then raise exception 'That is not a test season'; end if;
  select array_agg(user_id) into ids from public.test_players where season_id = sid;
  if ids is null then return 0; end if;
  delete from public.uhl_ir_requests where user_id = any (ids) or replacement_id = any (ids);
  delete from auth.users where id = any (ids);
  return cardinality(ids);
end $$;
revoke execute on function public.uhl_test_players_clear(text) from public, anon;
grant execute on function public.uhl_test_players_clear(text) to authenticated;

create or replace function public.uhl_test_players_count(sid text) returns jsonb language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('total', count(*), 'rostered', count(*) filter (where exists (select 1 from public.roster_spots r where r.user_id = tp.user_id)))
      from public.test_players tp where tp.season_id = sid and coalesce(public.my_staff_role(), '') <> '' $$;
grant execute on function public.uhl_test_players_count(text) to authenticated;

-- Deleting a test season also deletes its test players.
create or replace function public.delete_test_season(sid text) returns void language plpgsql security definer set search_path = ''
as $$
declare ids uuid[];
begin
  if coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish') then raise exception 'Leadership only'; end if;
  if not exists (select 1 from public.seasons where id = sid and is_test) then raise exception 'That is not a test season'; end if;
  select array_agg(user_id) into ids from public.test_players where season_id = sid;
  delete from public.games where season_id = sid;
  delete from public.offers where team_id in (select id from public.teams where season_id = sid);
  delete from public.team_staff where team_id in (select id from public.teams where season_id = sid);
  delete from public.roster_spots where season_id = sid;
  delete from public.teams where season_id = sid;
  delete from public.discipline where season_id = sid;
  delete from public.league_log where season_id = sid;
  if ids is not null then
    delete from public.uhl_ir_requests where user_id = any (ids) or replacement_id = any (ids);
    delete from auth.users where id = any (ids);
  end if;
  delete from public.seasons where id = sid;
end $$;

-- Pools in a test season leave out other test seasons' test players.
create or replace function public.free_agents(sid text)
 returns table(user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], status text, nights text[], timezone text)
 language sql stable security definer set search_path to ''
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
    and not exists (select 1 from public.test_players tp where tp.user_id = p.id and tp.season_id <> sid)
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.user_id = p.id and r.season_id = sid)
    and not exists (select 1 from public.waivers w where w.user_id = p.id and w.season_id = sid and w.status = 'on')
  order by public.player_name(p.id)
$$;

create or replace function public.draft_pool(did bigint)
 returns table(user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
 language sql stable security definer set search_path to ''
as $$
  select p.id, public.player_name(p.id), p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.drafts d
  join public.seasons se on se.id = d.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = d.season_id and s.user_id = p.id
  where d.id = did and public.season_visible(d.season_id)
    and (s.status = 'draft_eligible' or (se.is_test))
    and not exists (select 1 from public.test_players tp where tp.user_id = p.id and tp.season_id <> d.season_id)
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = d.season_id and r.user_id = p.id)
  order by public.player_name(p.id), p.id limit 500
$$;

create or replace function public.bid_pool(wid bigint)
 returns table(user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
 language sql stable security definer set search_path to ''
as $$
  select p.id, public.player_name(p.id), p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.bid_windows w
  join public.seasons se on se.id = w.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = w.season_id and s.user_id = p.id
  where w.id = wid and public.season_visible(w.season_id)
    and (s.status = 'bidding_eligible' or (se.is_test))
    and not exists (select 1 from public.test_players tp where tp.user_id = p.id and tp.season_id <> w.season_id)
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = w.season_id and r.user_id = p.id)
  order by public.player_name(p.id), p.id limit 500
$$;

-- In a test season, staff can answer a management offer on a test player's behalf (test players can't log in).
CREATE OR REPLACE FUNCTION public.respond_offer(oid bigint, accept boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o record; t record; holder text; prior_context text;
begin
  select * into o from public.offers where id = oid for update;
  if o.id is null or (o.user_id is distinct from (select auth.uid()) and not (public.is_test_player(o.user_id) and public.staff_test_team(o.team_id))) then raise exception 'Offer not found'; end if;
  if o.status <> 'pending' then raise exception 'This offer is no longer open'; end if;
  select name, season_id into t from public.teams where id = o.team_id;
  if not accept then
    update public.offers set status = 'declined', responded_at = now() where id = oid;
    insert into public.league_log (season_id, subject, kind, detail)
      select t.season_id, o.user_id, 'offer', coalesce(p.gamertag, p.discord_name, 'Player') || ' declined ' || upper(o.role) || ' of ' || t.name from public.profiles p where p.id = o.user_id;
    return 'declined';
  end if;
  if o.role in ('owner', 'gm') then
    select coalesce(p.gamertag, p.discord_name) into holder from public.team_staff s join public.profiles p on p.id = s.user_id
      where s.team_id = o.team_id and s.role = o.role and s.user_id <> o.user_id;
    if holder is not null then raise exception '% already has a % (%). Staff need to free that spot first', t.name, upper(o.role), holder; end if;
  end if;
  prior_context := coalesce(current_setting('uhl.discord_offer_accept',true),'');
  perform set_config('uhl.discord_offer_accept',o.id::text,true);
  insert into public.team_staff (team_id, user_id, role) values (o.team_id, o.user_id, o.role)
    on conflict (team_id, user_id) do update set role = excluded.role;
  update public.offers set status = 'accepted', responded_at = now() where id = oid;
  -- any other open offers in the same season lapse
  update public.offers x set status = 'withdrawn', responded_at = now()
    from public.teams tt where tt.id = x.team_id and tt.season_id = t.season_id and x.user_id = o.user_id and x.status = 'pending';
  perform set_config('uhl.discord_offer_accept',prior_context,true);
  return 'accepted';
end $function$;
