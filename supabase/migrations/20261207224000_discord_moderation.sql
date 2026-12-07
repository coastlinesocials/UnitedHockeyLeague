-- Discord moderation is separate from league eligibility and disabled by default.
-- Existing date-only mutes and pre-activation league bans are not backfilled.
alter table public.discipline add column discord_mute_until timestamptz;
alter table public.discord_automation_settings
  add column moderation_mutes boolean not null default false,
  add column moderation_bans boolean not null default false,
  add column moderation_bans_since timestamptz,
  add column moderation_preview_request timestamptz,
  add column moderation_preview_by uuid references public.profiles(id) on delete set null;
alter table public.discord_bot_state
  add column moderation_capability_at timestamptz,
  add column moderation_timeout_permission boolean not null default false,
  add column moderation_ban_permission boolean not null default false,
  add column moderation_preview jsonb not null default '{}',
  add column moderation_latest jsonb not null default '{}';

-- Record only sanctions this worker attempted to apply. Pending timeout is
-- persisted before the Discord request so interrupted writes can be reconciled.
create table public.discord_moderation_owned (
  discord_id text primary key check(discord_id ~ '^[0-9]{15,20}$'),
  user_id uuid not null,
  mute_until timestamptz,
  mute_pending timestamptz,
  ban_marker text,
  updated_at timestamptz not null default now()
);
create table public.discord_moderation_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  preview boolean not null,
  requested_by uuid,
  result jsonb not null
);
alter table public.discord_moderation_owned enable row level security;
alter table public.discord_moderation_runs enable row level security;
revoke all on public.discord_moderation_owned,public.discord_moderation_runs from public,anon,authenticated;
grant select on public.discord_moderation_runs to authenticated;
grant select,insert,update,delete on public.discord_moderation_owned to service_role;
grant select on public.discord_moderation_runs to service_role;
create policy moderation_runs_lead on public.discord_moderation_runs for select to authenticated using(public.is_lead());

create function public.guard_discord_discipline() returns trigger
language plpgsql security definer set search_path='' as $$
declare mine text:=public.my_staff_role(); theirs text;
  ranks jsonb:='{"lead":0,"founder":1,"commish":2,"staff":3,"media":3}';
begin
 if new.kind not in ('discord_mute','ban') then return new; end if;
 if exists(select 1 from public.test_players t where t.user_id=new.user_id)
 or exists(select 1 from public.seasons s where s.id=new.season_id and s.is_test) then
   raise exception 'Live Discord discipline cannot be issued from test data';
 end if;
 if new.kind='discord_mute' then
   if new.discord_mute_until is null or new.discord_mute_until<=now()
      or new.discord_mute_until>now()+interval '28 days' then
     raise exception 'Discord mute must have a future expiry within 28 days';
   end if;
   if new.user_id=auth.uid() then raise exception 'Cannot mute your own account'; end if;
   select role into theirs from public.staff where user_id=new.user_id;
   if auth.uid() is not null and (coalesce(mine,'') not in ('lead','founder','commish')
      or (theirs is not null and (ranks->>theirs)::int <= (ranks->>mine)::int)) then
     raise exception 'Cannot mute staff at or above your own rank';
   end if;
   if auth.uid() is not null then new.issued_by:=auth.uid(); end if;
   new.until_date:=(new.discord_mute_until at time zone 'America/New_York')::date;
 end if;
 return new;
end $$;
create trigger discipline_discord_guard before insert on public.discipline
 for each row execute function public.guard_discord_discipline();

create function public.discord_save_moderation(p_mutes boolean,p_bans boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_mutes is null or p_bans is null then raise exception 'Invalid moderation settings'; end if;
 if (p_mutes or p_bans) and not exists(select 1 from public.discord_bot_state s where s.id
   and not s.dry_run and s.heartbeat>now()-interval '3 minutes'
   and s.moderation_capability_at>now()-interval '3 minutes'
   and (not p_mutes or s.moderation_timeout_permission)
   and (not p_bans or s.moderation_ban_permission)) then
   raise exception 'Live moderation worker and corresponding Discord permissions required';
 end if;
 update public.discord_automation_settings set moderation_mutes=p_mutes,moderation_bans=p_bans,
   moderation_bans_since=case when p_bans and not moderation_bans then now() else moderation_bans_since end,
   updated_at=now() where id;
end $$;

create function public.discord_request_moderation_preview() returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state where id and moderation_capability_at>now()-interval '3 minutes') then
   raise exception 'Moderation worker unavailable';
 end if;
 update public.discord_automation_settings set moderation_preview_request=now(),moderation_preview_by=auth.uid() where id;
