-- PCL Tier 1 champions confirmed by the league (the source sheets never recorded the final results).
update public.plg_historical_seasons set archive = jsonb_set(archive, '{tiers,0,champion}', '"Resilience"')
where season_number = 1 and archive->'tiers'->0->>'tier' = '1';
update public.plg_historical_seasons set archive = jsonb_set(archive, '{tiers,0,champion}', '"Wildman Hockey"')
where season_number = 2 and archive->'tiers'->0->>'tier' = '1';
update public.plg_historical_seasons set archive = jsonb_set(archive, '{tiers,0,champion}', '"Ice Breakers"')
where season_number = 3 and archive->'tiers'->0->>'tier' = '1';
