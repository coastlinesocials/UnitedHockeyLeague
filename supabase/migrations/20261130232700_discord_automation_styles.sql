-- Automated styling is separate from manual templates: league facts are never editable.
create table if not exists public.discord_automation_styles (
 template_key text primary key check(template_key in ('transaction:trade','transaction:roster','transaction:draft','transaction:bid','transaction:waiver','transaction:management','dm:registration','dm:offer','dm:draft','dm:bid','dm:trade','dm:roster','dm:waiver','dm:bid_interest')),
 style jsonb not null default '{}',
 updated_at timestamptz not null default now(),
 updated_by uuid
);
alter table public.discord_automation_styles enable row level security;
revoke all on public.discord_automation_styles from anon,authenticated;
grant select on public.discord_automation_styles to authenticated,service_role;
drop policy if exists discord_automation_styles_lead on public.discord_automation_styles;
create policy discord_automation_styles_lead on public.discord_automation_styles for select to authenticated using(public.is_lead());
create or replace function public.discord_save_automation_style(p_key text,p_style jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 perform public.discord_check_style(p_style);
 insert into public.discord_automation_styles(template_key,style,updated_by) values(p_key,p_style,auth.uid())
 on conflict(template_key) do update set style=excluded.style,updated_at=now(),updated_by=auth.uid();
end $$;
create or replace function public.discord_reset_automation_style(p_key text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 delete from public.discord_automation_styles where template_key=p_key;
end $$;
alter table public.discord_automation_settings add column if not exists dm_site_origin text;
create or replace function public.discord_set_dm_site_origin(p_origin text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_lead() then raise exception 'Leadership only'; end if;
 if p_origin is not null and (char_length(p_origin)>255 or p_origin !~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$') then raise exception 'Invalid HTTPS website origin'; end if;
 update public.discord_automation_settings set dm_site_origin=p_origin,updated_at=now() where id;
end $$;
revoke execute on function public.discord_save_automation_style(text,jsonb),public.discord_reset_automation_style(text),public.discord_set_dm_site_origin(text) from public,anon,authenticated;
grant execute on function public.discord_save_automation_style(text,jsonb),public.discord_reset_automation_style(text),public.discord_set_dm_site_origin(text) to authenticated;
