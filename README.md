# United Hockey League (UHL)

The UHL website: EA NHL 6v6, Xbox and PlayStation.

## What's in here

| Folder | What it is |
| --- | --- |
| `site/` | The live website. Cloudflare serves this folder (settings in `wrangler.jsonc`). Right now it's the Season 9 signup page. |
| `supabase/migrations/` | Database setup, run in order (0001, 0002, ...). Each file adds tables plus their access lines and security rules. |
| `mockup/` | The full site design (every page, with sample data). Not deployed; it's the blueprint for what gets built next. |

## How it fits together

- **Website:** Cloudflare (Workers, static assets), connected to this repo. Every push to `main` goes live.
- **Accounts and data:** Supabase project `omgqsfevnsiuumpzkzty`. Players log in with Discord; one Discord account is one UHL account.
- **Keys:** only the Supabase *publishable* key lives in the site code. It's meant to be public; the database security rules protect the data. Never commit the secret key, the service_role key, the database password or the Discord client secret.

## Pushing changes (PowerShell)

```powershell
git add .
git commit -m "What changed"
git push
```

## Setup checklist

1. Supabase: SQL Editor, New query, paste `supabase/migrations/0001_accounts_and_signups.sql`, Run.
2. Cloudflare: Compute, Workers & Pages, Create application, import this repo. Project name `unitedhockeyleague`, build command empty, deploy command `npx wrangler deploy`.
3. Supabase: Authentication, URL Configuration. Set Site URL to the Cloudflare address (later the real domain) and add it under Redirect URLs.
4. Log in on the live site once, then make yourself Lead Founder (SQL Editor):

```sql
insert into public.staff (user_id, role)
select id, 'lead' from public.profiles where discord_name = 'YOUR DISCORD NAME';
```

## Opening or closing signups

```sql
update public.seasons set signups_open = false where id = 's9';  -- close
update public.seasons set signups_open = true  where id = 's9';  -- open
```

## Seeing signups

Supabase, Table Editor, `signups` (or ask Claude for a query that joins in gamertags and positions). A staff screen for this comes next.
