-- UHL database, part 12: management offers (sent, accepted or declined), and management always sits on its team's roster

-- Offers: staff offer a player a management title; the player accepts or declines from their account
create table public.offers (
  id            bigint generated always as identity primary key,
  team_id       bigint not null references public.teams (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null default 'management' check (kind in ('management')),
  role          text not null check (role in ('owner', 'gm', 'agm')),
  note          text check (char_length(note) <= 500),
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  sent_by       uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  responded_at  timestamptz
);
create unique index offers_one_pending on public.offers (team_id, user_id) where status = 'pending';
create index offers_user on public.offers (user_id);

grant select on public.offers to authenticated;
grant insert on public.offers to authenticated;
grant update (status) on public.offers to authenticated;
alter table public.offers enable row level security;

create policy "Players see their offers, staff see all" on public.offers for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);
create policy "Leadership sends offers" on public.offers for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish') and status = 'pending' and not exists (select 1 from public.bans b where b.user_id = offers.user_id));
create policy "Leadership withdraws offers" on public.offers for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (status in ('pending', 'withdrawn'));

-- The player answers their own offer. Accepting names them to the role (which also puts them on the roster).
create function public.respond_offer(oid bigint, accept boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare o record; t record; holder text;
begin
  select * into o from public.offers where id = oid for update;
  if o.id is null or o.user_id is distinct from (select auth.uid()) then raise exception 'Offer not found'; end if;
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
  insert into public.team_staff (team_id, user_id, role) values (o.team_id, o.user_id, o.role)
    on conflict (team_id, user_id) do update set role = excluded.role;
  update public.offers set status = 'accepted', responded_at = now() where id = oid;
  -- any other open offers in the same season lapse
  update public.offers x set status = 'withdrawn', responded_at = now()
    from public.teams tt where tt.id = x.team_id and tt.season_id = t.season_id and x.user_id = o.user_id and x.status = 'pending';
  return 'accepted';
end $$;
revoke execute on function public.respond_offer(bigint, boolean) from public, anon;
grant execute on function public.respond_offer(bigint, boolean) to authenticated;

-- Management always sits on its team's roster: naming someone adds them (or moves them over)
create function public.mgmt_to_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare sid text; mx smallint; n int; cur record;
begin
  select season_id into sid from public.teams where id = new.team_id;
  select * into cur from public.roster_spots where season_id = sid and user_id = new.user_id;
  if cur.id is not null and cur.team_id = new.team_id then return new; end if;
  select roster_max into mx from public.seasons where id = sid;
  select count(*) into n from public.roster_spots where team_id = new.team_id and status = 'active';
  if cur.id is null then
    insert into public.roster_spots (season_id, team_id, user_id, status, acquired)
      values (sid, new.team_id, new.user_id, case when n >= mx then 'camp' else 'active' end, 'staff');
  else
    update public.roster_spots set team_id = new.team_id, status = case when n >= mx then 'camp' else 'active' end where id = cur.id;
  end if;
  return new;
end $$;
create trigger team_staff_roster after insert on public.team_staff
  for each row execute function public.mgmt_to_roster();

-- And the other way: leaving a team's roster (released or moved) ends any title on that team
create function public.roster_to_mgmt()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.team_staff where team_id = old.team_id and user_id = old.user_id;
  elsif new.team_id <> old.team_id then
    delete from public.team_staff where team_id = old.team_id and user_id = old.user_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger roster_spots_mgmt after update or delete on public.roster_spots
  for each row execute function public.roster_to_mgmt();

-- Staff (not just leadership) set titles from the roster manager
drop policy "Leadership manages team staff" on public.team_staff;
create policy "Staff manage team staff" on public.team_staff for all to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff')) with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'staff'));
