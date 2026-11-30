-- UHL database, part 10: discipline (warnings, suspensions, fines, Discord mutes, league bans) and the public log

create table public.discipline (
  id          bigint generated always as identity primary key,
  season_id   text references public.seasons (id) on delete set null,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('warning', 'suspension', 'fine', 'discord_mute', 'ban')),
  games       smallint check (games between 1 and 99),        -- suspensions: games to sit out
  until_date  date,                                            -- suspensions or mutes that run to a date
  amount      integer check (amount >= 0),                     -- fines
  reason      text not null check (char_length(reason) between 3 and 500),
  is_public   boolean not null default true,                   -- shows on the public discipline log
  issued_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  lifted_at   timestamptz,
  lifted_by   uuid references public.profiles (id) on delete set null
);
create index discipline_user on public.discipline (user_id);

-- A ban record bans the account (and lifting it unbans); everything is written to the league log
create function public.handle_discipline()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare who text;
begin
  select coalesce(gamertag, discord_name, 'Player') into who from public.profiles where id = new.user_id;
  if tg_op = 'INSERT' then
    if new.kind = 'ban' then perform public.set_ban(new.user_id, true, new.reason); end if;
    insert into public.league_log (season_id, kind, detail) values (new.season_id, 'discipline',
      who || ': ' || replace(new.kind, '_', ' ') ||
      case when new.games is not null then ' (' || new.games || ' games)' else '' end ||
      case when new.until_date is not null then ' until ' || new.until_date else '' end ||
      case when new.amount is not null then ' ($' || to_char(new.amount, 'FM999,999,999') || ')' else '' end);
  elsif new.lifted_at is not null and old.lifted_at is null then
    new.lifted_by := (select auth.uid());
    if new.kind = 'ban' then perform public.set_ban(new.user_id, false); end if;
    insert into public.league_log (season_id, kind, detail) values (new.season_id, 'discipline', who || ': ' || replace(new.kind, '_', ' ') || ' lifted');
  end if;
  return new;
end $$;
create trigger discipline_after_insert after insert on public.discipline
  for each row execute function public.handle_discipline();
create trigger discipline_before_update before update on public.discipline
  for each row execute function public.handle_discipline();

grant select on public.discipline to anon, authenticated;
grant insert on public.discipline to authenticated;
grant update (lifted_at, is_public, reason) on public.discipline to authenticated;
alter table public.discipline enable row level security;

create policy "Public log is public; staff and the player see theirs" on public.discipline for select to anon, authenticated
  using (is_public or public.my_staff_role() is not null or user_id = (select auth.uid()));
create policy "Leadership issues discipline" on public.discipline for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Leadership updates discipline" on public.discipline for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (public.my_staff_role() in ('lead', 'founder', 'commish'));
