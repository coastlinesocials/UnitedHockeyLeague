-- Guild slash command configuration, leadership-only writes. No arbitrary SQL or executable scripts.
create table public.discord_slash_commands (
 id bigint generated always as identity primary key,
 name text unique not null check(name ~ '^[a-z0-9_-]{1,32}$'),
 description text not null check(char_length(description) between 1 and 100),
 action text not null check(action in ('rosters','stats','ticket','signup','standings','schedule','results','freeagents','profile','rulebook','help','custom')),
 title text not null check(char_length(title) between 1 and 256),
 body text not null default '' check(char_length(body)<=1800),
 color text not null default '#5BB4F0' check(color ~ '^#[0-9a-fA-F]{6}$'),
 link text check(link ~ '^https://unitedhockeyleague[.]net(/[a-zA-Z0-9_./?&=%#-]*)?$'),
 audience text not null default 'everyone' check(audience in ('everyone','players','management','staff')),
 private boolean not null default true,
 enabled boolean not null default true,
 channel_ids text[] not null default '{}',
 argument_required boolean not null default false,
 updated_at timestamptz not null default now(),
 check(action not in ('ticket','signup','profile') or private),
 check(cardinality(channel_ids)<=30)
);
alter table public.discord_slash_commands enable row level security;
revoke all on public.discord_slash_commands from public,anon,authenticated;
grant select,insert,update,delete on public.discord_slash_commands to authenticated;
grant usage,select on sequence public.discord_slash_commands_id_seq to authenticated;
create policy slash_lead_manage on public.discord_slash_commands for all to authenticated using(public.is_lead()) with check(public.is_lead());
create trigger slash_touch before update on public.discord_slash_commands for each row execute function public.touch_updated_at();
create table public.discord_slash_usage (
 command_id bigint primary key references public.discord_slash_commands(id) on delete cascade,
 uses bigint not null default 0, failures bigint not null default 0, last_used timestamptz
);
create table public.discord_slash_sync (
 id boolean primary key default true check(id), synced_at timestamptz, signature text, error text, requested_at timestamptz not null default now()
);
insert into public.discord_slash_sync(id) values(true);
alter table public.discord_slash_usage enable row level security;
alter table public.discord_slash_sync enable row level security;
revoke all on public.discord_slash_usage,public.discord_slash_sync from public,anon,authenticated;
grant select on public.discord_slash_usage,public.discord_slash_sync to authenticated;
create policy slash_usage_lead on public.discord_slash_usage for select to authenticated using(public.is_lead());
create policy slash_sync_lead on public.discord_slash_sync for select to authenticated using(public.is_lead());
create function public.discord_request_slash_sync() returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 update public.discord_slash_sync set requested_at=now() where id;
end $$;
create function public.discord_record_slash_use(p_id bigint,p_failed boolean) returns void language sql security definer set search_path='' as $$
 insert into public.discord_slash_usage(command_id,uses,failures,last_used)
 select id,1,case when p_failed then 1 else 0 end,now() from public.discord_slash_commands where id=p_id
 on conflict(command_id) do update set uses=public.discord_slash_usage.uses+1,failures=public.discord_slash_usage.failures+excluded.failures,last_used=excluded.last_used
$$;
revoke execute on function public.discord_request_slash_sync(),public.discord_record_slash_use(bigint,boolean) from public,anon,authenticated;
grant execute on function public.discord_request_slash_sync() to authenticated;
grant execute on function public.discord_record_slash_use(bigint,boolean) to service_role;
grant all on public.discord_slash_commands,public.discord_slash_usage,public.discord_slash_sync to service_role;
insert into public.discord_slash_commands(name,description,action,title,body,link) values
 ('rosters','View team rosters','rosters','UHL Team Rosters','','https://unitedhockeyleague.net/rosters.html'),
 ('stats','Search current season player statistics','stats','UHL Player Statistics','','https://unitedhockeyleague.net/stats.html'),
 ('ticket','Open private support','ticket','UHL Support','Submit a private ticket to league staff.','https://unitedhockeyleague.net/support.html'),
 ('signup','Register for the season','signup','Season Registration','Sign in to register.','https://unitedhockeyleague.net/account.html'),
 ('standings','View current league standings','standings','UHL Standings','','https://unitedhockeyleague.net/standings.html'),
 ('schedule','View upcoming games','schedule','Upcoming Games','','https://unitedhockeyleague.net/schedule.html'),
 ('results','View recent results','results','Recent Results','','https://unitedhockeyleague.net/schedule.html'),
 ('freeagents','Browse available players','freeagents','UHL Free Agents','','https://unitedhockeyleague.net/freeagents.html'),
 ('profile','Find a UHL player profile','profile','UHL Player Profiles','','https://unitedhockeyleague.net/players.html'),
 ('rulebook','Read the league rules','rulebook','Official UHL Rules','Read the current rulebook.','https://unitedhockeyleague.net/rules.html'),
 ('help','List available commands','help','UHL Bot Commands','',null);
