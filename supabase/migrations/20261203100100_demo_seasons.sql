-- Staff-only fictional demonstration environments. No references to or writes into live participants,
-- auth.users, profiles, seasons, plg_events, Discord jobs, rankings or payment tables.
create table public.uhl_demo_seasons (
 id bigint generated always as identity primary key,
 league text not null check(league in ('sixes','plg')),
 name text not null check(char_length(trim(name)) between 3 and 80),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 data jsonb not null
);
alter table public.uhl_demo_seasons enable row level security;
revoke all on public.uhl_demo_seasons from public,anon,authenticated;

create function public.uhl_demo_allowed(p_league text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (coalesce(public.is_lead(),false) or (p_league='plg' and coalesce(public.plg_lead(),false)))
$$;

-- A synthetic game box: select six players per team, one per position, when possible.
-- Player identifiers here are local integers, not account UUIDs.
create function public.uhl_demo_box(p_data jsonb,p_home int,p_away int,p_hs int,p_as int,p_game int)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:='[]'; t int; gf int; ga int; i int; n int; ids int[]; selected_id int; pos text; goals int; assists int; shots int;
begin
 foreach t in array array[p_home,p_away] loop
  gf:=case when t=p_home then p_hs else p_as end;
  ga:=case when t=p_home then p_as else p_hs end;
  ids:='{}';
  foreach pos in array array['C','LW','RW','LD','RD','G'] loop
   select (v->>'id')::int into selected_id from jsonb_array_elements(p_data->'players') v
   where (v->>'team')::int=t and v->>'pos'=pos and not ((v->>'id')::int=any(ids))
   order by case when p_game%2=0 then -(v->>'id')::int else (v->>'id')::int end limit 1;
   if selected_id is null then
    select (v->>'id')::int into selected_id from jsonb_array_elements(p_data->'players') v
    where (v->>'team')::int=t and not ((v->>'id')::int=any(ids))
    order by (v->>'id')::int limit 1;
   end if;
   if selected_id is null then raise exception 'A demo team needs at least six players to record a result'; end if;
   ids:=array_append(ids,selected_id);
  end loop;
  for i in 1..6 loop
   if i=6 then
    shots:=18+ga+(p_game%5);
    result:=result||jsonb_build_array(jsonb_build_object('player',ids[i],'team',t,'position','G','goals',0,'assists',0,'shots',0,'sa',shots,'ga',ga,'saves',shots-ga,'win',case when gf>ga then 1 else 0 end));
   else
    goals:=0;assists:=0;
    if gf>0 then
     for n in 1..gf loop
      if ((n-1+p_game)%5)+1=i then goals:=goals+1;end if;
      if ((n+p_game)%5)+1=i then assists:=assists+1;end if;
     end loop;
    end if;
    result:=result||jsonb_build_array(jsonb_build_object('player',ids[i],'team',t,'position',(array['C','LW','RW','LD','RD'])[i],'goals',goals,'assists',assists,'shots',goals+1+(i+p_game)%3,'sa',0,'ga',0,'saves',0,'win',0));
   end if;
  end loop;
 end loop;
 return result;
end $$;

create function public.uhl_demo_list(p_league text)
returns table(id bigint,name text,created_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if p_league not in ('sixes','plg') or not public.uhl_demo_allowed(p_league) then raise exception 'Staff access required'; end if;
 return query select d.id,d.name,d.created_at from public.uhl_demo_seasons d where d.league=p_league order by d.id desc;
end $$;

create function public.uhl_demo_get(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.uhl_demo_seasons;
begin
 select * into d from public.uhl_demo_seasons where id=p_id;
 if d.id is null or not public.uhl_demo_allowed(d.league) then raise exception 'Demo not available';end if;
 return jsonb_build_object('id',d.id,'name',d.name,'league',d.league,'data',d.data);
end $$;

create function public.uhl_demo_create(p_league text,p_name text,p_populate boolean default true)
returns bigint language plpgsql security definer set search_path='' as $$
declare d jsonb; teams jsonb:='[]'; players jsonb:='[]'; games jsonb:='[]'; tx jsonb:='[]';
 names text[]; abbr text[]; colors text[]; firsts text[]:=array['North','Ice','Coast','Velocity','Frost','Metro','Summit','Glacier','River','Arctic','Night','Cedar'];
 lasts text[]:=array['Sniper','Dangler','Hawk','Shift','Rink'];
 pos text[]:=array['C','LW','RW','LD','RD','G']; zones text[]:=array['Eastern','Central','Mountain','Pacific','Eastern'];
 i int; j int; k int; t int; per_team int; hs int; aw int; gid int:=0; start_date date:=date '2027-01-04'; assigned_role text; state_id bigint;
begin
 if p_league not in ('sixes','plg') or not public.uhl_demo_allowed(p_league) then raise exception 'Staff access required'; end if;
 if char_length(trim(coalesce(p_name,''))) not between 3 and 80 then raise exception 'Enter a demo name of 3 to 80 characters';end if;
 if (select count(*) from public.uhl_demo_seasons where league=p_league)>=30 then raise exception 'Delete an old demo before creating another';end if;
 if p_league='sixes' then
  names:=array['Vancouver Canucks','Edmonton Oilers','Toronto Maple Leafs','New York Rangers'];abbr:=array['VAN','EDM','TOR','NYR'];colors:=array['#00843D','#FF4C00','#003E7E','#0038A8'];per_team:=12;
 else
  names:=array['Northern Elite','Ice Wolves','West Coast HC','Velocity Gaming'];abbr:=array['NEL','IW','WCH','VEL'];colors:=array['#146C43','#3C70B8','#B27A32','#8755C4'];per_team:=10;
 end if;
 if coalesce(p_populate,false) then
  for i in 1..4 loop
   teams:=teams||jsonb_build_array(jsonb_build_object('id',i,'name',names[i],'abbr',abbr[i],'color',colors[i]));
  end loop;
 end if;
 for i in 1..60 loop
  t:=case when coalesce(p_populate,false) and i<=4*per_team then (i-1)/per_team+1 else null end;
  j:=case when t is not null then (i-1)%per_team else (i-1)%6 end;
  k:=(i-1)%5+1;
  assigned_role:=case when t is null then 'free agent' when j=0 then 'owner' when j=1 then 'gm' when j=2 then 'agm' else 'player' end;
  players:=players||jsonb_build_array(jsonb_build_object(
   'id',i,'name',firsts[(i-1)/5+1]||lasts[k]||lpad(i::text,2,'0'),
   'template',k,'platform',case when i%2=0 then 'Xbox' else 'PlayStation' end,
   'pos',pos[j%6+1],'secondary',pos[(j+2)%6+1],
   'timezone',zones[k],'availability',case when p_league='plg' then jsonb_build_array('Mon','Tue') else case k when 1 then jsonb_build_array('Wed','Thu','Fri') when 2 then jsonb_build_array('Wed','Fri') when 3 then jsonb_build_array('Thu','Fri') else jsonb_build_array('Wed','Thu','Fri') end end,
   'team',t,'role',assigned_role,'contract',case when p_league<>'sixes' or t is null then null when assigned_role in ('owner','gm') then 0 when assigned_role='agm' then 5000000 else 1000000+(i%8)*500000 end,
   'career_gp',20+k*12,'career_points',10+k*17,'career_wins',8+k*4
  ));
 end loop;
 d:=jsonb_build_object('teams',teams,'players',players,'games',games,'transactions',tx);
 if coalesce(p_populate,false) then
  -- One completed round robin and its reverse, upcoming. Standings and player event totals
  -- are derived from recorded games, not unrelated random totals.
  for i in 1..3 loop
   for j in i+1..4 loop
    gid:=gid+1;hs:=2+(gid%4);aw:=1+(gid%2);
    games:=games||jsonb_build_array(jsonb_build_object('id',gid,'home',i,'away',j,
     'date',(start_date+(gid-1)/2)::text||'T'||case when gid%2=0 then '22:00:00' else '21:00:00' end||'-05:00',
     'home_score',hs,'away_score',aw,'box',public.uhl_demo_box(d,i,j,hs,aw,gid)));
   end loop;
  end loop;
  for i in 1..3 loop
   for j in i+1..4 loop
    gid:=gid+1;
    games:=games||jsonb_build_array(jsonb_build_object('id',gid,'home',j,'away',i,
     'date',(start_date+7+(gid-7)/2)::text||'T'||case when gid%2=0 then '22:00:00' else '21:00:00' end||'-05:00',
     'home_score',null,'away_score',null,'box','[]'::jsonb));
   end loop;
  end loop;
  tx:=jsonb_build_array(jsonb_build_object('at',now(),'kind','Demo setup','detail','Four teams and initial rosters created. All players are fictional.'));
  d:=jsonb_build_object('teams',teams,'players',players,'games',games,'transactions',tx);
 end if;
 insert into public.uhl_demo_seasons(league,name,created_by,data) values(p_league,trim(p_name),auth.uid(),d) returning id into state_id;
 return state_id;
end $$;

create function public.uhl_demo_move(p_id bigint,p_player int,p_team int)
returns void language plpgsql security definer set search_path='' as $$
declare d public.uhl_demo_seasons; p jsonb; prev int; tn text; max_roster int; next_players jsonb; log jsonb;
begin
 select * into d from public.uhl_demo_seasons where id=p_id for update;
 if d.id is null or not public.uhl_demo_allowed(d.league) then raise exception 'Demo not available'; end if;
 select v into p from jsonb_array_elements(d.data->'players') v where (v->>'id')::int=p_player;
 if p is null then raise exception 'Dummy player not found';end if;
 prev:=(p->>'team')::int;
 if prev is not distinct from p_team then return;end if;
 if p->>'role' in ('owner','gm','agm') then raise exception 'Use a non-management player for this demo transaction';end if;
 if p_team is not null then
  if prev is not null then raise exception 'Release the dummy player before signing to another team';end if;
  select v->>'name' into tn from jsonb_array_elements(d.data->'teams') v where (v->>'id')::int=p_team;
  if tn is null then raise exception 'Demo team not found';end if;
  max_roster:=case when d.league='sixes' then 15 else 12 end;
  if (select count(*) from jsonb_array_elements(d.data->'players') v where (v->>'team')::int=p_team)>=max_roster then raise exception 'Demo roster full';end if;
 else
  select v->>'name' into tn from jsonb_array_elements(d.data->'teams') v where (v->>'id')::int=prev;
 end if;
 select jsonb_agg(case when (v->>'id')::int=p_player then v||jsonb_build_object('team',p_team,'role',case when p_team is null then 'free agent' else 'player' end,'contract',case when d.league='sixes' and p_team is not null then 1500000 else null end) else v end order by (v->>'id')::int) into next_players from jsonb_array_elements(d.data->'players') v;
 log:=jsonb_build_object('at',now(),'kind',case when p_team is null then 'Release' else 'Signing' end,'detail',(p->>'name')||case when p_team is null then ' released by ' else ' signed by ' end||tn);
 update public.uhl_demo_seasons set data=jsonb_set(jsonb_set(d.data,'{players}',next_players),'{transactions}',(d.data->'transactions')||jsonb_build_array(log)) where id=p_id;
end $$;

create function public.uhl_demo_score(p_id bigint,p_game int,p_home int,p_away int)
returns void language plpgsql security definer set search_path='' as $$
declare d public.uhl_demo_seasons; g jsonb; next_games jsonb; box jsonb;
begin
 select * into d from public.uhl_demo_seasons where id=p_id for update;
 if d.id is null or not public.uhl_demo_allowed(d.league) then raise exception 'Demo not available';end if;
 if p_home is null or p_away is null or p_home not between 0 and 20 or p_away not between 0 and 20 or p_home=p_away then raise exception 'Enter a non-tied result from 0 to 20';end if;
 select v into g from jsonb_array_elements(d.data->'games') v where (v->>'id')::int=p_game;
 if g is null then raise exception 'Demo game not found';end if;
 if g->>'home_score' is not null then raise exception 'Demo game already finalized';end if;
 box:=public.uhl_demo_box(d.data,(g->>'home')::int,(g->>'away')::int,p_home,p_away,p_game);
 select jsonb_agg(case when (v->>'id')::int=p_game then v||jsonb_build_object('home_score',p_home,'away_score',p_away,'box',box) else v end order by (v->>'id')::int) into next_games from jsonb_array_elements(d.data->'games') v;
 update public.uhl_demo_seasons set data=jsonb_set(d.data,'{games}',next_games) where id=p_id;
end $$;

create function public.uhl_demo_delete(p_id bigint)
returns void language plpgsql security definer set search_path='' as $$
declare d public.uhl_demo_seasons;
begin
 select * into d from public.uhl_demo_seasons where id=p_id for update;
 if d.id is null or not public.uhl_demo_allowed(d.league) then raise exception 'Demo not available';end if;
 delete from public.uhl_demo_seasons where id=p_id;
end $$;
revoke execute on function public.uhl_demo_allowed(text),public.uhl_demo_box(jsonb,int,int,int,int,int),public.uhl_demo_list(text),public.uhl_demo_get(bigint),public.uhl_demo_create(text,text,boolean),public.uhl_demo_move(bigint,int,int),public.uhl_demo_score(bigint,int,int,int),public.uhl_demo_delete(bigint) from public,anon,authenticated;
grant execute on function public.uhl_demo_list(text),public.uhl_demo_get(bigint),public.uhl_demo_create(text,text,boolean),public.uhl_demo_move(bigint,int,int),public.uhl_demo_score(bigint,int,int,int),public.uhl_demo_delete(bigint) to authenticated;
