-- Season 9 source-driven reminders, disabled by default. No past-due backfill.
create table public.discord_reminder_rules (
 key text primary key check(key in ('game_night','lineup','bid_close','registration_close','draft_start','puck_drop')),
 enabled boolean not null default false,
 channel_id text check(channel_id ~ '^[0-9]{15,20}$'),
 lead_minutes integer not null default 60 check(lead_minutes between 5 and 10080),
 event_at timestamptz,
 enabled_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
insert into public.discord_reminder_rules(key,lead_minutes) values ('game_night',60),('lineup',180),('bid_close',60),('registration_close',1440),('draft_start',60),('puck_drop',1440);
alter table public.discord_reminder_rules enable row level security;
revoke all on public.discord_reminder_rules from anon,authenticated;
grant select on public.discord_reminder_rules to authenticated,service_role;
create policy discord_reminder_rules_lead on public.discord_reminder_rules for select to authenticated using(public.is_lead());
alter table public.discord_message_jobs add column reminder_key text;
create unique index discord_reminder_once on public.discord_message_jobs(reminder_key) where reminder_key is not null;
create function public.discord_save_reminder(p_key text,p_enabled boolean,p_channel text,p_lead integer,p_event timestamptz)
returns void language plpgsql security definer set search_path='' as $save_reminder$
declare r public.discord_reminder_rules;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 select * into r from public.discord_reminder_rules where key=p_key for update;
 if not found or p_enabled is null or p_lead is null or p_lead not between 5 and 10080 then raise exception 'Invalid reminder settings'; end if;
 if p_enabled and not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.id and not s.dry_run and s.heartbeat>now()-interval '3 minutes' and c->>'id'=p_channel and c->>'sendable'='true') then raise exception 'Select a sendable channel and start the live bot'; end if;
 if p_key in ('registration_close','draft_start') then
  if p_enabled and (p_event is null or p_event<=now() or p_event>now()+interval '1 year') then raise exception 'Enter a future event date and time'; end if;
 else p_event:=null; end if;
 if r.enabled is distinct from p_enabled or r.channel_id is distinct from p_channel or r.lead_minutes is distinct from p_lead or r.event_at is distinct from p_event then
  update public.discord_message_jobs set status='cancelled',finished_at=now(),result='Reminder configuration changed' where status='pending' and presentation->>'reminder_rule'=p_key;
  update public.discord_reminder_rules set enabled=p_enabled,channel_id=p_channel,lead_minutes=p_lead,event_at=p_event,enabled_at=now(),updated_at=now() where key=p_key;
 end if;
end $save_reminder$;
-- Source times are real instants. Game nights group by league-local calendar date.
create function public.discord_reminder_candidates() returns table(rule_key text,source_key text,event_at timestamptz,title text,body text,page text)
language sql stable security definer set search_path='' as $reminder_candidates$
 with season as (
  select s.*,case when exists(select 1 from pg_catalog.pg_timezone_names z where z.name=s.settings->>'tz') then s.settings->>'tz' else 'America/New_York' end as tz
  from public.seasons s where s.id='s9' and not s.is_test
 ), nights as (
  select (g.starts_at at time zone s.tz)::date as night,min(g.starts_at) as first_game,count(*) as games
  from public.games g join season s on s.id=g.season_id
  where s.schedule_published and g.status='scheduled' and g.starts_at>now() and g.starts_at<now()+interval '8 days'
  group by (g.starts_at at time zone s.tz)::date
 ), first_regular as (
  select min(g.starts_at) as starts_at from public.games g join season s on s.id=g.season_id
  where s.schedule_published and g.kind='regular' and g.status not in ('cancelled','postponed')
 )
 select 'game_night',n.night::text,n.first_game,'UHL Game Night','Game night is coming up! **'||n.games||' scheduled games.** Check the official schedule for matchups and game times.','schedule.html' from nights n
 union all select 'lineup',n.night::text,n.first_game,'Management Lineup Reminder','Management: review your player availability and submit or confirm your lineups before puck drop.','manager.html' from nights n
 union all select 'bid_close',w.id::text,w.closes_at,'Bidding Closing Soon','**'||w.name||'** is scheduled to close soon. Eligible management should review bids before the deadline.','freeagents.html' from public.bid_windows w join season s on s.id=w.season_id where w.status='open' and w.closes_at>now()
 union all select 'registration_close','s9',r.event_at,'Registration Closing Soon','Season 9 registration is scheduled to close soon. Complete your registration and check your player profile.','account.html' from public.discord_reminder_rules r cross join season s where r.key='registration_close' and s.signups_open and r.event_at>now()
 union all select 'draft_start','s9',r.event_at,'UHL Draft Reminder','The Season 9 draft is scheduled to begin soon. Follow the official draft page for selections and updates.','draft.html' from public.discord_reminder_rules r cross join season s where r.key='draft_start' and r.event_at>now() and not exists(select 1 from public.drafts d where d.season_id=s.id and d.status in ('live','done'))
 union all select 'puck_drop','s9',f.starts_at,'Season 9 Puck Drop','The Season 9 regular season is about to get underway. Review the published schedule and get ready for puck drop.','schedule.html' from first_regular f where f.starts_at>now()
