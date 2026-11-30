-- UHL database, part 6: season setup, league settings, teams and team management

-- ---------------------------------------------------------------
-- Season setup and league settings
-- ---------------------------------------------------------------
alter table public.seasons
  add column league          text not null default 'nhl' check (league in ('nhl', 'ahl', 'event')),
  add column phase           text not null default 'signups' check (phase in ('setup', 'signups', 'preseason', 'regular', 'playoffs', 'complete')),
  add column start_date      date,
  add column game_nights     text[] not null default '{mon,tue,wed}' check (game_nights <@ array['sun','mon','tue','wed','thu','fri','sat']::text[]),
  add column game_times      text[] not null default '{22:30,23:00}',
  add column weeks           smallint not null default 8 check (weeks between 1 and 40),
  add column playoff_teams   smallint not null default 8 check (playoff_teams between 0 and 32),
  add column series_length   smallint not null default 3 check (series_length in (1, 3, 5, 7)),
  add column roster_max      smallint not null default 12 check (roster_max between 6 and 30),
  add column salary_cap      integer,
  add column settings        jsonb not null default '{}',
  add column published       boolean not null default false;

update public.seasons set phase = 'signups', start_date = '2027-01-25' where id = 's9';

-- ---------------------------------------------------------------
-- Teams in a season, and who runs them
-- ---------------------------------------------------------------
create table public.teams (
  id            bigint generated always as identity primary key,
  season_id     text not null references public.seasons (id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 60),
  abbr          text not null check (char_length(abbr) between 2 and 4),
  conference    text,
  division      text,
  ea_club_name  text check (char_length(ea_club_name) <= 60),
  ea_club_id    text check (char_length(ea_club_id) <= 20),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (season_id, name),
  unique (season_id, abbr)
);
create table public.team_staff (
  id          bigint generated always as identity primary key,
  team_id     bigint not null references public.teams (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('owner', 'gm', 'agm')),
  added_at    timestamptz not null default now(),
  unique (team_id, user_id)
);
create unique index team_staff_one_owner on public.team_staff (team_id) where role = 'owner';
create unique index team_staff_one_gm on public.team_staff (team_id) where role = 'gm';

-- Log every team and management change for the record
create table public.league_log (
  id          bigint generated always as identity primary key,
  season_id   text references public.seasons (id) on delete cascade,
  actor       uuid default auth.uid() references public.profiles (id) on delete set null,
  kind        text not null,
  detail      text not null,
  created_at  timestamptz not null default now()
);

create function public.log_team_staff()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; who text; r record;
begin
  r := coalesce(new, old);
  select name, season_id into t from public.teams where id = r.team_id;
  select coalesce(gamertag, discord_name) into who from public.profiles where id = r.user_id;
  insert into public.league_log (season_id, kind, detail) values (t.season_id, 'management',
    case tg_op when 'INSERT' then coalesce(who, 'Player') || ' named ' || upper(new.role) || ' of ' || t.name
               when 'DELETE' then coalesce(who, 'Player') || ' removed as ' || upper(old.role) || ' of ' || t.name
               else coalesce(who, 'Player') || ' changed from ' || upper(old.role) || ' to ' || upper(new.role) || ' of ' || t.name end);
  return r;
end $$;
create trigger team_staff_log after insert or update or delete on public.team_staff
  for each row execute function public.log_team_staff();

-- Access: public can read published seasons' teams; leadership manages everything
grant select on public.teams, public.team_staff to anon, authenticated;
grant insert, update, delete on public.teams, public.team_staff to authenticated;
grant select on public.league_log to authenticated;
grant update (league, phase, start_date, game_nights, game_times, weeks, playoff_teams, series_length, roster_max, salary_cap, settings, published, name, signups_open) on public.seasons to authenticated;

alter table public.teams enable row level security;
alter table public.team_staff enable row level security;
alter table public.league_log enable row level security;

create policy "Teams are public once published, staff see all" on public.teams for select to anon, authenticated
  using (public.my_staff_role() is not null or exists (select 1 from public.seasons s where s.id = season_id and s.published));
create policy "Leadership manages teams" on public.teams for all to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (public.my_staff_role() in ('lead', 'founder', 'commish'));

create policy "Management is public once published, staff see all" on public.team_staff for select to anon, authenticated
  using (public.my_staff_role() is not null or exists (select 1 from public.teams t join public.seasons s on s.id = t.season_id where t.id = team_id and s.published));
create policy "Leadership manages team staff" on public.team_staff for all to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (public.my_staff_role() in ('lead', 'founder', 'commish'));

create policy "Staff read the league log" on public.league_log for select to authenticated
  using (public.my_staff_role() is not null);