-- Public data is explicitly bounded to published non-test seasons; service role bypasses RLS.
create function public.discord_slash_data(p_action text,p_query text default '',p_season text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare sid text; sn text; q text:=lower(btrim(coalesce(p_query,''))); rows jsonb:='[]'; schedule_ok boolean; n integer;
begin
 select s.id,s.name,s.schedule_published into sid,sn,schedule_ok from public.seasons s
 where not s.is_test and (s.published or (p_action in ('signup','freeagents') and s.signups_open))
 and (p_season is null or s.id=p_season) order by s.created_at desc limit 1;
 if p_action='profile' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (select p.id,public.player_name(p.id) as name,p.primary_pos as pos from public.profiles p where q<>'' and (strpos(lower(coalesce(p.gamertag,'')),q)>0 or strpos(lower(coalesce(p.discord_name,'')),q)>0) order by 2 limit 15)x;
 elsif sid is null then return jsonb_build_object('message','No published season is available.');
 elsif p_action='signup' then
 select count(*) into n from public.signups where season_id=sid and status not in ('withdrawn','declined');
 return jsonb_build_object('season',sn,'message',(select case when signups_open then 'Registration is open.' else 'Registration is closed.' end from public.seasons where id=sid)||' '||n||' players registered.');
 elsif p_action='rosters' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (select t.id,t.name,coalesce((select jsonb_agg(jsonb_build_object('name',public.player_name(r.user_id),'pos',p.primary_pos,'status',r.status) order by p.primary_pos,public.player_name(r.user_id)) from public.roster_spots r join public.profiles p on p.id=r.user_id where r.team_id=t.id),'[]') as players from public.teams t where t.season_id=sid and (q='' or strpos(lower(t.name||' '||t.abbr),q)>0) order by t.name limit 25)x;
 elsif p_action='freeagents' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (select p.id,public.player_name(p.id) as name,p.primary_pos as pos,s.status from public.signups s join public.profiles p on p.id=s.user_id where s.season_id=sid and s.status in ('draft_eligible','bidding_eligible') and (q='' or lower(p.primary_pos)=q or exists(select 1 from unnest(p.secondary_pos) z where lower(z)=q)) and not exists(select 1 from public.bans b where b.user_id=p.id) and not exists(select 1 from public.roster_spots r where r.user_id=p.id and r.season_id=sid) and not exists(select 1 from public.waivers w where w.user_id=p.id and w.season_id=sid and w.status='on') order by 2 limit 30)x;
 elsif p_action in ('stats','standings','schedule','results') and not schedule_ok then return jsonb_build_object('season',sn,'message','The schedule and statistics are not published yet.');
 elsif p_action='stats' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (
 select p.id,public.player_name(p.id) as name,gp.pos='G' as goalie,count(*) as gp,sum(gp.g) as g,sum(gp.a) as a,sum(gp.g+gp.a) as pts,sum(gp.sa) as sa,sum(gp.ga) as ga
 from public.game_players gp join public.games g on g.id=gp.game_id join public.profiles p on p.id=gp.user_id
 where g.season_id=sid and g.kind='regular' and g.status='final' and not g.forfeit and (q='' or strpos(lower(public.player_name(p.id)),q)>0 or strpos(lower(coalesce(p.discord_name,'')),q)>0)
 group by p.id,gp.pos='G' order by sum(gp.g+gp.a) desc,public.player_name(p.id) limit 20)x;
 elsif p_action in ('schedule','results') then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (select g.id,a.name as away,h.name as home,g.starts_at,g.home_score,g.away_score,g.decided from public.games g join public.teams a on a.id=g.away_id join public.teams h on h.id=g.home_id where g.season_id=sid and (g.kind<>'playoff' or exists(select 1 from public.seasons s where s.id=sid and s.playoffs_published)) and ((p_action='schedule' and g.status='scheduled' and g.starts_at>=now()) or (p_action='results' and g.status='final')) and (q='' or strpos(lower(a.name||' '||a.abbr||' '||h.name||' '||h.abbr),q)>0) order by case when p_action='schedule' then g.starts_at end asc,case when p_action='results' then g.starts_at end desc limit 15)x;
 elsif p_action='standings' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into rows from (
 select t.name,t.abbr,count(g.id) as gp,count(*) filter(where v.f>v.a) as w,count(*) filter(where v.f<v.a and g.decided='reg') as l,count(*) filter(where v.f<v.a and g.decided<>'reg') as otl,
 2*count(*) filter(where v.f>v.a)+count(*) filter(where v.f<v.a and g.decided<>'reg') as pts,count(*) filter(where v.f>v.a and g.decided='reg') as rw,coalesce(sum(v.f),0) as gf,coalesce(sum(v.a),0) as ga
 from public.teams t left join public.games g on g.season_id=sid and g.kind='regular' and g.status='final' and (g.home_id=t.id or g.away_id=t.id)
 cross join lateral (select case when g.home_id=t.id then g.home_score else g.away_score end as f,case when g.home_id=t.id then g.away_score else g.home_score end as a) v
 where t.season_id=sid group by t.id having t.active or count(g.id)>0 order by pts desc,rw desc,coalesce(sum(v.f-v.a),0) desc,gf desc,t.name limit 32)x;
 end if;
 return jsonb_build_object('season',sn,'rows',rows);
end $$;
revoke execute on function public.discord_slash_data(text,text,text) from public,anon,authenticated;
grant execute on function public.discord_slash_data(text,text,text) to service_role;
