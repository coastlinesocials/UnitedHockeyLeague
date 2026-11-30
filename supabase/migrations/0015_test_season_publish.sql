-- UHL database, part 15: test seasons can be "published" so staff can preview the public pages with them.
-- Published test seasons are still invisible to everyone who isn't staff.

create or replace function public.guard_test_season()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.is_test <> old.is_test then raise exception 'A season can''t be switched to or from a test season after it''s created'; end if;
  if new.is_test then new.signups_open := false; end if;
  return new;
end $$;

-- "Published" means public only for real seasons
create or replace function public.season_public(sid text) returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select published and not is_test from public.seasons where id = sid), false) $$;
grant execute on function public.season_public(text) to anon, authenticated;

drop policy "Teams are public once published, staff see all" on public.teams;
create policy "Teams are public once published, staff see all" on public.teams for select to anon, authenticated
  using (public.my_staff_role() is not null or public.season_public(season_id));

drop policy "Management is public once published, staff see all" on public.team_staff;
create policy "Management is public once published, staff see all" on public.team_staff for select to anon, authenticated
  using (public.my_staff_role() is not null or exists (select 1 from public.teams t where t.id = team_id and public.season_public(t.season_id)));

drop policy "Rosters are public once published, staff see all" on public.roster_spots;
create policy "Rosters are public once published, staff see all" on public.roster_spots for select to anon, authenticated
  using (public.my_staff_role() is not null or public.season_public(season_id));

-- Transactions feed: public for real published seasons; staff can also preview a published test season
create or replace function public.transactions_feed(sid text, lim integer default 200)
returns table (at timestamptz, kind text, detail text, subject uuid)
language sql stable security definer set search_path = ''
as $$
  select g.created_at, g.kind, g.detail, g.subject from public.league_log g join public.seasons s on s.id = g.season_id
  where g.season_id = sid and s.published and (not s.is_test or public.my_staff_role() is not null)
    and g.kind in ('roster', 'contract', 'management', 'trade', 'draft', 'bid')
  order by g.created_at desc limit least(lim, 500)
$$;
