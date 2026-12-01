-- Allow fixed hourly message recurrence, preserving existing daily and weekly intervals.
alter table public.discord_message_jobs
  drop constraint discord_message_jobs_repeat_hours_check,
  add constraint discord_message_jobs_repeat_hours_check
  check (repeat_hours between 1 and 168);
