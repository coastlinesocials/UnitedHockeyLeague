-- Staff may read fictional demo previews; create/edit/delete remain leadership-only.
create function public.uhl_demo_view_allowed(p_league text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (case p_league
 when 'sixes' then coalesce(public.my_staff_role() in ('lead','founder','commish','staff','media'),false)
 when 'plg' then public.plg_staff_access() is not null
 else false end)
$$;
create or replace function public.uhl_demo_list(p_league text)
returns table(id bigint,name text,created_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.uhl_demo_view_allowed(p_league) then raise exception 'Staff access required';end if;
 return query select d.id,d.name,d.created_at from public.uhl_demo_seasons d where d.league=p_league order by d.id desc;
end $$;
create or replace function public.uhl_demo_get(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d public.uhl_demo_seasons;
begin
 select * into d from public.uhl_demo_seasons where id=p_id;
 if d.id is null or not public.uhl_demo_view_allowed(d.league) then raise exception 'Demo not available';end if;
 return jsonb_build_object('id',d.id,'name',d.name,'league',d.league,'data',d.data);
end $$;
revoke execute on function public.uhl_demo_view_allowed(text) from public,anon,authenticated;
