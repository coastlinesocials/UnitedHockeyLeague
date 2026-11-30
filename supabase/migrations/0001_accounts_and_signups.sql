-- UHL database, part 1: accounts, season signups and staff roles
-- Paste this whole file into Supabase: SQL Editor, New query, Run.
-- Safe to read top to bottom: every table gets its access lines and security rules right where it is made.

-- ---------------------------------------------------------------
-- Profiles: one row per player, created automatically on first Discord login
-- ---------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  discord_id      text unique,
  discord_name    text,
  discord_created timestamptz,           -- when the Discord account was made (for duplicate account checks)
  avatar_url      text,
  gamertag        text,
  platform        text check (platform in ('xbox', 'playstation')),
  primary_pos     text check (primary_pos in ('C', 'LW', 'RW', 'LD', 'RD', 'G')),
  secondary_pos   text[] not null default '{}'
                  check (secondary_pos <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[]),
  timezone        text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index profiles_gamertag_unique on public.profiles (lower(gamertag));

-- ---------------------------------------------------------------
-- Staff roles: Lead Founder, Founder, NHL Commissioner, League Staff, Media
-- ---------------------------------------------------------------
create table public.staff (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  role     text not null check (role in ('lead', 'founder', 'commish', 'staff', 'media')),
  added_at timestamptz not null default now()
);

-- Helper: the signed in person's staff role, or null for regular players.
create function public.my_staff_role()
returns text
language sql stable security definer set search_path = ''
as $$ select role from public.staff where user_id = (select auth.uid()) $$;

-- ---------------------------------------------------------------
-- Seasons and signups
-- ---------------------------------------------------------------
create table public.seasons (
  id            text primary key,          -- e.g. 's9'
  name          text not null,             -- e.g. 'Season 9'
  signups_open  boolean not null default false,
  created_at    timestamptz not null default now()
);

create table public.signups (
  id          bigint generated always as identity primary key,
  season_id   text not null references public.seasons (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  nights      text[] not null default '{}'
              check (nights <@ array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']::text[]),
  wants_mgmt  boolean not null default false,  -- interested in owning or managing a team
  notes       text check (char_length(notes) <= 500),
  status      text not null default 'pending'
              check (status in ('pending', 'draft_eligible', 'bidding_eligible', 'signed', 'declined', 'withdrawn')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (season_id, user_id)
);

-- ---------------------------------------------------------------
-- Automatic jobs
-- ---------------------------------------------------------------

-- Create a profile the first time someone logs in with Discord.
create function public.handle_new_user()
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
    coalesce(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
             new.raw_user_meta_data ->> 'full_name',
             new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url',
    case when did ~ '^[0-9]{15,20}$'
         then to_timestamp(((did::bigint >> 22) + 1420070400000) / 1000.0) end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at current.
create function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger signups_touch before update on public.signups
  for each row execute function public.touch_updated_at();

-- Players can't move a signup to another season or person, and can only switch their own
-- between pending and withdrawn. Staff (anyone except Media) set every other status.
create function public.guard_signup_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.season_id is distinct from old.season_id then
    raise exception 'A signup cannot be moved to another player or season';
  end if;
  if new.status is distinct from old.status
     and coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff')
     and not (old.user_id = (select auth.uid())
              and old.status in ('pending', 'withdrawn')
              and new.status in ('pending', 'withdrawn')) then
    raise exception 'Only league staff can change a signup status';
  end if;
  return new;
end $$;

create trigger signups_guard before update on public.signups
  for each row execute function public.guard_signup_update();

-- ---------------------------------------------------------------
-- Who can reach each table through the website (grants)
-- anon = not logged in, authenticated = logged in with Discord
-- ---------------------------------------------------------------
grant select on public.profiles to anon, authenticated;
grant update (gamertag, platform, primary_pos, secondary_pos, timezone) on public.profiles to authenticated;

grant select on public.staff to anon, authenticated;
grant insert, update, delete on public.staff to authenticated;

grant select on public.seasons to anon, authenticated;
grant insert, update on public.seasons to authenticated;

grant select, insert, delete on public.signups to authenticated;
grant update (nights, wants_mgmt, notes, status) on public.signups to authenticated;

grant execute on function public.my_staff_role() to anon, authenticated;

-- ---------------------------------------------------------------
-- Security rules (row level security)
-- ---------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.staff    enable row level security;
alter table public.seasons  enable row level security;
alter table public.signups  enable row level security;

-- Profiles: everyone can see player profiles; you can only edit your own.
create policy "Profiles are public"
  on public.profiles for select to anon, authenticated using (true);
create policy "Edit your own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Staff list is public; only the Lead Founder and Founders can change it,
-- and only the Lead Founder can add, change or remove Founders. Nobody can touch the Lead Founder row here.
create policy "Staff list is public"
  on public.staff for select to anon, authenticated using (true);
create policy "Founders add staff"
  on public.staff for insert to authenticated
  with check (
    (public.my_staff_role() = 'lead' and role <> 'lead')
    or (public.my_staff_role() = 'founder' and role in ('commish', 'staff', 'media'))
  );
create policy "Founders change staff"
  on public.staff for update to authenticated
  using (
    (public.my_staff_role() = 'lead' and role <> 'lead')
    or (public.my_staff_role() = 'founder' and role in ('commish', 'staff', 'media'))
  )
  with check (
    (public.my_staff_role() = 'lead' and role <> 'lead')
    or (public.my_staff_role() = 'founder' and role in ('commish', 'staff', 'media'))
  );
create policy "Founders remove staff"
  on public.staff for delete to authenticated
  using (
    (public.my_staff_role() = 'lead' and role <> 'lead')
    or (public.my_staff_role() = 'founder' and role in ('commish', 'staff', 'media'))
  );

-- Seasons: public; Lead Founder, Founders and the Commissioner manage them.
create policy "Seasons are public"
  on public.seasons for select to anon, authenticated using (true);
create policy "Leadership adds seasons"
  on public.seasons for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Leadership edits seasons"
  on public.seasons for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish'))
  with check (public.my_staff_role() in ('lead', 'founder', 'commish'));

-- Signups: you see your own, staff see all.
create policy "See your own signup, staff see all"
  on public.signups for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);
create policy "Sign up while signups are open"
  on public.signups for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.seasons s where s.id = season_id and s.signups_open)
  );
create policy "Edit your signup while open"
  on public.signups for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.seasons s where s.id = season_id and s.signups_open)
  )
  with check (user_id = (select auth.uid()));
create policy "Staff manage signups"
  on public.signups for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'))
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
create policy "Withdraw your signup while open"
  on public.signups for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.seasons s where s.id = season_id and s.signups_open)
  );

-- ---------------------------------------------------------------
-- Starting data: Season 9 with signups open
-- ---------------------------------------------------------------
insert into public.seasons (id, name, signups_open) values ('s9', 'Season 9', true);
