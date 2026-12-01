create function public.discord_preview_slash_data(p_action text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.is_lead(),false) then raise exception 'Leadership only'; end if;
 return public.discord_slash_data(p_action,'',null);
end $$;
revoke execute on function public.discord_preview_slash_data(text) from public,anon;
grant execute on function public.discord_preview_slash_data(text) to authenticated;
