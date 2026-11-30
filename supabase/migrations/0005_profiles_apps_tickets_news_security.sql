-- UHL database, part 5: fuller profiles, applications, support tickets, news, and login security checks

-- ---------------------------------------------------------------
-- Profile extras
-- ---------------------------------------------------------------
alter table public.profiles
  add column shoots   text check (shoots in ('L', 'R')),
  add column jersey   smallint check (jersey between 0 and 99),
  add column country  text check (char_length(country) <= 40),
  add column bio      text check (char_length(bio) <= 300),
  add column ea_id    text check (char_length(ea_id) <= 40),
  add column twitch   text check (char_length(twitch) <= 40);
grant update (shoots, jersey, country, bio, ea_id, twitch) on public.profiles to authenticated;

-- Past gamertags, so staff can follow name changes
create table public.profile_names (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  gamertag    text not null,
  changed_at  timestamptz not null default now()
);
create function public.track_gamertag()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.gamertag is not null and new.gamertag is distinct from old.gamertag then
    insert into public.profile_names (user_id, gamertag) values (old.id, old.gamertag);
  end if;
  return new;
end $$;
create trigger profiles_track_gamertag after update on public.profiles
  for each row execute function public.track_gamertag();
grant select on public.profile_names to authenticated;
alter table public.profile_names enable row level security;
create policy "See your own past names, staff see all" on public.profile_names for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() is not null);

