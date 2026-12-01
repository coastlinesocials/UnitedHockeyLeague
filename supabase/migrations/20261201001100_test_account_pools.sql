-- Include incomplete registered accounts in the isolated test player pools.
create or replace function public.free_agents(sid text)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], status text, nights text[], timezone text)
language sql stable security definer set search_path = ''
as $$
  select p.id, case when se.is_test then coalesce(nullif(p.gamertag,''), nullif(p.discord_name,''), 'Account ' || left(p.id::text,8)) else p.gamertag end, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos,
         case when s.status in ('draft_eligible','bidding_eligible') then s.status else 'bidding_eligible' end,
         coalesce(s.nights, '{}'::text[]), p.timezone
  from public.seasons se
  join public.profiles p on true
  left join public.signups s on s.season_id = se.id and s.user_id = p.id
  where se.id = sid
    and (
      (not se.is_test and s.status in ('draft_eligible','bidding_eligible'))
      or (se.is_test and public.season_visible(se.id))
    )
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.user_id = p.id and r.season_id = sid)
    and not exists (select 1 from public.waivers w where w.user_id = p.id and w.season_id = sid and w.status = 'on')
  order by p.gamertag
$$;
grant execute on function public.free_agents(text) to anon, authenticated;

create or replace function public.draft_pool(did bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, case when se.is_test then coalesce(nullif(p.gamertag,''), nullif(p.discord_name,''), 'Account ' || left(p.id::text,8)) else p.gamertag end, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.drafts d
  join public.seasons se on se.id = d.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = d.season_id and s.user_id = p.id
  where d.id = did and public.season_visible(d.season_id)
    and (s.status = 'draft_eligible' or (se.is_test))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = d.season_id and r.user_id = p.id)
  order by case when se.is_test then coalesce(p.gamertag,p.discord_name,p.id::text) else p.gamertag end, p.id limit 500
$$;

create or replace function public.bid_pool(wid bigint)
returns table (user_id uuid, gamertag text, avatar_url text, platform text, primary_pos text, secondary_pos text[], nights text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, case when se.is_test then coalesce(nullif(p.gamertag,''), nullif(p.discord_name,''), 'Account ' || left(p.id::text,8)) else p.gamertag end, p.avatar_url, p.platform, p.primary_pos, p.secondary_pos, case when se.is_test then coalesce(s.nights, '{}'::text[]) else s.nights end
  from public.bid_windows w
  join public.seasons se on se.id = w.season_id
  join public.profiles p on true
  left join public.signups s on s.season_id = w.season_id and s.user_id = p.id
  where w.id = wid and public.season_visible(w.season_id)
    and (s.status = 'bidding_eligible' or (se.is_test))
    and not exists (select 1 from public.bans b where b.user_id = p.id)
    and not exists (select 1 from public.roster_spots r where r.season_id = w.season_id and r.user_id = p.id)
  order by case when se.is_test then coalesce(p.gamertag,p.discord_name,p.id::text) else p.gamertag end, p.id limit 500
$$;