$reminder_candidates$;
create function public.discord_generate_reminders() returns integer language plpgsql security definer set search_path='' as $generate_reminders$
declare n integer; origin text;
begin
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then return 0; end if;
 select dm_site_origin into origin from public.discord_automation_settings where id;
 insert into public.discord_message_jobs(channel_id,title,body,due_at,presentation,reminder_key)
 select r.channel_id,c.title,c.body||E'\n\n**Event time:** <t:'||floor(extract(epoch from c.event_at))::bigint||':F> (<t:'||floor(extract(epoch from c.event_at))::bigint||':R>)'||case when origin ~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$' then E'\n\n[Open UHL website]('||origin||'/'||c.page||')' else '' end,
 now(),jsonb_build_object('custom',jsonb_build_object('color','#3696D8','author','UNITED HOCKEY LEAGUE • SEASON 9','footer','Official League Reminder','thumbnail','uhl','timestamp',true),'reminder_rule',r.key,'source_key',c.source_key,'event_at',c.event_at,'lead_minutes',r.lead_minutes),
 r.key||':'||c.source_key||':'||floor(extract(epoch from c.event_at))::bigint
 from public.discord_reminder_candidates() c join public.discord_reminder_rules r on r.key=c.rule_key
 where r.enabled and r.channel_id is not null and c.event_at-make_interval(mins=>r.lead_minutes) between greatest(r.enabled_at,now()-interval '15 minutes') and now()
 and exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) ch where s.id and ch->>'id'=r.channel_id and ch->>'sendable'='true')
 on conflict(reminder_key) where reminder_key is not null do update
 set channel_id=excluded.channel_id,title=excluded.title,body=excluded.body,due_at=excluded.due_at,presentation=excluded.presentation,status='pending',created_at=now(),finished_at=null,claimed_at=null,result=null
 where public.discord_message_jobs.status='cancelled' and public.discord_message_jobs.result='Reminder configuration changed';
 get diagnostics n=row_count;return n;
end $generate_reminders$;
create function public.discord_validate_reminder(p_id bigint) returns boolean language sql stable security definer set search_path='' as $validate_reminder$
 select exists(select 1 from public.discord_message_jobs j join public.discord_reminder_rules r on r.key=j.presentation->>'reminder_rule'
 join public.discord_reminder_candidates() c on c.rule_key=r.key and c.source_key=j.presentation->>'source_key'
 where j.id=p_id and j.status='processing' and r.enabled and j.channel_id=r.channel_id and c.event_at=(j.presentation->>'event_at')::timestamptz and r.lead_minutes=(j.presentation->>'lead_minutes')::integer and j.created_at>now()-interval '15 minutes')
$validate_reminder$;
create function public.discord_preview_reminders() returns table(rule_key text,source_key text,event_at timestamptz,send_at timestamptz,title text,enabled boolean)
language sql stable security definer set search_path='' as $preview_reminders$
 select c.rule_key,c.source_key,c.event_at,c.event_at-make_interval(mins=>r.lead_minutes),c.title,r.enabled
 from public.discord_reminder_candidates() c join public.discord_reminder_rules r on r.key=c.rule_key
 where public.is_lead() order by c.event_at,r.key limit 50
$preview_reminders$;
revoke execute on function public.discord_save_reminder(text,boolean,text,integer,timestamptz),public.discord_reminder_candidates(),public.discord_generate_reminders(),public.discord_validate_reminder(bigint),public.discord_preview_reminders() from public,anon,authenticated;
grant execute on function public.discord_save_reminder(text,boolean,text,integer,timestamptz),public.discord_preview_reminders() to authenticated;
grant execute on function public.discord_generate_reminders(),public.discord_validate_reminder(bigint) to service_role;
