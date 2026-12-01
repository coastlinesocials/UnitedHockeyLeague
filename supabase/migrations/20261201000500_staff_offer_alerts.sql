-- When an owner (not staff) sends a GM or AGM offer, league staff get a notification,
-- and again when the player accepts, declines or the offer is withdrawn. Nothing comes out of nowhere.
create function public.notify_staff_offer() returns trigger language plpgsql security definer set search_path = ''
as $$
declare t record; who text; owner text; tag text; title text;
begin
  -- offers sent by staff already land with the staff member who sent them
  if new.sent_by is null or exists (select 1 from public.staff where user_id = new.sent_by) then return new; end if;
  select name, season_id into t from public.teams where id = new.team_id;
  if t.name is null then return new; end if;
  tag := case when public.season_is_test(t.season_id) then 'TEST: ' else '' end;
  who := public.player_name(new.user_id); owner := public.player_name(new.sent_by);
  if tg_op = 'INSERT' then
    title := tag || owner || ' offered ' || who || ' ' || upper(new.role) || ' of the ' || t.name;
  elsif new.status is distinct from old.status and old.status = 'pending' and new.status in ('accepted', 'declined', 'withdrawn') then
    title := tag || who || case new.status when 'accepted' then ' accepted ' when 'declined' then ' declined ' else '''s offer was withdrawn: ' end || upper(new.role) || ' of the ' || t.name;
  else
    return new;
  end if;
  insert into public.notifications (user_id, kind, title, body, link)
    select s.user_id, 'offer', title, case when tg_op = 'INSERT' then coalesce('Note: ' || new.note, 'Sent by the team owner from the Manager hub.') when new.status = 'accepted' then 'They''re on the team''s management and roster now.' else null end, 'admin.html'
      from public.staff s where s.role in ('lead', 'founder', 'commish', 'staff') and s.user_id is distinct from new.sent_by;
  return new;
end $$;
create trigger offers_notify_staff after insert or update of status on public.offers for each row execute function public.notify_staff_offer();
