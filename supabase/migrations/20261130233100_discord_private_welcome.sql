-- Welcome messages are private DMs only. Never fall back to a public channel.
-- Require explicit activation of the new delivery mode.
update public.discord_automation_settings set welcome_enabled=false,welcome_channel=null,updated_at=now() where id;
update public.discord_message_jobs set status='cancelled',finished_at=now(),result='Public welcome retired' where status='pending' and (welcome_key is not null or presentation->>'welcome_test'='true');

create or replace function public.discord_save_welcome(p_enabled boolean,p_channel text,p_title text,p_body text,p_style jsonb,p_origin text) returns void
language plpgsql security definer set search_path='' as $welcome_save$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_channel is not null then raise exception 'Welcome messages are private DMs only. Refresh the website.'; end if;
 perform public.discord_check_style(p_style);
 if p_title is null or char_length(p_title) not between 1 and 240 or p_body is null or char_length(p_body) not between 1 and 3000 then raise exception 'Invalid welcome content'; end if;
 if p_origin is null or char_length(p_origin)>255 or p_origin !~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$' then raise exception 'Use the live HTTPS website'; end if;
 if p_enabled and not exists(select 1 from public.discord_bot_state where id and heartbeat>now()-interval '3 minutes' and not dry_run and member_intent) then raise exception 'Enable Server Members Intent and restart the bot first'; end if;
 update public.discord_automation_settings set welcome_enabled=p_enabled,welcome_channel=null,welcome_title=p_title,welcome_body=p_body,welcome_style=p_style,dm_site_origin=p_origin,updated_at=now() where id;
 if not p_enabled then
 update public.discord_league_events set status='cancelled',finished_at=now(),result='Welcome disabled' where kind='dm' and status='pending' and presentation->>'type'='welcome' and coalesce(presentation->>'preview','false')<>'true';
 end if;
end $welcome_save$;

create or replace function public.discord_enqueue_welcome(p_member text,p_joined text) returns void
language plpgsql security definer set search_path='' as $welcome_enqueue$
declare s public.discord_automation_settings;
begin
 if p_member is null or p_member !~ '^[0-9]{15,20}$' or p_joined is null or char_length(p_joined)>40 then return; end if;
 select * into s from public.discord_automation_settings where id and welcome_enabled;
 if not found or s.dm_site_origin is null then return; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and member_intent and heartbeat>now()-interval '3 minutes') then return; end if;
 if not exists(select 1 from public.seasons where id='s9' and not is_test) then return; end if;
 insert into public.discord_league_events(kind,season_id,recipient,title,body,presentation,dedupe_key)
 values('dm','s9',p_member,s.welcome_title,s.welcome_body,jsonb_build_object('type','welcome','custom',s.welcome_style,'origin',s.dm_site_origin),'welcome:'||p_member||':'||p_joined)
 on conflict(dedupe_key) where dedupe_key is not null do nothing;
end $welcome_enqueue$;

create or replace function public.discord_preview_welcome(p_title text,p_body text,p_style jsonb,p_origin text) returns bigint
language plpgsql security definer set search_path='' as $welcome_preview$
declare did text; jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 if p_title is null or char_length(p_title) not between 1 and 240 or p_body is null or char_length(p_body) not between 1 and 3000 then raise exception 'Invalid welcome content'; end if;
 if p_origin is null or char_length(p_origin)>255 or p_origin !~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$' then raise exception 'Use the live HTTPS website'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 select discord_id into did from public.profiles where id=auth.uid();
 if did is null or did !~ '^[0-9]{15,20}$' then raise exception 'Your Discord account is not linked'; end if;
 if exists(select 1 from public.discord_league_events where recipient=did and presentation->>'type'='welcome' and presentation->>'preview'='true' and created_at>now()-interval '30 seconds') then raise exception 'A welcome test was recently requested'; end if;
 insert into public.discord_league_events(kind,season_id,recipient,title,body,presentation)
 values('dm','s9',did,'[TEST] '||p_title,p_body,jsonb_build_object('type','welcome','preview',true,'custom',p_style,'origin',p_origin)) returning id into jid;
 return jid;
end $welcome_preview$;

create or replace function public.discord_claim_event()
returns setof public.discord_league_events language sql security definer set search_path='' as $welcome_claim$
 update public.discord_league_events set status='processing'
 where id=(select e.id from public.discord_league_events e join public.discord_automation_settings a on a.id join public.seasons z on z.id=e.season_id
 where e.status='pending' and not z.is_test and z.id='s9' and e.created_at>now()-interval '1 day'
 and ((e.kind='dm' and (
  (e.presentation->>'type'='welcome' and e.created_at>now()-interval '10 minutes' and (e.presentation->>'preview'='true' or a.welcome_enabled))
  or (coalesce(e.presentation->>'type','')<>'welcome' and (e.presentation->>'preview'='true' or (a.player_dms and (e.presentation->>'type' is null or e.presentation->>'type'=any(a.dm_types)))))
 )) or (e.kind='transaction' and a.transaction_posts and coalesce(e.presentation->>'transaction_type',public.discord_transaction_type(e.presentation->>'type',e.body))=any(a.transaction_types)))
 order by e.id limit 1 for update of e skip locked) returning *;
$welcome_claim$;
