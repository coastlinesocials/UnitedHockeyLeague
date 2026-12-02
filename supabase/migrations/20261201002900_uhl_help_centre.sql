-- Editable Help Centre tutorials, independent of league transactions.
create table public.uhl_tutorials (
 id bigint generated always as identity primary key,
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug)<=100),
 title text not null check(char_length(trim(title)) between 1 and 140),
 category text not null check(category in ('players','management','game-night','pro-league','rules','support')),
 summary text not null default '' check(char_length(summary)<=500),
 body text not null default '' check(char_length(body)<=30000),
 video_url text check(video_url is null or (video_url ~* '^https?://' and char_length(video_url)<=2048)),
 image_url text check(image_url is null or (image_url ~* '^https?://' and char_length(image_url)<=2048)),
 resource_url text check(resource_url is null or (resource_url ~ '^https?://' or resource_url ~ '^[a-zA-Z0-9_-]+\.html([?#].*)?$') and char_length(resource_url)<=2048),
 resource_label text not null default 'Open related tool' check(char_length(resource_label)<=80),
 featured boolean not null default false,
 published boolean not null default false,
 sort_order integer not null default 100,
 author uuid default auth.uid() references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(not published or length(trim(body))>0 or video_url is not null or image_url is not null)
);
alter table public.uhl_tutorials enable row level security;
grant select on public.uhl_tutorials to anon,authenticated;
grant insert,update,delete on public.uhl_tutorials to authenticated;
grant usage,select on sequence public.uhl_tutorials_id_seq to authenticated;
create policy "Published tutorials visible to everyone" on public.uhl_tutorials for select to anon,authenticated using(published or public.my_staff_role() in ('lead','founder','commish','media'));
create policy "Tutorial editors insert" on public.uhl_tutorials for insert to authenticated with check(public.my_staff_role() in ('lead','founder','commish','media'));
create policy "Tutorial editors update" on public.uhl_tutorials for update to authenticated using(public.my_staff_role() in ('lead','founder','commish','media')) with check(public.my_staff_role() in ('lead','founder','commish','media'));
create policy "Tutorial editors delete" on public.uhl_tutorials for delete to authenticated using(public.my_staff_role() in ('lead','founder','commish','media'));
create function public.uhl_tutorial_timestamp() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=now();return new;end $$;
create trigger uhl_tutorial_updated before update on public.uhl_tutorials for each row execute function public.uhl_tutorial_timestamp();
-- Seed editable drafts, not public guides for untested workflows.
insert into public.uhl_tutorials(slug,title,category,summary,resource_url,sort_order) values
 ('getting-started','Getting started in the UHL','players','Create an account and sign up for a season.','account.html',10),
 ('weekly-availability','Setting your weekly availability','players','Tell management when and where you can play.','lineups.html',20),
 ('claim-history','Claim your historical stats','players','Link historical player records to your account.','account.html',30),
 ('manager-hub','Manager Hub overview','management','Find the tools you need to manage your team.','manager.html',10),
 ('roster-compliance','Roster and salary cap compliance','management','Understand active roster limits and cap space.','manager.html#roster',20),
 ('bidding','Bidding and contracts','management','Understand bid commitments and contract rules.','manager.html#bids',30),
 ('trades','Submitting and processing trades','management','Understand approvals and transaction windows.','manager.html#trades',40),
 ('waivers','Regular and conditional waivers','management','Understand claims and roster deadlines.','manager.html#waivers',50),
 ('injured-reserve','Injured reserve and temporary callups','management','Submit IR requests and manage temporary replacements.','manager.html#roster',60),
 ('lineup-scheduling','Scheduling lineups and weekly game limits','management','Plan lineups and review player usage.','manager.html#lineups',70),
 ('game-reporting','Reporting a game result','game-night','Submit a score and player box score.','manager.html#games',10),
 ('pro-league-registration','Pro League registration and rosters','pro-league','Register and manage your Pro League team.','proleague.html',10),
 ('support-tickets','Getting help from staff','support','Submit a support ticket or game dispute.','support.html',10);
