-- UHL database, part 4: positions lock after signup; changes go through a staff approved request

-- ---------------------------------------------------------------
-- Position change requests
-- ---------------------------------------------------------------
create table public.position_requests (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  from_primary   text,
  from_secondary text[] not null default '{}',
  primary_pos    text not null check (primary_pos in ('C', 'LW', 'RW', 'LD', 'RD', 'G')),
  secondary_pos  text[] not null default '{}'
                 check (secondary_pos <@ array['C', 'LW', 'RW', 'LD', 'RD', 'G']::text[]),
  reason         text check (char_length(reason) <= 300),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  reviewed_by    uuid references public.profiles (id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);
create unique index position_requests_one_open on public.position_requests (user_id) where status = 'pending';

-- Once a player has a main position, only staff (or an approved request) can change positions.
create function public.guard_positions()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.primary_pos is not null
     and (new.primary_pos is distinct from old.primary_pos or new.secondary_pos is distinct from old.secondary_pos)
     and coalesce(public.my_staff_role(), '') not in ('lead', 'founder', 'commish', 'staff') then
    raise exception 'Positions are locked after signup. Send a position change request instead.';
  end if;
  return new;
end $$;

create trigger profiles_guard_positions before update on public.profiles
  for each row execute function public.guard_positions();

-- Requests: players create and cancel their own; staff approve or decline. Approving updates the profile.
create function public.handle_position_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  is_staff boolean := coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff');
  p record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then raise exception 'New requests start as pending'; end if;
    select primary_pos, secondary_pos into p from public.profiles where id = new.user_id;
    new.from_primary := p.primary_pos;
    new.from_secondary := coalesce(p.secondary_pos, '{}');
    new.secondary_pos := array_remove(new.secondary_pos, new.primary_pos);
    return new;
  end if;
  if new.user_id is distinct from old.user_id or new.primary_pos is distinct from old.primary_pos
     or new.secondary_pos is distinct from old.secondary_pos then
    raise exception 'A request cannot be edited; cancel it and send a new one';
  end if;
  if new.status is distinct from old.status then
    if not is_staff and not (old.user_id = (select auth.uid()) and old.status = 'pending' and new.status = 'cancelled') then
      raise exception 'Only league staff can review position requests';
    end if;
    if old.status <> 'pending' then raise exception 'This request has already been handled'; end if;
    if new.status in ('approved', 'declined') then
      new.reviewed_by := (select auth.uid());
      new.reviewed_at := now();
    end if;
    if new.status = 'approved' then
      update public.profiles set primary_pos = new.primary_pos, secondary_pos = new.secondary_pos where id = new.user_id;
    end if;
  end if;
  return new;
end $$;

create trigger position_requests_handle before insert or update on public.position_requests
  for each row execute function public.handle_position_request();

-- ---------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------
grant select, insert on public.position_requests to authenticated;
grant update (status) on public.position_requests to authenticated;

alter table public.position_requests enable row level security;

create policy "See your own position requests, staff see all"
  on public.position_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);
create policy "Request a position change"
  on public.position_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Cancel your own pending request"
  on public.position_requests for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()));
create policy "Staff review position requests"
  on public.position_requests for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'))
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
