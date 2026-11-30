-- UHL database, part 19: let the league's own automatic steps update a signup's status.
-- Accepting an offer, a draft pick, a bid, a trade or a release puts players on or off rosters, and that marks their signup
-- signed or bidding eligible. Those run inside other database steps, so they're allowed; a player still can't change
-- their own status directly from the website.
create or replace function public.guard_signup_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id or new.season_id is distinct from old.season_id then
    raise exception 'A signup cannot be moved to another player or season';
  end if;
  if new.status is distinct from old.status
     and pg_trigger_depth() <= 1
     and coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff')
     and not (old.user_id = (select auth.uid())
              and old.status in ('pending', 'withdrawn')
              and new.status in ('pending', 'withdrawn')) then
    raise exception 'Only league staff can change a signup status';
  end if;
  return new;
end $$;
