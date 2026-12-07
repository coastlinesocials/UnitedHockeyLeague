-- News and media posts can be longer (8,000 -> 20,000 characters), so a full announcement fits in one post.
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%char_length(body)%';
  if c is not null then execute format('alter table public.posts drop constraint %I', c); end if;
end $$;
alter table public.posts add constraint posts_body_length check (char_length(body) <= 20000);
