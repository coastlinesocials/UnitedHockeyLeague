-- Views on news and media posts, for staff.
-- A view = a post that was on screen for a few seconds on the News page (or opened by its direct link).
-- Each browser counts once per post; a signed in member counts once per post across all their browsers.
-- Nobody can read or write the table directly: the page calls post_view(), staff read post_view_stats().
create table public.post_views (
  post_id    bigint not null references public.posts (id) on delete cascade,
  viewer     text not null,
  user_id    uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (post_id, viewer)
);
create index post_views_user on public.post_views (post_id, user_id) where user_id is not null;
alter table public.post_views enable row level security;
revoke all on public.post_views from public, anon, authenticated;

create or replace function public.post_view(p_post bigint, p_viewer text) returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := auth.uid();
begin
  if p_viewer is null or p_viewer !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
  if not exists (select 1 from public.posts where id = p_post and published) then return; end if;
  if me is not null and exists (select 1 from public.post_views where post_id = p_post and user_id = me) then return; end if;
  insert into public.post_views (post_id, viewer, user_id) values (p_post, p_viewer, me) on conflict do nothing;
end $$;

create or replace function public.post_view_stats() returns table (post_id bigint, total bigint, members bigint, last7 bigint)
language sql stable security definer set search_path = ''
as $$
  select v.post_id, count(*), count(v.user_id), count(*) filter (where v.created_at > now() - interval '7 days')
    from public.post_views v
   where coalesce(public.my_staff_role(), '') <> ''
   group by v.post_id
$$;

revoke execute on function public.post_view(bigint, text), public.post_view_stats() from public;
grant execute on function public.post_view(bigint, text) to anon, authenticated;
grant execute on function public.post_view_stats() to authenticated;
