-- Discord control plane. All browser access is restricted to league leadership.
grant select on public.seasons to service_role;
create table public.discord_bot_state (
 id boolean primary key default true check(id),
 heartbeat timestamptz not null default now(),
 dry_run boolean not null default true,
 channels jsonb not null default '[]',
 roles jsonb not null default '[]'
);
create table public.discord_message_jobs (
 id bigint generated always as identity primary key,
 channel_id text not null check(channel_id ~ '^[0-9]{15,20}$'),
 title text not null check(char_length(title) between 1 and 256),
 body text not null check(char_length(body) between 1 and 4000),
 due_at timestamptz not null,
 repeat_hours integer check(repeat_hours in (24,168)),
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 finished_at timestamptz,
 result text
);
create index discord_jobs_due on public.discord_message_jobs(due_at) where status='pending';
alter table public.discord_bot_state enable row level security;
alter table public.discord_message_jobs enable row level security;
revoke all on public.discord_bot_state, public.discord_message_jobs from anon, authenticated;
grant select on public.discord_bot_state, public.discord_message_jobs to authenticated;
grant select,insert,update on public.discord_bot_state,public.discord_message_jobs to service_role;
create policy discord_state_lead on public.discord_bot_state for select to authenticated using(public.is_lead());
create policy discord_jobs_lead on public.discord_message_jobs for select to authenticated using(public.is_lead());
create function public.discord_queue_message(p_channel text,p_title text,p_body text,p_due timestamptz,p_repeat integer default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_due is null or p_due < now()-interval '1 minute' or p_due > now()+interval '1 year' then raise exception 'Invalid scheduled time'; end if;
 if not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.heartbeat > now()-interval '3 minutes' and c->>'id'=p_channel and c->>'sendable'='true') then raise exception 'Channel unavailable or bot offline'; end if;
 insert into public.discord_message_jobs(channel_id,title,body,due_at,repeat_hours) values(p_channel,p_title,p_body,p_due,p_repeat) returning id into jid;
 return jid;
end $$;
create function public.discord_cancel_message(p_id bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 update public.discord_message_jobs set status='cancelled',finished_at=now() where id=p_id and status='pending';
 return found;
end $$;
create function public.discord_claim_message()
returns setof public.discord_message_jobs language sql security definer set search_path='' as $$
 update public.discord_message_jobs set status='processing',claimed_at=now()
 where id=(select id from public.discord_message_jobs where status='pending' and due_at<=now() order by due_at,id limit 1 for update skip locked)
 returning *;
$$;
create function public.discord_finish_message(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare j public.discord_message_jobs;
begin
 if p_status not in ('sent','failed') then raise exception 'Invalid result'; end if;
 update public.discord_message_jobs set status=p_status,result=left(p_result,500),finished_at=now() where id=p_id and status='processing' returning * into j;
 if found and p_status='sent' and j.repeat_hours is not null then
 insert into public.discord_message_jobs(channel_id,title,body,due_at,repeat_hours,created_by)
 values(j.channel_id,j.title,j.body,j.due_at+make_interval(hours=>j.repeat_hours * greatest(1, floor(extract(epoch from (now()-j.due_at))/(3600*j.repeat_hours))::integer+1)),j.repeat_hours,j.created_by);
 end if;
end $$;
revoke execute on function public.discord_queue_message(text,text,text,timestamptz,integer),public.discord_cancel_message(bigint),public.discord_claim_message(),public.discord_finish_message(bigint,text,text) from public,anon,authenticated;
grant execute on function public.discord_queue_message(text,text,text,timestamptz,integer),public.discord_cancel_message(bigint) to authenticated;
grant execute on function public.discord_claim_message(),public.discord_finish_message(bigint,text,text) to service_role;
