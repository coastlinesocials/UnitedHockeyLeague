-- Phase 1: draft-only Pro League financial settings. No payment or credit activation.
alter table public.plg_events add column financial_settings jsonb not null default '{}'::jsonb;

create function public.plg_validate_financial_settings(p_settings jsonb,p_limit int,p_registration timestamptz,p_first_game timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare
 mode text; currency text; entry bigint; funding bigint; min_teams int; deadline timestamptz;
 credits boolean; splits jsonb; item jsonb; total int:=0; bps int;
begin
 if jsonb_typeof(p_settings) is distinct from 'object' then raise exception 'Financial settings must be an object'; end if;
 mode:=p_settings->>'entry_type'; currency:=p_settings->>'currency';
 if mode is null or mode not in ('free','paid') or currency is null or currency not in ('CAD','USD') then raise exception 'Choose a valid entry type and currency';end if;
 if coalesce(p_settings->>'entry_minor','') !~ '^[0-9]{1,9}$' or coalesce(p_settings->>'planned_funding_minor','') !~ '^[0-9]{1,9}$' or coalesce(p_settings->>'min_teams','') !~ '^[0-9]{1,2}$' then raise exception 'Enter valid financial amounts and minimum teams';end if;
 entry:=(p_settings->>'entry_minor')::bigint; funding:=(p_settings->>'planned_funding_minor')::bigint; min_teams:=(p_settings->>'min_teams')::int;
 if min_teams not between 2 and p_limit then raise exception 'Minimum teams must be between 2 and maximum teams';end if;
 if jsonb_typeof(p_settings->'credits_planned') is distinct from 'boolean' then raise exception 'Invalid planned credit setting';end if;
 credits:=(p_settings->>'credits_planned')::boolean;
 if mode='paid' then
  if entry<=0 then raise exception 'Paid events require a positive entry fee';end if;
  deadline:=(p_settings->>'payment_deadline')::timestamptz;
  if deadline is null or deadline<=p_registration or deadline>=p_first_game then raise exception 'Payment deadline must follow registration close and precede the first game';end if;
 else
  if entry<>0 or credits or p_settings->>'payment_deadline' is not null then raise exception 'Free events have no entry fee, credit redemption or payment deadline';end if;
 end if;
 splits:=p_settings->'payout_bps';
 if jsonb_typeof(splits) is distinct from 'array' then raise exception 'Payout distribution must be an array';end if;
 if jsonb_array_length(splits)>p_limit then raise exception 'Payout positions cannot exceed maximum teams';end if;
 if jsonb_array_length(splits)=0 and (mode='paid' or funding>0) then raise exception 'Set a prize distribution totaling 100 percent';end if;
 for item in select value from jsonb_array_elements(splits) loop
  if jsonb_typeof(item) is distinct from 'number' or item::text !~ '^[0-9]{1,5}$' then raise exception 'Invalid payout percentage';end if;
  bps:=item::text::int;
  if bps not between 1 and 10000 then raise exception 'Each payout percentage must be positive';end if;
  total:=total+bps;
 end loop;
 if jsonb_array_length(splits)>0 and total<>10000 then raise exception 'Payout percentages must total 100 percent';end if;
 return jsonb_build_object('entry_type',mode,'currency',currency,'entry_minor',entry,'planned_funding_minor',funding,'min_teams',min_teams,'payment_deadline',deadline,'credits_planned',credits,'payout_bps',splits);
end $$;
revoke all on function public.plg_validate_financial_settings(jsonb,int,timestamptz,timestamptz) from public,anon,authenticated;

-- Existing event operations may not open paid events until the real, approved
-- payment lifecycle and scheduling gates are implemented. Free events are unchanged.
create function public.plg_financial_draft_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if new.financial_settings->>'entry_type'='paid' and new.status not in ('draft','cancelled') then
  raise exception 'Paid events are draft-only until payment processing and eligibility gates are enabled';
 end if;
 if tg_op='UPDATE' then
  if new.financial_settings is distinct from old.financial_settings and old.status<>'draft' then raise exception 'Financial settings are editable only while the event is a draft';end if;
 end if;
 if new.financial_settings<>'{}'::jsonb then
  new.financial_settings:=public.plg_validate_financial_settings(new.financial_settings,new.team_limit,new.registration_deadline,((new.first_game_date+new.game_times[1]) at time zone new.timezone));
 end if;
 return new;
end $$;
-- The existing security-definer event RPCs perform these updates as the table owner.
revoke all on function public.plg_financial_draft_guard() from public,anon,authenticated;
create trigger plg_financial_draft_guard before insert or update on public.plg_events for each row execute function public.plg_financial_draft_guard();

-- Versioned wrappers keep event + financial settings atomic. Old free-event RPCs remain available.
create function public.plg_create_competition_financial(p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean,p_competition jsonb,p_finance jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare eid bigint;
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 eid:=public.plg_create_competition(p_name,p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,p_times,p_timezone,p_management,p_competition);
 update public.plg_events set financial_settings=p_finance where id=eid;
 return eid;
end $$;
create function public.plg_edit_competition_financial(p_event bigint,p_name text,p_deadline timestamptz,p_start date,p_min int,p_max int,p_limit int,p_release text,p_days smallint[],p_times time[],p_timezone text,p_management boolean,p_competition jsonb,p_finance jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.plg_lead() then raise exception 'Pro League administrator only';end if;
 -- Clear old configuration inside this same transaction so a changed event
 -- deadline/limit does not validate against stale financial settings.
 update public.plg_events set financial_settings='{}'::jsonb where id=p_event and status='draft';
 if not found then raise exception 'Only draft events may be edited';end if;
 perform public.plg_edit_competition(p_event,p_name,p_deadline,p_start,p_min,p_max,p_limit,p_release,p_days,p_times,p_timezone,p_management,p_competition);
 update public.plg_events set financial_settings=p_finance where id=p_event;
end $$;
revoke all on function public.plg_create_competition_financial(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb,jsonb),public.plg_edit_competition_financial(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.plg_create_competition_financial(text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb,jsonb),public.plg_edit_competition_financial(bigint,text,timestamptz,date,int,int,int,text,smallint[],time[],text,boolean,jsonb,jsonb) to authenticated;
