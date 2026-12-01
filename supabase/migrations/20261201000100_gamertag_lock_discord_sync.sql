-- Gamertags are set once by the player, then only staff can change them.
-- Discord name and avatar follow the player's Discord account on every login.

create or replace function public.guard_gamertag()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.gamertag is distinct from old.gamertag
     and old.gamertag is not null
     and (select auth.uid()) is not null
     and coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then
    raise exception 'Your gamertag is locked. Open an Account ticket and staff will change it for you.';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_gamertag on public.profiles;
create trigger profiles_guard_gamertag before update on public.profiles
  for each row execute function public.guard_gamertag();

-- Pull the latest Discord name and avatar whenever Supabase refreshes the login data.
create or replace function public.sync_discord_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  nm text := coalesce(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
                      new.raw_user_meta_data ->> 'full_name',
                      new.raw_user_meta_data ->> 'name');
  av text := new.raw_user_meta_data ->> 'avatar_url';
begin
  update public.profiles
     set discord_name = coalesce(nm, discord_name),
         avatar_url = av
   where id = new.id
     and (discord_name is distinct from coalesce(nm, discord_name) or avatar_url is distinct from av);
  return new;
end $$;

drop trigger if exists on_auth_user_updated_discord on auth.users;
create trigger on_auth_user_updated_discord
  after update of raw_user_meta_data on auth.users
  for each row execute function public.sync_discord_profile();
