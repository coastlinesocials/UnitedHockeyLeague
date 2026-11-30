-- UHL database, part 14: notifications (the bell). Written by the database when something happens to a player.

create table public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc);

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
alter table public.notifications enable row level security;
create policy "Players see their own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "Players mark their own read" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Players clear their own" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

create function public.notify(uid uuid, k text, t text, b text, l text)
returns void language sql security definer set search_path = ''
as $$ insert into public.notifications (user_id, kind, title, body, link) select uid, k, t, b, l where uid is not null $$;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

create function public.season_is_test(sid text) returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select is_test from public.seasons where id = sid), false) $$;

-- Offers: the player hears about a new offer; the staff member who sent it hears the answer
create function public.notify_offer()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; who text; tag text;
begin
  select name, season_id into t from public.teams where id = new.team_id;
  tag := case when public.season_is_test(t.season_id) then 'TEST: ' else '' end;
  if tg_op = 'INSERT' then
    perform public.notify(new.user_id, 'offer', tag || t.name || ' want you as ' || case new.role when 'owner' then 'Owner' when 'gm' then 'General Manager' else 'Assistant GM' end, coalesce(new.note, 'Accept or decline it on My account.'), 'account.html#offers');
  elsif new.status in ('accepted', 'declined') and old.status = 'pending' then
    select coalesce(gamertag, discord_name, 'A player') into who from public.profiles where id = new.user_id;
    perform public.notify(new.sent_by, 'offer', tag || who || ' ' || new.status || ' ' || upper(new.role) || ' of ' || t.name, null, 'admin.html');
  end if;
  return new;
end $$;
create trigger offers_notify after insert or update on public.offers for each row execute function public.notify_offer();

-- Rosters: added, moved, released (not for test seasons)
create function public.notify_roster()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare tn text;
begin
  if public.season_is_test(coalesce(new.season_id, old.season_id)) then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster', 'You''re on the ' || tn, case new.acquired when 'draft' then 'Drafted.' when 'bid' then 'Won in bidding.' when 'trade' then 'Acquired in a trade.' else 'Added to the roster.' end, 'profile.html#' || new.user_id);
  elsif tg_op = 'DELETE' then
    select name into tn from public.teams where id = old.team_id;
    if tn is not null then perform public.notify(old.user_id, 'roster', 'Released by the ' || tn, 'You''re back in the free agent pool.', 'profile.html#' || old.user_id); end if;
  elsif new.team_id <> old.team_id then
    select name into tn from public.teams where id = new.team_id;
    perform public.notify(new.user_id, 'roster', 'You''ve moved to the ' || tn, null, 'profile.html#' || new.user_id);
  end if;
  return coalesce(new, old);
end $$;
create trigger roster_spots_notify after insert or update or delete on public.roster_spots for each row execute function public.notify_roster();

-- Management titles given directly by staff (offers already notify on their own)
create function public.notify_team_staff()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record;
begin
  select name, season_id into t from public.teams where id = new.team_id;
  if t.name is null or public.season_is_test(t.season_id) then return new; end if;
  if exists (select 1 from public.offers where team_id = new.team_id and user_id = new.user_id and (status = 'pending' or (status = 'accepted' and responded_at > now() - interval '1 minute'))) then return new; end if;
  perform public.notify(new.user_id, 'management', 'You''re now ' || upper(new.role) || ' of the ' || t.name, null, 'profile.html#' || new.user_id);
  return new;
end $$;
create trigger team_staff_notify after insert on public.team_staff for each row execute function public.notify_team_staff();

-- Ticket replies from staff
create function public.notify_ticket()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare tk record;
begin
  if not new.from_staff then return new; end if;
  select user_id, subject into tk from public.tickets where id = new.ticket_id;
  perform public.notify(tk.user_id, 'ticket', 'Staff replied to your ticket', tk.subject, 'support.html#t' || new.ticket_id);
  return new;
end $$;
create trigger ticket_messages_notify after insert on public.ticket_messages for each row execute function public.notify_ticket();

-- Application status changes
create function public.notify_application()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare fname text;
begin
  if new.status = old.status or new.status = 'withdrawn' then return new; end if;
  select name into fname from public.app_forms where id = new.form_id;
  perform public.notify(new.user_id, 'application', 'Your ' || fname || ' application: ' || case new.status when 'reviewing' then 'under review' when 'interview' then 'interview requested' when 'accepted' then 'accepted' when 'declined' then 'not this time' else new.status end, null, 'apply.html');
  return new;
end $$;
create trigger applications_notify after update on public.applications for each row execute function public.notify_application();

-- History claims and position change requests
create function public.notify_claim()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare nm text;
begin
  if new.status = old.status or new.status not in ('approved', 'declined') then return new; end if;
  select name into nm from public.legacy_players where id = new.legacy_id;
  perform public.notify(new.user_id, 'claim', case when new.status = 'approved' then 'Your UHL history is linked: ' || nm else 'Your history claim for ' || nm || ' was declined' end,
    case when new.status = 'declined' then 'Open a ticket if you think that''s a mistake.' end, case when new.status = 'approved' then 'player.html#' || new.legacy_id else 'support.html' end);
  return new;
end $$;
create trigger profile_claims_notify after update on public.profile_claims for each row execute function public.notify_claim();

create function public.notify_position()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = old.status or new.status not in ('approved', 'declined') then return new; end if;
  perform public.notify(new.user_id, 'position', 'Position change ' || new.status, case when new.status = 'approved' then 'You''re now listed at ' || new.primary_pos || '.' end, 'account.html');
  return new;
end $$;
create trigger position_requests_notify after update on public.position_requests for each row execute function public.notify_position();

-- Discipline issued
create function public.notify_discipline()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if public.season_is_test(new.season_id) then return new; end if;
  perform public.notify(new.user_id, 'discipline', 'Discipline: ' || initcap(replace(new.kind, '_', ' ')) ||
    case when new.games is not null then ' (' || new.games || ' games)' else '' end, new.reason, case when new.is_public then 'discipline.html' else 'support.html' end);
  return new;
end $$;
create trigger discipline_notify after insert on public.discipline for each row execute function public.notify_discipline();
