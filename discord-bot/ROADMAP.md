# UHL Discord bot roadmap

## Deployed foundation
- Live bot heartbeat, Discord role/channel discovery and staff control centre.
- Season 9 registration and NHL team/management synchronization.
- Shared private League Management category; no individual team channels.
- Branded transactions, completed trade aggregation, message queue, scheduled and recurring delivery, logs.

## Current release (requires deployment and tests)
- Rich manual embed builder, colors, logo/thumbnail, author, footer, fields, images and reusable templates; recurring messages preserve style.
- Player DM master and type-level settings, private offer, registration, draft, bidding result, roster, trade, waiver alerts; optional generic bidding interest only, off by default.
- Test DM to signed-in leadership account only. Automated color/author/footer controls, optional website account links. No historical backfill.

## Next batch: public transaction type controls
- Add individual public announcement switches, independent of the master transaction switch and private DM settings.
- Separate owner/GM/AGM appointments, management changes/removals, trades, draft picks, bidding wins, signings, releases, waiver placement/claims/clearance, IR placement, IR activation, and training camp assignments. Allow staff to suppress routine roster moves (especially IR) without suppressing major transactions.
- Preserve existing settings on migration; no retroactive announcements. Check both event capture and delivery against the selected types. Keep pending/private and test-season events excluded.

## Backlog
- Advanced automated message layout and wording templates beyond current color/author/footer customization, role/user mentions with explicit authorization, more fields and advanced layouts.
- Create/edit roles, colors, configurable automatic mappings, channels/categories, permissions, manual player sync and searchable selectors.
- Deadline countdowns, draft/bidding/game night reminders, timezone-aware schedules, editing/pausing recurring messages.
- Temporary mutes, expiration, bans, suspension roles, moderation tools and history.
- Safe retries, staff failure alerts, detailed role audit history, missed-event recovery, duplicate prevention and emergency controls.
- Welcome messages and registration links, live registration counter, game night reminders, weekly standings/recaps, management reminders, slash commands for standings/rosters/schedules/stats, interactive buttons, configurable season rollover.
- Free Agent and other specialized roles only when requested; keep Discord simple.

## Release checks
- Apply new migrations before updating the worker. Existing live role and transaction settings are preserved.
- Test rich message and recurrence in the private test channel, saved template round trip and own-account test DM.
- Keep player DM master off until previews are verified; enabling it affects new events only.
- Generic bidding interest must never reveal team, amount, terms or count. Its individual switch is off by default.
- No automatic retries on ambiguous send failures; review logs manually.
