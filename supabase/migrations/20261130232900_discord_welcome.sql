-- New-member onboarding. Off until explicitly configured and member intent verified.
alter table public.discord_bot_state add column if not exists member_intent boolean not null default false;
alter table public.discord_automation_settings add column if not exists welcome_enabled boolean not null default false;
alter table public.discord_automation_settings add column if not exists welcome_channel text;
alter table public.discord_automation_settings add column if not exists welcome_title text not null default 'Welcome to the UHL!';
alter table public.discord_automation_settings add column if not exists welcome_body text not null default E'Welcome to the United Hockey League, a competitive EA SPORTS NHL 6v6 community.\n\n**Getting started**\n1. Visit the official UHL website.\n2. Sign in using your Discord account.\n3. Complete your Season 9 registration.\n4. Review the league rules and important announcements.';
alter table public.discord_automation_settings add column if not exists welcome_style jsonb not null default '{"color":"#3696D8","author":"United Hockey League","footer":"United Hockey League • Season 9","thumbnail":"uhl","timestamp":true}';
alter table public.discord_message_jobs add column if not exists welcome_key text;
create unique index if not exists discord_welcome_once on public.discord_message_jobs(welcome_key) where welcome_key is not null;
create or replace function public.discord_save_welcome(p_enabled boolean,p_channel text,p_title text,p_body text,p_style jsonb,p_origin text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 if p_title is null or char_length(p_title) not between 1 and 240 or p_body is null or char_length(p_body) not between 1 and 3000 then raise exception 'Welcome title or body length invalid'; end if;
 if p_origin is null or char_length(p_origin)>255 or p_origin !~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$' then raise exception 'Use the live HTTPS website'; end if;
 if p_enabled and not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.heartbeat>now()-interval '3 minutes' and not s.dry_run and s.member_intent and c->>'id'=p_channel and c->>'sendable'='true') then raise exception 'Enable Server Members Intent, restart the bot and choose a sendable channel first'; end if;
 update public.discord_automation_settings set welcome_enabled=p_enabled,welcome_channel=p_channel,welcome_title=p_title,welcome_body=p_body,welcome_style=p_style,dm_site_origin=p_origin,updated_at=now() where id;
 if not p_enabled then update public.discord_message_jobs set status='cancelled',finished_at=now(),result='Welcome disabled' where status='pending' and welcome_key is not null; end if;
end $$;
create or replace function public.discord_enqueue_welcome(p_member text,p_joined text) returns void
language plpgsql security definer set search_path='' as $$
declare s public.discord_automation_settings;
begin
 if p_member !~ '^[0-9]{15,20}$' or p_joined is null or char_length(p_joined)>40 then return; end if;
 select * into s from public.discord_automation_settings where id and welcome_enabled;
 if not found or s.welcome_channel is null or s.dm_site_origin is null then return; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and member_intent and heartbeat>now()-interval '3 minutes') then return; end if;
 insert into public.discord_message_jobs(channel_id,title,body,due_at,presentation,welcome_key)
 values(s.welcome_channel,s.welcome_title,s.welcome_body,now(),jsonb_build_object('custom',s.welcome_style,'welcome_member',p_member,'origin',s.dm_site_origin),'welcome:'||p_member||':'||p_joined)
 on conflict(welcome_key) where welcome_key is not null do nothing;
end $$;
create or replace function public.discord_preview_welcome(p_title text,p_body text,p_style jsonb,p_origin text) returns bigint
language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 if p_title is null or char_length(p_title) not between 1 and 240 or p_body is null or char_length(p_body) not between 1 and 3000 then raise exception 'Invalid welcome content'; end if;
 if p_origin is null or char_length(p_origin)>255 or p_origin !~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$' then raise exception 'Use the live HTTPS website'; end if;
 jid:=public.discord_queue_rich_message('1172590527070351401','[TEST] '||p_title,p_body,now(),null,p_style);
 update public.discord_message_jobs set presentation=presentation||jsonb_build_object('welcome_test',true,'origin',p_origin) where id=jid;
 return jid;
end $$;
create or replace function public.discord_signup_dm() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('withdrawn','declined') then return new; end if;
 if tg_op='UPDATE' then
  if old.status not in ('withdrawn','declined') then return new; end if;
 end if;
 perform public.discord_enqueue_player_dm(new.season_id,new.user_id,'registration','Season 9 registration confirmed',E'Thank you for registering for Season 9 of the United Hockey League! Your registration has been received.\n\n**What happens next?**\n• Keep an eye on league announcements.\n• Ensure your player profile is up to date.\n• Watch for information about the draft and team selection process.\n\nCheck My account for your current status.','[]'::jsonb,'account.html','signup:'||new.id);
 return new;
end $$;

revoke execute on function public.discord_save_welcome(boolean,text,text,text,jsonb,text),public.discord_enqueue_welcome(text,text),public.discord_preview_welcome(text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.discord_save_welcome(boolean,text,text,text,jsonb,text),public.discord_preview_welcome(text,text,jsonb,text) to authenticated;
grant execute on function public.discord_enqueue_welcome(text,text) to service_role;
