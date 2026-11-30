-- Separately opt-in team and management role synchronization.
alter table public.discord_automation_settings add column team_sync boolean not null default false;
alter table public.discord_bot_state add column team_preview jsonb not null default '{}';
create table public.discord_team_roles (
 team_name text primary key,
 player_role text not null unique check(player_role ~ '^[0-9]{15,20}$'),
 management_role text not null unique check(management_role ~ '^[0-9]{15,20}$')
);
insert into public.discord_team_roles values
('Anaheim Ducks','844045105794252801','1364649047243231314'),
('Boston Bruins','844045358173782047','1364649334930411714'),
('Buffalo Sabres','844045476667195434','1364650790907674736'),
('Calgary Flames','844045685309046784','1364663555693088919'),
('Carolina Hurricanes','844045788366766100','1364664047919829042'),
('Chicago Blackhawks','844048539511291924','1218403056874684459'),
('Colorado Avalanche','844045906461458472','1218086347177328650'),
('Columbus Blue Jackets','844053590099492904','1216110702159335524'),
('Dallas Stars','844046047898107914','1180858214640791602'),
('Detroit Red Wings','844046206967873546','1180858604899799170'),
('Edmonton Oilers','844046355193921566','1180858805127491616'),
('Florida Panthers','844046459388690432','1180858978150912101'),
('Los Angeles Kings','844056329331933194','1180859298058866708'),
('Minnesota Wild','844056830719295528','1364653820914958427'),
('Montreal Canadiens','844055603462012989','1364664553148776468'),
('Nashville Predators','844056029440639006','1364664971740581929'),
('New Jersey Devils','844050681693995008','1364668365024788531'),
('New York Islanders','844050845364518942','1364668690444062730'),
('New York Rangers','844051383011246110','1364668999945687080'),
('Ottawa Senators','844050306320302123','1364670725645930696'),
('Philadelphia Flyers','844052281052758057','1364670972602482768'),
('Pittsburgh Penguins','844052124580184064','1180859503953055836'),
('San Jose Sharks','844053953812365343','1218225154874933259'),
('Seattle Kraken','844054329178193921','1180860005273055314'),
('St. Louis Blues','974765115826139186','1180859790289813554'),
('Tampa Bay Lightning','844051863947313184','1180860222558969916'),
('Toronto Maple Leafs','844051639782473728','1183101688974950400'),
('Utah Mammoth','1293717540152807444','1293718304220909639'),
('Vancouver Canucks','844054971358904330','1216113087145578589'),
('Vegas Golden Knights','844054646833152010','1180860487261499444'),
('Washington Capitals','844053122502754344','1219042283043819631'),
('Winnipeg Jets','844052487118913546','1364646924472549390');
alter table public.discord_team_roles enable row level security;
revoke all on public.discord_team_roles from anon,authenticated;
grant select on public.discord_team_roles to authenticated,service_role;
create policy discord_team_roles_lead on public.discord_team_roles for select to authenticated using(public.is_lead());
create function public.discord_set_team_sync(p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_enabled and not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat > now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 update public.discord_automation_settings set team_sync=p_enabled,updated_at=now() where id;
end $$;
create function public.discord_team_snapshot()
returns table(discord_id text,teams text[],management text[],owner boolean,gm boolean,unmapped boolean)
language sql stable security definer set search_path='' as $$
 select p.discord_id,
 array(select distinct t.name from public.teams t where t.season_id='s9' and (exists(select 1 from public.roster_spots r where r.team_id=t.id and r.user_id=p.id) or exists(select 1 from public.team_staff m where m.team_id=t.id and m.user_id=p.id))),
 array(select distinct t.name from public.teams t join public.team_staff m on m.team_id=t.id where t.season_id='s9' and m.user_id=p.id),
 exists(select 1 from public.team_staff m join public.teams t on t.id=m.team_id where t.season_id='s9' and m.user_id=p.id and m.role='owner'),
 exists(select 1 from public.team_staff m join public.teams t on t.id=m.team_id where t.season_id='s9' and m.user_id=p.id and m.role in ('gm','agm')),
 exists(select 1 from public.teams t where t.season_id='s9' and (exists(select 1 from public.roster_spots r where r.team_id=t.id and r.user_id=p.id) or exists(select 1 from public.team_staff m where m.team_id=t.id and m.user_id=p.id)) and not exists(select 1 from public.discord_team_roles d where lower(replace(d.team_name,'.',''))=lower(replace(t.name,'.',''))))
 from public.profiles p where p.discord_id ~ '^[0-9]{15,20}$'
 and exists(select 1 from public.seasons z where z.id='s9' and not z.is_test)
 and (exists(select 1 from public.signups s where s.season_id='s9' and s.user_id=p.id)
 or exists(select 1 from public.roster_spots r where r.season_id='s9' and r.user_id=p.id)
 or exists(select 1 from public.team_staff m join public.teams t on t.id=m.team_id where t.season_id='s9' and m.user_id=p.id))
 order by p.discord_id
$$;
revoke execute on function public.discord_set_team_sync(boolean),public.discord_team_snapshot() from public,anon,authenticated;
grant execute on function public.discord_set_team_sync(boolean) to authenticated;
grant execute on function public.discord_team_snapshot() to service_role;
