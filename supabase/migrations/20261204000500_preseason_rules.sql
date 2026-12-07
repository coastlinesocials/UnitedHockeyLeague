-- Preseason rules: preseason games never count toward serving a suspension, and Discord game night and lineup
-- reminders call preseason nights out as preseason. The bidding reminder links to the live Bidding page for live windows.
CREATE OR REPLACE FUNCTION public.suspended_for(uid uuid, gid bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g record; d record; tid bigint; served int;
begin
  select * into g from public.games where id = gid;
  for d in select * from public.discipline where user_id = uid and kind in ('suspension', 'ban') and lifted_at is null and created_at < g.starts_at loop
    if d.kind = 'ban' then return 'Banned from the league'; end if;
    if d.until_date is not null and (g.starts_at at time zone 'America/New_York')::date <= d.until_date then return 'Suspended until ' || to_char(d.until_date, 'Mon DD'); end if;
    if d.games is not null then
      select team_id into tid from public.roster_spots where user_id = uid and season_id = g.season_id;
      select count(*) into served from public.games x where x.season_id = g.season_id and x.status = 'final' and x.kind <> 'preseason' and x.starts_at > d.created_at and x.starts_at < g.starts_at
        and (x.home_id = tid or x.away_id = tid);
      if served < d.games then return 'Suspended: ' || (d.games - served) || ' of ' || d.games || ' games left'; end if;
    end if;
  end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.discord_reminder_candidates()
 RETURNS TABLE(rule_key text, source_key text, event_at timestamp with time zone, title text, body text, page text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with season as (
  select s.*,case when exists(select 1 from pg_catalog.pg_timezone_names z where z.name=s.settings->>'tz') then s.settings->>'tz' else 'America/New_York' end as tz
  from public.seasons s where s.id='s9' and not s.is_test
 ), nights as (
  select (g.starts_at at time zone s.tz)::date as night,min(g.starts_at) as first_game,count(*) as games,count(*) filter(where g.kind='preseason') as pre
  from public.games g join season s on s.id=g.season_id
  where s.schedule_published and g.status='scheduled' and g.starts_at>now() and g.starts_at<now()+interval '8 days'
  group by (g.starts_at at time zone s.tz)::date
 ), first_regular as (
  select min(g.starts_at) as starts_at from public.games g join season s on s.id=g.season_id
  where s.schedule_published and g.kind='regular' and g.status not in ('cancelled','postponed')
 )
 select 'game_night',n.night::text,n.first_game,case when n.pre=n.games then 'UHL Preseason Game Night' else 'UHL Game Night' end,
   case when n.pre=n.games then 'Preseason game night is coming up! **'||n.games||' scheduled preseason games.** Preseason results don''t count toward the regular season standings or stats. Check the official schedule for matchups and game times.'
        when n.pre>0 then 'Game night is coming up! **'||n.games||' scheduled games, '||n.pre||' of them preseason.** Check the official schedule for matchups and game times.'
        else 'Game night is coming up! **'||n.games||' scheduled games.** Check the official schedule for matchups and game times.' end,'schedule.html' from nights n
 union all select 'lineup',n.night::text,n.first_game,case when n.pre=n.games then 'Management Lineup Reminder (Preseason)' else 'Management Lineup Reminder' end,'Management: review your player availability and submit or confirm your lineups before puck drop.'||case when n.pre=n.games then ' These are preseason games.' when n.pre>0 then ' Some of tonight''s games are preseason.' else '' end,'manager.html' from nights n
 union all select 'bid_close',w.id::text,w.closes_at,'Bidding Closing Soon','**'||w.name||'** is scheduled to close soon. Eligible management should review bids before the deadline.',case when w.live then 'bidding.html' else 'freeagents.html' end from public.bid_windows w join season s on s.id=w.season_id where w.status='open' and w.closes_at>now()
 union all select 'registration_close','s9',r.event_at,'Registration Closing Soon','Season 9 registration is scheduled to close soon. Complete your registration and check your player profile.','account.html' from public.discord_reminder_rules r cross join season s where r.key='registration_close' and s.signups_open and r.event_at>now()
 union all select 'draft_start','s9',r.event_at,'UHL Draft Reminder','The Season 9 draft is scheduled to begin soon. Follow the official draft page for selections and updates.','draft.html' from public.discord_reminder_rules r cross join season s where r.key='draft_start' and r.event_at>now() and not exists(select 1 from public.drafts d where d.season_id=s.id and d.status in ('live','done'))
 union all select 'puck_drop','s9',f.starts_at,'Season 9 Puck Drop','The Season 9 regular season is about to get underway. Review the published schedule and get ready for puck drop.','schedule.html' from first_regular f where f.starts_at>now()
$function$;