end $$;
create function public.discord_claim_moderation_preview() returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 select moderation_preview_by into actor from public.discord_automation_settings
 where id and moderation_preview_request>now()-interval '10 minutes' for update;
 update public.discord_automation_settings set moderation_preview_request=null,moderation_preview_by=null
 where id and moderation_preview_request is not null;
 return actor;
end $$;

-- Scope to linked real accounts and only moderation candidates or owned state.
-- JSON scalar avoids the PostgREST row limit. Do not expose private reasons.
create function public.discord_moderation_snapshot(p_discord_id text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 with cfg as (select * from public.discord_automation_settings where id),
 real_profiles as (
   select p.id,p.discord_id from public.profiles p
   where p.discord_id ~ '^[0-9]{15,20}$' and not exists(select 1 from public.test_players t where t.user_id=p.id)
 ), mute as (
   select d.user_id,max(d.discord_mute_until) as until_at
   from public.discipline d where d.kind='discord_mute' and d.lifted_at is null and d.discord_mute_until>now()
     and not exists(select 1 from public.seasons s where s.id=d.season_id and s.is_test)
   group by d.user_id
 ), banned as (
   select b.user_id from public.bans b cross join cfg
   where cfg.moderation_bans_since is not null and (b.banned_at>=cfg.moderation_bans_since or exists(select 1 from public.discord_moderation_owned o where o.user_id=b.user_id and o.ban_marker is not null))
     and not exists(select 1 from public.discipline d join public.seasons s on s.id=d.season_id where d.user_id=b.user_id and d.kind='ban' and d.lifted_at is null and s.is_test)
 ), candidates as (
   select p.id as user_id,p.discord_id,m.until_at,(b.user_id is not null) as banned,
     (select count(*) from real_profiles q where q.discord_id=p.discord_id) as identities,
     to_jsonb(o) as owned
   from real_profiles p left join mute m on m.user_id=p.id left join banned b on b.user_id=p.id
   left join public.discord_moderation_owned o on o.discord_id=p.discord_id
   where (p_discord_id is null or p.discord_id=p_discord_id)
     and (m.user_id is not null or b.user_id is not null or o.discord_id is not null)
 )
 select jsonb_build_object('mutes',cfg.moderation_mutes,'bans',cfg.moderation_bans,
   'ban_since',cfg.moderation_bans_since,'members',coalesce((select jsonb_agg(to_jsonb(c) order by c.discord_id,c.user_id) from candidates c),'[]'::jsonb))
 from cfg;
$$;
create function public.discord_finish_moderation_run(p_preview boolean,p_actor uuid,p_result jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_preview is null or p_result is null or jsonb_typeof(p_result)<>'object' then raise exception 'Invalid moderation result'; end if;
 if p_preview then update public.discord_bot_state set moderation_preview=p_result where id;
 else update public.discord_bot_state set moderation_latest=p_result where id; end if;
 if p_preview or coalesce((p_result->>'applied')::int,0)>0 or coalesce((p_result->>'failed')::int,0)>0 or coalesce(p_result->>'error','')<>'' then
   insert into public.discord_moderation_runs(preview,requested_by,result) values(p_preview,p_actor,p_result);
 end if;
 delete from public.discord_moderation_runs where created_at<now()-interval '30 days';
end $$;
revoke execute on function public.guard_discord_discipline(),public.discord_save_moderation(boolean,boolean),public.discord_request_moderation_preview(),public.discord_claim_moderation_preview(),public.discord_moderation_snapshot(text),public.discord_finish_moderation_run(boolean,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.discord_save_moderation(boolean,boolean),public.discord_request_moderation_preview() to authenticated;
grant execute on function public.discord_claim_moderation_preview(),public.discord_moderation_snapshot(text),public.discord_finish_moderation_run(boolean,uuid,jsonb) to service_role;
