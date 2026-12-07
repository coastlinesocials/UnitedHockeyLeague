-- Preserve the existing primary gamertag lock, and lock every other
-- nickname-affecting identity field once a player registers for real competition.
alter table public.profiles add column gaming_identity_locked boolean not null default false;

update public.profiles p set gaming_identity_locked=true
where exists(select 1 from public.signups s join public.seasons z on z.id=s.season_id where s.user_id=p.id and not z.is_test)
   or exists(select 1 from public.plg_entries e where e.user_id=p.id);

create function public.lock_registered_gaming_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='signups' then
   if not exists(select 1 from public.seasons z where z.id=new.season_id and not z.is_test) then return new; end if;
 end if;
 update public.profiles set gaming_identity_locked=true where id=new.user_id and not gaming_identity_locked;
 return new;
end $$;
create trigger lock_uhl_signup_identity after insert or update of user_id,season_id on public.signups
 for each row execute function public.lock_registered_gaming_identity();
create trigger lock_plg_entry_identity after insert or update of user_id,event_id on public.plg_entries
 for each row execute function public.lock_registered_gaming_identity();

create function public.guard_registered_gaming_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- Irreversible for ordinary users, including after withdrawal or event deletion.
 if old.gaming_identity_locked then
   new.gaming_identity_locked:=true;
   if (new.gamertag is distinct from old.gamertag or new.platform is distinct from old.platform
       or new.xbox_gt is distinct from old.xbox_gt or new.psn_id is distinct from old.psn_id)
      and (select auth.uid()) is not null
      and coalesce(public.my_staff_role(),'') not in ('lead','founder','commish','staff') then
      raise exception 'Your gaming identity is locked. Open a Gamertag change ticket and staff will update it.';
   end if;
 end if;
 return new;
end $$;
create trigger profiles_guard_registered_identity before update on public.profiles
 for each row execute function public.guard_registered_gaming_identity();
revoke execute on function public.lock_registered_gaming_identity(),public.guard_registered_gaming_identity() from public,anon,authenticated;
