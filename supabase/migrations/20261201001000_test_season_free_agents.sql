-- Make the free-agent listing use the same test-season eligibility as the bidding pool.
-- Test seasons do not require signups; do not create fake signups or modify live eligibility.
create or replace function public.free_agents(sid text)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], status text, nights text[], timezone text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.gamertag, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos,
         case when s.status in ('draft_eligible','bidding_eligible') then s.status else 'bidding_eligible' end,
         coalesce(s.nights, '{}'::text[]), p.timezone
  from public.seasons se
  join public.profiles p on true
  left join public.signups s on s.season_id = se.id and s.user_id = p.id
  where se.id = sid
    and (
      (not se.is_test and s.status in ('draft_eligible','bidding_eligible'))
      or (se.is_test and public.season_visible(se.id) and p.gamertag is not null)
    )
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.user_id = p.id and r.season_id = sid)
    and not exists (select 1 from public.waivers w where w.user_id = p.id and w.season_id = sid and w.status = 'on')
  order by p.gamertag
$$;
grant execute on function public.free_agents(text) to anon, authenticated;
