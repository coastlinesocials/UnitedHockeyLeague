-- UHL database, part 7: application closing dates and the full set of ticket categories

alter table public.app_forms add column closes_on date;
update public.app_forms set closes_on = '2026-12-31' where id in ('s9-mgmt', 's9-staff');

alter table public.tickets drop constraint tickets_category_check;
alter table public.tickets add constraint tickets_category_check
  check (category in ('question', 'dispute', 'complaint', 'report', 'trade', 'account', 'position', 'other'));

-- Applications can't come in after a form's closing date
drop policy "Apply to an open form" on public.applications;
create policy "Apply to an open form" on public.applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'new'
              and exists (select 1 from public.app_forms f where f.id = form_id and f.is_open
                          and (f.closes_on is null or f.closes_on >= (now() at time zone 'America/New_York')::date)));
