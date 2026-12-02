-- Edit a pending announcement in place; never enqueue another delivery.
create function public.discord_edit_scheduled_message(
 p_id bigint,p_channel text,p_title text,p_body text,p_due timestamptz,p_repeat integer,p_style jsonb
) returns bigint language plpgsql security definer set search_path='' as $edit$
declare j public.discord_message_jobs; total_chars integer;
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 if p_due is null or p_due<=now() or p_due>now()+interval '1 year' then raise exception 'Invalid scheduled time'; end if;
 if p_repeat is not null and p_repeat not between 1 and 168 then raise exception 'Invalid repeat interval'; end if;
 if p_title is null or char_length(trim(p_title))=0 or char_length(p_title)>256 or p_body is null or char_length(trim(p_body))=0 or char_length(p_body)>4000 then raise exception 'Invalid title or message'; end if;
 perform public.discord_check_style(p_style);
 select char_length(p_title)+char_length(p_body)+char_length(coalesce(p_style->>'author',''))+char_length(coalesce(p_style->>'footer',''))+
 coalesce(sum(char_length(f->>'name')+char_length(f->>'value')),0) into total_chars
 from jsonb_array_elements(coalesce(p_style->'fields','[]'::jsonb)) f;
 if total_chars>6000 then raise exception 'Discord embed exceeds 6000 characters'; end if;
 select * into j from public.discord_message_jobs where id=p_id for update;
 if not found or j.status<>'pending' or j.welcome_key is not null or j.reminder_key is not null or j.presentation ? 'type' or j.presentation ? 'preview' then
 raise exception 'This announcement is no longer editable. Refresh the scheduled list.'; end if;
 if not exists(select 1 from public.discord_bot_state s cross join lateral jsonb_array_elements(s.channels) c where s.heartbeat>now()-interval '3 minutes' and c->>'id'=p_channel and c->>'sendable'='true' and (not s.dry_run or p_channel='1172590527070351401')) then raise exception 'Channel unavailable or bot offline'; end if;
 update public.discord_message_jobs set channel_id=p_channel,title=p_title,body=p_body,due_at=p_due,repeat_hours=p_repeat,
 presentation=jsonb_set(j.presentation,'{custom}',p_style,true) where id=j.id;
 return j.id;
end $edit$;
revoke execute on function public.discord_edit_scheduled_message(bigint,text,text,text,timestamptz,integer,jsonb) from public,anon,authenticated;
grant execute on function public.discord_edit_scheduled_message(bigint,text,text,text,timestamptz,integer,jsonb) to authenticated;
