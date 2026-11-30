-- UHL database, part 8: league bans. A banned account can still log in and open support tickets (to appeal),
-- but can't sign up, apply, claim history or request position changes.

create table public.bans (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  reason     text check (char_length(reason) <= 300),
  banned_by  uuid references public.profiles (id) on delete set null,
  banned_at  timestamptz not null default now()
);
grant select on public.bans to authenticated;
alter table public.bans enable row level security;
create policy "See your own ban, staff see all" on public.bans for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);

create function public.is_banned() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.bans where user_id = (select auth.uid())) $$;
grant execute on function public.is_banned() to authenticated;

-- Ban or unban. Leadership only; nobody can ban themselves or someone of equal or higher staff rank.
create function public.set_ban(target uuid, ban boolean, why text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  rank jsonb := '{"lead":0,"founder":1,"commish":2,"staff":3,"media":3}';
  mine text := public.my_staff_role();
  theirs text := (select role from public.staff where user_id = target);
  who text := (select coalesce(gamertag, discord_name, 'Player') from public.profiles where id = target);
begin
  if coalesce(mine, '') not in ('lead', 'founder', 'commish') then raise exception 'Only league leadership can ban accounts'; end if;
  if target = (select auth.uid()) then raise exception 'You can''t ban your own account'; end if;
  if theirs is not null and (rank ->> theirs)::int <= (rank ->> mine)::int then raise exception 'You can''t ban staff at or above your own rank'; end if;
  if ban then
    insert into public.bans (user_id, reason, banned_by) values (target, left(why, 300), (select auth.uid()))
      on conflict (user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, banned_at = now();
    update public.signups set status = 'declined' where user_id = target and status in ('pending', 'draft_eligible', 'bidding_eligible');
    insert into public.league_log (kind, detail) values ('ban', who || ' banned' || coalesce(': ' || nullif(why, ''), ''));
  else
    delete from public.bans where user_id = target;
    insert into public.league_log (kind, detail) values ('ban', who || ' unbanned');
  end if;
end $$;
revoke execute on function public.set_ban(uuid, boolean, text) from public, anon;
grant execute on function public.set_ban(uuid, boolean, text) to authenticated;

-- Banned accounts can't sign up, apply, claim history or request position changes
drop policy "Sign up while signups are open" on public.signups;
create policy "Sign up while signups are open" on public.signups for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned()
              and exists (select 1 from public.seasons s where s.id = season_id and s.signups_open));
drop policy "Edit your signup while open" on public.signups;
create policy "Edit your signup while open" on public.signups for update to authenticated
  using (user_id = (select auth.uid()) and not public.is_banned()
         and exists (select 1 from public.seasons s where s.id = season_id and s.signups_open))
  with check (user_id = (select auth.uid()));

drop policy "Apply to an open form" on public.applications;
create policy "Apply to an open form" on public.applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new' and not public.is_banned()
              and exists (select 1 from public.app_forms f where f.id = form_id and f.is_open
                          and (f.closes_on is null or f.closes_on >= (now() at time zone 'America/New_York')::date)));

drop policy "Claim your own history" on public.profile_claims;
create policy "Claim your own history" on public.profile_claims for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned()
              and exists (select 1 from public.legacy_players l where l.id = legacy_id and l.claimed_by is null));

drop policy "Request a position change" on public.position_requests;
create policy "Request a position change" on public.position_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_banned());

-- Site bug reports are a ticket category too
alter table public.tickets drop constraint tickets_category_check;
alter table public.tickets add constraint tickets_category_check
  check (category in ('question', 'dispute', 'complaint', 'report', 'trade', 'account', 'bug', 'position', 'other'));
