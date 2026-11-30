-- UHL database, part 9: rosters and staff editing of player profiles

create table public.roster_spots (
  id                bigint generated always as identity primary key,
  season_id         text not null references public.seasons (id) on delete cascade,
  team_id           bigint not null references public.teams (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade,
  status            text not null default 'active' check (status in ('active', 'ir', 'camp')),
  contract_amount   integer check (contract_amount >= 0),
  contract_seasons  smallint not null default 1 check (contract_seasons between 1 and 5),
  acquired          text not null default 'staff' check (acquired in ('draft', 'bid', 'signed', 'trade', 'staff')),
  added_at          timestamptz not null default now(),
  unique (season_id, user_id)
);

-- Keep rosters honest: the team must be in that season, banned players can't be added, and active rosters respect the max
create function public.guard_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  t record; mx smallint; n int;
begin
  select season_id into t from public.teams where id = new.team_id;
  if t.season_id is distinct from new.season_id then raise exception 'That team is not in this season'; end if;
  if exists (select 1 from public.bans where user_id = new.user_id) then raise exception 'That player is banned'; end if;
  if new.status = 'active' then
    select roster_max into mx from public.seasons where id = new.season_id;
    select count(*) into n from public.roster_spots where team_id = new.team_id and status = 'active' and id is distinct from new.id;
    if n >= mx then raise exception 'That team already has % active players (the max)', mx; end if;
  end if;
  return new;
end $$;
create trigger roster_spots_guard before insert or update on public.roster_spots
  for each row execute function public.guard_roster();

-- Log every roster move, and mark the player's signup as signed when they join a roster
create function public.log_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record; who text; tn text; tn2 text;
begin
  r := coalesce(new, old);
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = r.user_id;
  select name into tn from public.teams where id = r.team_id;
  if tg_op = 'INSERT' then
    insert into public.league_log (season_id, kind, detail) values (new.season_id, 'roster', who || ' added to ' || tn || ' (' || new.acquired || ')');
    update public.signups set status = 'signed' where user_id = new.user_id and season_id = new.season_id;
  elsif tg_op = 'DELETE' then
    insert into public.league_log (season_id, kind, detail) values (old.season_id, 'roster', who || ' released by ' || tn);
    update public.signups set status = 'bidding_eligible' where user_id = old.user_id and season_id = old.season_id and status = 'signed';
  else
    if new.team_id <> old.team_id then
      select name into tn2 from public.teams where id = old.team_id;
      insert into public.league_log (season_id, kind, detail) values (new.season_id, 'roster', who || ' moved from ' || tn2 || ' to ' || tn);
    end if;
    if new.status <> old.status then
      insert into public.league_log (season_id, kind, detail) values (new.season_id, 'roster', who || ' (' || tn || ') ' || case new.status when 'ir' then 'placed on IR' when 'camp' then 'moved to training camp' else 'activated' end);
    end if;
    if new.contract_amount is distinct from old.contract_amount or new.contract_seasons <> old.contract_seasons then
      insert into public.league_log (season_id, kind, detail) values (new.season_id, 'contract', who || ' (' || tn || ') contract now ' || coalesce('$' || to_char(new.contract_amount, 'FM999,999,999'), 'unset') || ' for ' || new.contract_seasons || ' season' || case when new.contract_seasons > 1 then 's' else '' end);
    end if;
  end if;
  return r;
end $$;
create trigger roster_spots_log after insert or update or delete on public.roster_spots
  for each row execute function public.log_roster();

grant select on public.roster_spots to anon, authenticated;
grant insert, update, delete on public.roster_spots to authenticated;
alter table public.roster_spots enable row level security;
create policy "Rosters are public once published, staff see all" on public.roster_spots for select to anon, authenticated
  using (public.my_staff_role() is not null or exists (select 1 from public.seasons s where s.id = season_id and s.published));
create policy "Staff manage rosters" on public.roster_spots for all to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff')) with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));

-- Staff (not Media) can edit any player's profile from the Player manager; every change to positions is logged
create policy "Staff edit any profile" on public.profiles for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'))
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));

create function public.log_profile_staff_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.id <> (select auth.uid()) and public.my_staff_role() is not null then
    insert into public.league_log (kind, detail) values ('player',
      coalesce(new.gamertag, new.discord_name, 'Player') || ' profile edited by staff' ||
      case when new.primary_pos is distinct from old.primary_pos or new.secondary_pos is distinct from old.secondary_pos
           then ' (positions ' || coalesce(old.primary_pos, '?') || ' to ' || coalesce(new.primary_pos, '?') || ')' else '' end ||
      case when new.gamertag is distinct from old.gamertag then ' (gamertag was ' || coalesce(old.gamertag, 'blank') || ')' else '' end);
  end if;
  return new;
end $$;
create trigger profiles_log_staff_edit after update on public.profiles
  for each row execute function public.log_profile_staff_edit();
