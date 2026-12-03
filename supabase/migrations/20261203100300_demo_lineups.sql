-- Staff-only lineup rehearsal; never write to live lineups, availability, stats or notifications.
create function public.uhl_demo_lineup_allowed(p_league text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and p_league='sixes' and coalesce(public.my_staff_role() in ('lead','founder','commish','staff'),false)
$$;
create function public.uhl_demo_set_availability(p_id bigint,p_game int,p_player int,p_positions text[])
returns void language plpgsql security definer set search_path='' as $$
declare d public.uhl_demo_seasons; g jsonb; p jsonb; k text; a jsonb;
begin
 select * into d from public.uhl_demo_seasons where id=p_id for update;
 if d.id is null or not public.uhl_demo_lineup_allowed(d.league) then raise exception 'Staff demo access required';end if;
 select v into g from jsonb_array_elements(d.data->'games') v where (v->>'id')::int=p_game;
 select v into p from jsonb_array_elements(d.data->'players') v where (v->>'id')::int=p_player;
 if g is null or p is null or p->>'team' is null or (p->>'team')::int not in ((g->>'home')::int,(g->>'away')::int) then raise exception 'Player is not on a team in this game';end if;
 if g->>'home_score' is not null then raise exception 'Demo game is final';end if;
 if p_positions is not null and (cardinality(p_positions)>6 or exists(select 1 from unnest(p_positions) x where x is null or x not in ('C','LW','RW','LD','RD','G')) or cardinality(p_positions)<>(select count(distinct x) from unnest(p_positions) x)) then raise exception 'Choose valid unique positions';end if;
 k:=p_game::text||':'||p_player::text;
 a:=coalesce(d.data->'availability','{}'::jsonb)||jsonb_build_object(k,jsonb_build_object('team',(p->>'team')::int,'positions',to_jsonb(p_positions)));
 update public.uhl_demo_seasons set data=jsonb_set(d.data,'{availability}',a,true) where id=p_id;
end $$;
create function public.uhl_demo_set_lineup(p_id bigint,p_game int,p_team int,p_slots jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare d public.uhl_demo_seasons; g jsonb; k text; a jsonb;
begin
 select * into d from public.uhl_demo_seasons where id=p_id for update;
 if d.id is null or not public.uhl_demo_lineup_allowed(d.league) then raise exception 'Staff demo access required';end if;
 select v into g from jsonb_array_elements(d.data->'games') v where (v->>'id')::int=p_game;
 if g is null or p_team is null or p_team not in ((g->>'home')::int,(g->>'away')::int) then raise exception 'Demo game or team not found';end if;
 if g->>'home_score' is not null then raise exception 'Demo game is final';end if;
 if p_slots is null or jsonb_typeof(p_slots)<>'object' then raise exception 'Invalid lineup';end if;
 if exists(select 1 from jsonb_each(p_slots) x where x.key not in ('C','LW','RW','LD','RD','G') or jsonb_typeof(x.value)<>'number' or x.value::text !~ '^[1-9][0-9]{0,5}$') then raise exception 'Choose valid slots and dummy players';end if;
 if (select count(*) from jsonb_each(p_slots))<>(select count(distinct x.value) from jsonb_each(p_slots) x) then raise exception 'Each player can fill only one position';end if;
 if exists(select 1 from jsonb_each_text(p_slots) x where not exists(select 1 from jsonb_array_elements(d.data->'players') p where (p->>'id')::int=x.value::int and (p->>'team')::int=p_team)) then raise exception 'Every selected player must be on this demo roster';end if;
 k:=p_game::text||':'||p_team::text;
 a:=coalesce(d.data->'lineups','{}'::jsonb)||jsonb_build_object(k,jsonb_build_object('slots',p_slots,'set_at',now()));
 update public.uhl_demo_seasons set data=jsonb_set(d.data,'{lineups}',a,true) where id=p_id;
end $$;
revoke execute on function public.uhl_demo_lineup_allowed(text),public.uhl_demo_set_availability(bigint,int,int,text[]),public.uhl_demo_set_lineup(bigint,int,int,jsonb) from public,anon,authenticated;
grant execute on function public.uhl_demo_set_availability(bigint,int,int,text[]),public.uhl_demo_set_lineup(bigint,int,int,jsonb) to authenticated;

-- Saved fictional lines are honored when demo scores are finalized.
create or replace function public.uhl_demo_box(p_data jsonb,p_home int,p_away int,p_hs int,p_as int,p_game int)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:='[]'; t int; gf int; ga int; i int; n int; ids int[]; selected_id int; pos text; saved jsonb; reserved int[]; goals int; assists int; shots int;
begin
 foreach t in array array[p_home,p_away] loop
  gf:=case when t=p_home then p_hs else p_as end;
  ga:=case when t=p_home then p_as else p_hs end;
  ids:='{}';
  saved:=coalesce(p_data->'lineups'->(p_game::text||':'||t::text)->'slots','{}'::jsonb);
  select coalesce(array_agg(x.value::int),'{}'::int[]) into reserved from jsonb_each_text(saved) x where exists(select 1 from jsonb_array_elements(p_data->'players') v where (v->>'id')::int=x.value::int and (v->>'team')::int=t);
  foreach pos in array array['C','LW','RW','LD','RD','G'] loop
   selected_id:=(saved->>pos)::int;
   if selected_id is null or not (selected_id=any(reserved)) or selected_id=any(ids) then
   select (v->>'id')::int into selected_id from jsonb_array_elements(p_data->'players') v
   where (v->>'team')::int=t and v->>'pos'=pos and not ((v->>'id')::int=any(ids||reserved))
   order by case when p_game%2=0 then -(v->>'id')::int else (v->>'id')::int end limit 1;
   end if;
   if selected_id is null then
    select (v->>'id')::int into selected_id from jsonb_array_elements(p_data->'players') v
    where (v->>'team')::int=t and not ((v->>'id')::int=any(ids||reserved))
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

