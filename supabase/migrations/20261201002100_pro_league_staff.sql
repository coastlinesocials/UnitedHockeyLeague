-- Dedicated Pro League staff access, independent of NHL/AHL staff assignments.
create table public.plg_staff (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 role text not null check(role in ('admin','staff')),
 added_by uuid references public.profiles(id) on delete set null,
 added_at timestamptz not null default now()
);
alter table public.plg_staff enable row level security;
revoke all on public.plg_staff from public,anon,authenticated;
create or replace function public.plg_lead() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.my_staff_role() in ('lead','founder','commish'),false) or exists(select 1 from public.plg_staff where user_id=auth.uid() and role='admin')
$$;
create function public.plg_staff_access() returns text language sql stable security definer set search_path='' as $$
 select case when public.plg_lead() then 'admin' when exists(select 1 from public.plg_staff where user_id=auth.uid()) then 'staff' else null end
$$;
create function public.plg_staff_list() returns table(user_id uuid, name text, role text) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only'; end if;
 return query select s.user_id,public.player_name(s.user_id),s.role from public.plg_staff s order by 2;
end $$;
create function public.plg_staff_set(p_user uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
begin
 -- Only UHL leadership may delegate Pro League roles, including administrative privileges.
 if not coalesce(public.my_staff_role() in ('lead','founder','commish'),false) then raise exception 'UHL leadership only'; end if;
 if p_role is null then delete from public.plg_staff where user_id=p_user;
 elsif p_role in ('admin','staff') then insert into public.plg_staff(user_id,role,added_by) values(p_user,p_role,auth.uid()) on conflict(user_id) do update set role=excluded.role,added_by=excluded.added_by;
 else raise exception 'Invalid role';end if;
end $$;
create function public.plg_staff_search(p_query text) returns table(id uuid,name text) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only'; end if;
 return query select p.id,public.player_name(p.id) from public.profiles p where length(trim(p_query))>=2 and (strpos(lower(coalesce(p.gamertag,'')),lower(trim(p_query)))>0 or strpos(lower(coalesce(p.discord_name,'')),lower(trim(p_query)))>0) order by 2 limit 20;
end $$;
revoke execute on function public.plg_staff_access(),public.plg_staff_list(),public.plg_staff_set(uuid,text),public.plg_staff_search(text) from public,anon,authenticated;
grant execute on function public.plg_staff_access(),public.plg_staff_list(),public.plg_staff_set(uuid,text),public.plg_staff_search(text) to authenticated;
