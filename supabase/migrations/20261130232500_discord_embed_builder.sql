-- Rich message composition and reusable templates. Additive; existing jobs and settings are retained.
create table if not exists public.discord_embed_templates (
 template_key text primary key check(char_length(template_key) between 1 and 80),
 title text not null check(char_length(title) between 1 and 256),
 body text not null check(char_length(body) between 1 and 4000),
 style jsonb not null default '{}',
 updated_at timestamptz not null default now(),
 updated_by uuid
);
alter table public.discord_embed_templates enable row level security;
revoke all on public.discord_embed_templates from anon,authenticated;
grant select on public.discord_embed_templates to authenticated,service_role;
drop policy if exists discord_templates_lead on public.discord_embed_templates;
create policy discord_templates_lead on public.discord_embed_templates for select to authenticated using(public.is_lead());

create or replace function public.discord_check_style(p_style jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare f jsonb;
begin
 if p_style is null or jsonb_typeof(p_style)<>'object' or octet_length(p_style::text)>16000 then raise exception 'Invalid embed style'; end if;
 if coalesce(p_style->>'color','#5BB4F0') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid embed color'; end if;
 if char_length(coalesce(p_style->>'author',''))>256 or char_length(coalesce(p_style->>'footer',''))>1024 then raise exception 'Author or footer too long'; end if;
 if coalesce(p_style->>'thumbnail','') !~ '^([a-z0-9-]{1,80})?$' then raise exception 'Invalid thumbnail'; end if;
 if coalesce(p_style->>'image','')<>'' and (char_length(p_style->>'image')>1000 or p_style->>'image' !~ '^https://[^[:space:]]+$') then raise exception 'Image must be an HTTPS URL'; end if;
 if p_style ? 'fields' then
 if jsonb_typeof(p_style->'fields')<>'array' then raise exception 'Invalid fields'; end if;
 if jsonb_array_length(p_style->'fields')>5 then raise exception 'Maximum five fields'; end if;
 for f in select value from jsonb_array_elements(p_style->'fields') loop
 if jsonb_typeof(f)<>'object' or char_length(coalesce(f->>'name','')) not between 1 and 256 or char_length(coalesce(f->>'value','')) not between 1 and 1024 then raise exception 'Invalid field'; end if;
 end loop;
 end if;
end $$;
create or replace function public.discord_queue_rich_message(p_channel text,p_title text,p_body text,p_due timestamptz,p_repeat integer,p_style jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare jid bigint;
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 jid:=public.discord_queue_message(p_channel,p_title,p_body,p_due,p_repeat);
 update public.discord_message_jobs set presentation=jsonb_build_object('custom',p_style) where id=jid;
 return jid;
end $$;
create or replace function public.discord_save_embed_template(p_key text,p_title text,p_body text,p_style jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 insert into public.discord_embed_templates(template_key,title,body,style,updated_by) values(p_key,p_title,p_body,p_style,auth.uid())
 on conflict(template_key) do update set title=excluded.title,body=excluded.body,style=excluded.style,updated_at=now(),updated_by=auth.uid();
end $$;
create or replace function public.discord_delete_embed_template(p_key text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 delete from public.discord_embed_templates where template_key=p_key;
end $$;
-- Preserve formatting on recurring messages.
create or replace function public.discord_finish_message(p_id bigint,p_status text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare j public.discord_message_jobs;
begin
 if p_status not in ('sent','failed') then raise exception 'Invalid result'; end if;
 update public.discord_message_jobs set status=p_status,result=left(p_result,500),finished_at=now() where id=p_id and status='processing' returning * into j;
 if found and p_status='sent' and j.repeat_hours is not null then
 insert into public.discord_message_jobs(channel_id,title,body,due_at,repeat_hours,created_by,presentation)
 values(j.channel_id,j.title,j.body,j.due_at+make_interval(hours=>j.repeat_hours * greatest(1,floor(extract(epoch from(now()-j.due_at))/(3600*j.repeat_hours))::integer+1)),j.repeat_hours,j.created_by,j.presentation);
 end if;
end $$;
revoke execute on function public.discord_check_style(jsonb),public.discord_queue_rich_message(text,text,text,timestamptz,integer,jsonb),public.discord_save_embed_template(text,text,text,jsonb),public.discord_delete_embed_template(text) from public,anon,authenticated;
grant execute on function public.discord_queue_rich_message(text,text,text,timestamptz,integer,jsonb),public.discord_save_embed_template(text,text,text,jsonb),public.discord_delete_embed_template(text) to authenticated;
