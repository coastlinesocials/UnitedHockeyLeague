-- UHL database, part 2: Season 1 to 8 player history and profile claims
-- Run after 0001. Then run 0003 (the list of past players).

-- ---------------------------------------------------------------
-- Every player from UHL history (Seasons 1 to 8), one row each
-- ---------------------------------------------------------------
create table public.legacy_players (
  id          text primary key,              -- matches the player page link: player.html#id
  name        text not null,
  aka         text[] not null default '{}',  -- other names they played under
  seasons     text[] not null default '{}',
  last_team   text,
  claimed_by  uuid unique references public.profiles (id) on delete set null,
  claimed_at  timestamptz
);
create index legacy_players_name on public.legacy_players (lower(name));

-- ---------------------------------------------------------------
-- Claims: "that's me" requests, approved by staff
-- ---------------------------------------------------------------
create table public.profile_claims (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  legacy_id    text not null references public.legacy_players (id) on delete cascade,
  note         text check (char_length(note) <= 300),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index profile_claims_open on public.profile_claims (user_id, legacy_id) where status in ('pending', 'approved');

-- Approving a claim links the history to the account; un-approving unlinks it.
-- Only staff (not Media) can approve or decline; a player can only cancel their own pending claim.
create function public.handle_claim()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  is_staff boolean := coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff');
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.legacy_id is distinct from old.legacy_id then
      raise exception 'A claim cannot be moved to another player';
    end if;
    if new.status is distinct from old.status and not is_staff
       and not (old.user_id = (select auth.uid()) and old.status = 'pending' and new.status = 'cancelled') then
      raise exception 'Only league staff can review profile claims';
    end if;
  else
    if new.status <> 'pending' and not is_staff then
      raise exception 'New claims start as pending';
    end if;
  end if;

  if new.status in ('approved', 'declined') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  end if;

  -- link on approve
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    update public.legacy_players set claimed_by = new.user_id, claimed_at = now()
      where id = new.legacy_id and (claimed_by is null or claimed_by = new.user_id);
    if not found then
      raise exception 'That history is already linked to another account';
    end if;
  end if;
  -- unlink if an approved claim is reversed
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status <> 'approved' then
    update public.legacy_players set claimed_by = null, claimed_at = null
      where id = old.legacy_id and claimed_by = old.user_id;
  end if;
  return new;
end $$;

create trigger profile_claims_handle before insert or update on public.profile_claims
  for each row execute function public.handle_claim();

-- ---------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------
grant select on public.legacy_players to anon, authenticated;

grant select, insert on public.profile_claims to authenticated;
grant update (status, note) on public.profile_claims to authenticated;

alter table public.legacy_players enable row level security;
alter table public.profile_claims enable row level security;

create policy "Player history is public"
  on public.legacy_players for select to anon, authenticated using (true);

create policy "See your own claims, staff see all"
  on public.profile_claims for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);
create policy "Claim your own history"
  on public.profile_claims for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.legacy_players l where l.id = legacy_id and l.claimed_by is null)
  );
create policy "Staff link history for anyone"
  on public.profile_claims for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
create policy "Cancel your own pending claim"
  on public.profile_claims for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()));
create policy "Staff review claims"
  on public.profile_claims for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'))
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
