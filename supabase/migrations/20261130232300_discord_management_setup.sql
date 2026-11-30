-- Explicit leadership-only provisioning of the shared Discord management category.
create table public.discord_management_setup (
 id bigint generated always as identity primary key,
 status text not null default 'pending' check(status in ('pending','processing','completed','failed')),
 requested_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 result text
);
create unique index discord_management_one_active on public.discord_management_setup ((true)) where status in ('pending','processing');
alter table public.discord_management_setup enable row level security;
revoke all on public.discord_management_setup from anon,authenticated;
grant select on public.discord_management_setup to authenticated;
create policy discord_management_lead on public.discord_management_setup for select to authenticated using(public.is_lead());
create function public.discord_request_management_setup() returns bigint
language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if not exists(select 1 from public.discord_bot_state where id and not dry_run and heartbeat>now()-interval '3 minutes') then raise exception 'Live bot required'; end if;
 if exists(select 1 from public.discord_management_setup where status='completed') then raise exception 'Management setup already completed'; end if;
 insert into public.discord_management_setup default values returning id into jid;
 return jid;
end $$;
create function public.discord_claim_management_setup() returns setof public.discord_management_setup
language sql security definer set search_path='' as $$
 update public.discord_management_setup set status='processing'
 where id=(select id from public.discord_management_setup where status='pending' order by id limit 1 for update skip locked)
 returning *;
$$;
create function public.discord_finish_management_setup(p_id bigint,p_status text,p_result text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('completed','failed') then raise exception 'Invalid setup status'; end if;
 update public.discord_management_setup set status=p_status,result=left(p_result,1500),finished_at=now() where id=p_id and status='processing';
end $$;
revoke execute on function public.discord_request_management_setup(),public.discord_claim_management_setup(),public.discord_finish_management_setup(bigint,text,text) from public,anon,authenticated;
grant execute on function public.discord_request_management_setup() to authenticated;
grant execute on function public.discord_claim_management_setup(),public.discord_finish_management_setup(bigint,text,text) to service_role;
