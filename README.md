# United Hockey League (UHL)

The UHL website: EA NHL 6v6, Xbox and PlayStation.

## What's in here

| Folder | What it is |
| --- | --- |
| `site/` | The live website Cloudflare serves (built, don't edit by hand). |
| `src/pages/` | Every page's source (design templates with sample data). |
| `src/live/` | Live only pieces: the home page, Discord login, My account signup and the staff panel (`live.js`, `live.css`). |
| `src/assets/` | Shared files: page engine (`dc-lite.js`), league history data, team logos. |
| `tools/build.py` | Builds `site/` (live) and `mockup/` (sample data) from `src/`. Run `python tools/build.py`. |
| `supabase/migrations/` | Database setup, run in order (0001, 0002, ...). |
| `mockup/` | The full site with sample data, for reference. Not deployed. |

## Live vs mockup

- Pages built from real UHL history (record book, season archive, franchises, player archive and profiles, box scores) go live as they are.
- Pages that need a live season (standings, schedule, rosters and so on) show a "coming with Season 9" page until they're wired to the database.
- No sample data goes on the live site.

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

1. Supabase: SQL Editor, New query, paste each file in `supabase/migrations/` in order (0001, 0002, 0003...), Run each one.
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

## History claims

Every Season 1 to 8 player is in `legacy_players` (built from `history.json` by `tools/build_legacy_sql.py`, which writes `0003_legacy_players.sql`). Players search their old name on My account and press "That's me"; staff approve it under Staff panel, Profile claims. Approving links the old career to the account, and the player page shows a Verified badge.