-- ---------------------------------------------------------------
-- Applications (management and staff), one form per season and type
-- ---------------------------------------------------------------
create table public.app_forms (
  id           text primary key,                  -- e.g. 's9-mgmt'
  name         text not null,                     -- e.g. 'Season 9 Management'
  kind         text not null check (kind in ('management', 'staff', 'other')),
  intro        text check (char_length(intro) <= 1000),
  questions    jsonb not null default '[]',       -- [{id, label, type: short|long|choice|check, options: [], required}]
  is_open      boolean not null default false,
  created_at   timestamptz not null default now()
);
create table public.applications (
  id          bigint generated always as identity primary key,
  form_id     text not null references public.app_forms (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  answers     jsonb not null default '{}',
  status      text not null default 'new' check (status in ('new', 'reviewing', 'interview', 'accepted', 'declined', 'withdrawn')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (form_id, user_id)
);
create table public.application_notes (
  id              bigint generated always as identity primary key,
  application_id  bigint not null references public.applications (id) on delete cascade,
  author          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);
create trigger applications_touch before update on public.applications
  for each row execute function public.touch_updated_at();

create function public.guard_application()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare is_lead boolean := coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish');
begin
  if new.user_id is distinct from old.user_id or new.form_id is distinct from old.form_id then
    raise exception 'An application cannot be moved';
  end if;
  if new.status is distinct from old.status and not is_lead
     and not (old.user_id = (select auth.uid()) and new.status = 'withdrawn') then
    raise exception 'Only league leadership can change an application status';
  end if;
  if new.answers is distinct from old.answers and not (old.user_id = (select auth.uid()) and old.status = 'new') then
    raise exception 'Answers can only be edited before staff start reviewing';
  end if;
  return new;
end $$;
create trigger applications_guard before update on public.applications
  for each row execute function public.guard_application();

grant select on public.app_forms to anon, authenticated;
grant insert, update, delete on public.app_forms to authenticated;
grant select, insert on public.applications to authenticated;
grant update (answers, status) on public.applications to authenticated;
grant select, insert, delete on public.application_notes to authenticated;

alter table public.app_forms enable row level security;
alter table public.applications enable row level security;
alter table public.application_notes enable row level security;

create policy "Open forms are public, staff see all" on public.app_forms for select to anon, authenticated
  using (is_open or public.my_staff_role() is not null);
create policy "Leadership adds forms" on public.app_forms for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Leadership edits forms" on public.app_forms for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Leadership deletes forms" on public.app_forms for delete to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish'));

create policy "See your own applications, leadership sees all" on public.applications for select to authenticated
  using (user_id = (select auth.uid()) or public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Apply to an open form" on public.applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new'
              and exists (select 1 from public.app_forms f where f.id = form_id and f.is_open));
create policy "Edit or withdraw your own application" on public.applications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Leadership reviews applications" on public.applications for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish')) with check (public.my_staff_role() in ('lead', 'founder', 'commish'));

create policy "Leadership reads notes" on public.application_notes for select to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Leadership writes notes" on public.application_notes for insert to authenticated
  with check (author = (select auth.uid()) and public.my_staff_role() in ('lead', 'founder', 'commish'));
create policy "Delete your own notes" on public.application_notes for delete to authenticated
  using (author = (select auth.uid()));

insert into public.app_forms (id, name, kind, intro, questions, is_open) values
('s9-mgmt', 'Season 9 Management', 'management',
 'Want to own or manage a UHL team in Season 9? Tell us about yourself. Staff review every application and reach out on Discord.',
 '[{"id":"role","label":"Which role are you applying for?","type":"check","options":["Owner","General manager","Assistant GM"],"required":true},
   {"id":"exp","label":"Management experience (UHL or other leagues)","type":"long","required":true},
   {"id":"teams","label":"Any teams you would like to run?","type":"short","required":false},
   {"id":"why","label":"Why do you want to manage in the UHL?","type":"long","required":true},
   {"id":"time","label":"How many hours a week can you give the team?","type":"choice","options":["Under 3","3 to 6","6 to 10","10 or more"],"required":true}]', true),
('s9-staff', 'Season 9 Staff', 'staff',
 'Help run the league: game nights, rosters, support, media and more.',
 '[{"id":"area","label":"Which areas interest you?","type":"check","options":["League staff","Media (graphics, streams, podcasts)","Support tickets","Stats and results"],"required":true},
   {"id":"exp","label":"Relevant experience","type":"long","required":true},
   {"id":"time","label":"How many hours a week can you help?","type":"choice","options":["Under 3","3 to 6","6 to 10","10 or more"],"required":true}]', true);

-- ---------------------------------------------------------------
-- Support tickets
-- ---------------------------------------------------------------
create table public.tickets (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  category    text not null check (category in ('account', 'dispute', 'report', 'position', 'question', 'other')),
  subject     text not null check (char_length(subject) between 3 and 120),
  status      text not null default 'open' check (status in ('open', 'waiting', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table public.ticket_messages (
  id          bigint generated always as identity primary key,
  ticket_id   bigint not null references public.tickets (id) on delete cascade,
  author      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  from_staff  boolean not null default false,
  body        text not null check (char_length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create function public.is_support() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.my_staff_role(), '') in ('lead', 'founder', 'commish', 'staff') $$;
grant execute on function public.is_support() to authenticated;

create function public.handle_ticket_message()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.tickets where id = new.ticket_id;
  new.from_staff := (new.author <> owner) and public.is_support();
  -- a staff reply waits on the player; a player reply puts it back in the staff queue
  update public.tickets set updated_at = now(),
    status = case when new.from_staff then 'waiting' else 'open' end
    where id = new.ticket_id;
  return new;
end $$;
create trigger ticket_messages_handle before insert on public.ticket_messages
  for each row execute function public.handle_ticket_message();

create function public.guard_ticket()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then raise exception 'A ticket cannot be moved'; end if;
  if (new.subject is distinct from old.subject or new.category is distinct from old.category) and not public.is_support() then
    raise exception 'Ticket details can only be changed by staff';
  end if;
  return new;
end $$;
create trigger tickets_guard before update on public.tickets
  for each row execute function public.guard_ticket();
create trigger tickets_touch before update on public.tickets
  for each row execute function public.touch_updated_at();

grant select, insert on public.tickets to authenticated;
grant update (status, category, subject) on public.tickets to authenticated;
grant select, insert on public.ticket_messages to authenticated;

alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;

create policy "See your own tickets, staff see all" on public.tickets for select to authenticated
  using (user_id = (select auth.uid()) or public.is_support());
create policy "Open a ticket" on public.tickets for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'open');
create policy "Close or reopen your own ticket" on public.tickets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Staff manage tickets" on public.tickets for update to authenticated
  using (public.is_support()) with check (public.is_support());

create policy "See messages on your tickets" on public.ticket_messages for select to authenticated
  using (public.is_support() or exists (select 1 from public.tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));
create policy "Reply on your tickets" on public.ticket_messages for insert to authenticated
  with check (author = (select auth.uid()) and (public.is_support()
    or exists (select 1 from public.tickets t where t.id = ticket_id and t.user_id = (select auth.uid()))));

-- ---------------------------------------------------------------
-- News and media posts
-- ---------------------------------------------------------------
create table public.posts (
  id          bigint generated always as identity primary key,
  kind        text not null default 'news' check (kind in ('news', 'media')),
  title       text not null check (char_length(title) between 3 and 140),
  body        text not null default '' check (char_length(body) <= 8000),
  link        text check (char_length(link) <= 400),
  published   boolean not null default true,
  pinned      boolean not null default false,
  author      uuid not null default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
grant select on public.posts to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;
alter table public.posts enable row level security;
create policy "Published posts are public" on public.posts for select to anon, authenticated
  using (published or public.my_staff_role() is not null);
create policy "Leadership and Media post" on public.posts for insert to authenticated
  with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'media'));
create policy "Leadership and Media edit posts" on public.posts for update to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'media')) with check (public.my_staff_role() in ('lead', 'founder', 'commish', 'media'));
create policy "Leadership and Media delete posts" on public.posts for delete to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish', 'media'));

-- ---------------------------------------------------------------
-- Login security: which addresses each account signs in from
-- ---------------------------------------------------------------
create table public.account_seen (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  ip          text not null,
  user_agent  text,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  hits        integer not null default 1,
  primary key (user_id, ip)
);
grant select on public.account_seen to authenticated;
alter table public.account_seen enable row level security;
create policy "Leadership reviews security" on public.account_seen for select to authenticated
  using (public.my_staff_role() in ('lead', 'founder', 'commish'));

-- Called by the site after login. Reads the visitor's address from the request, so it can't be faked from the page.
create function public.log_seen()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  addr text := coalesce(h ->> 'cf-connecting-ip', split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1), h ->> 'x-real-ip');
begin
  if (select auth.uid()) is null or coalesce(trim(addr), '') = '' then return; end if;
  insert into public.account_seen (user_id, ip, user_agent) values ((select auth.uid()), trim(addr), left(h ->> 'user-agent', 300))
  on conflict (user_id, ip) do update set last_seen = now(), hits = public.account_seen.hits + 1, user_agent = excluded.user_agent;
end $$;
revoke execute on function public.log_seen() from public, anon;
grant execute on function public.log_seen() to authenticated;
