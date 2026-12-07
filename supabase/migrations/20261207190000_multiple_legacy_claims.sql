-- A historical identity remains a single row with one owner. Existing approval
-- trigger, staff authorization, claim audit and unlink behavior are preserved.
alter table public.legacy_players drop constraint if exists legacy_players_claimed_by_key;
create index if not exists legacy_players_claimed_by_idx
  on public.legacy_players (claimed_by, claimed_at, id)
  where claimed_by is not null;

-- Oldest approved link is the stable canonical career while it stays linked.
-- Only public historical IDs are exposed; no private account data is added.
create or replace function public.legacy_career_groups()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(g.ids) order by g.ids[1]), '[]'::jsonb)
  from (
    select array_agg(id order by claimed_at asc nulls last, id asc) as ids
    from public.legacy_players
    where claimed_by is not null
    group by claimed_by
    having count(*) > 1
  ) g;
$$;
revoke all on function public.legacy_career_groups() from public;
grant execute on function public.legacy_career_groups() to anon, authenticated;
