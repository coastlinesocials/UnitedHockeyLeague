-- UHL database, part 17: tell a player when staff link their UHL career for them
create function public.notify_claim_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare nm text;
begin
  if new.status <> 'approved' then return new; end if;
  select name into nm from public.legacy_players where id = new.legacy_id;
  perform public.notify(new.user_id, 'claim', 'Your UHL history is linked: ' || nm, 'League staff linked it to your account.', 'player.html#' || new.legacy_id);
  return new;
end $$;
create trigger profile_claims_notify_insert after insert on public.profile_claims for each row execute function public.notify_claim_insert();
