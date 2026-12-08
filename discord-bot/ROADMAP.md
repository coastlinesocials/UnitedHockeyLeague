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

## Next batch: welcome and onboarding
- Configurable welcome message on Discord member join, using a channel selected by name, UHL branding, concise important league information and a link to the configured official website and registration page.
- Optional private welcome DM, separate from the existing signup confirmation DM. Default private welcome off to avoid duplicate messages; skip bots and do not backfill existing members.
- Website editor for welcome copy, color, logo, destination and on/off settings; test preview without a real member join. Verify GuildMembers privileged intent in the Discord developer portal before enabling.
- On actual website registration, retain the existing private registration confirmation and provide relevant account/next-step links. Never imply a team assignment or approval that has not occurred. Verify real signup events and deduplication separately from the test DM.

## Backlog
- Advanced automated message layout and wording templates beyond current color/author/footer customization, role/user mentions with explicit authorization, more fields and advanced layouts.
- Create/edit roles, colors, configurable automatic mappings, channels/categories, permissions, manual player sync and searchable selectors.
- Deadline countdowns, draft/bidding/game night reminders, timezone-aware schedules, editing/pausing recurring messages.
- Temporary mutes, expiration, bans, suspension roles, moderation tools and history.
- Safe retries, staff failure alerts, detailed role audit history, missed-event recovery, duplicate prevention and emergency controls.
- Live registration counter, game night reminders, weekly standings/recaps, management reminders, slash commands for standings/rosters/schedules/stats, interactive buttons, configurable season rollover.
- Free Agent and other specialized roles only when requested; keep Discord simple.

## Release checks
- Apply new migrations before updating the worker. Existing live role and transaction settings are preserved.
- Test rich message and recurrence in the private test channel, saved template round trip and own-account test DM.
- Keep player DM master off until previews are verified; enabling it affects new events only.
- Generic bidding interest must never reveal team, amount, terms or count. Its individual switch is off by default.
- No automatic retries on ambiguous send failures; review logs manually.

## Phase 3 implementation (deployment and verification pending)
- Transaction type settings, default suppression of IR, activation and camp; activation log does not identify the prior status, so one shared activation switch.
- Welcome editor, fixed test channel preview, official website/account/rules link buttons, member join deduplication. Enable Server Members Intent in Discord developer portal and BOT_MEMBER_INTENT=true in the bot environment only after successful deployment. Optional welcome DM deferred; signup DM remains separate and improved.
- Administration tab: linked player search, Discord member role inspection, ordinary role creation/name/color changes, private text channels/categories, rename, basic view/send permission edits, team mapping changes while sync disabled, manual ordinary role assignment, immediate reconciliation and job history.
- Existing privileged roles and League Management channels are protected. No deletion, elevated permission editing, or automated migration of retired mapping roles. Global registration/owner/GM mapping changes and more comprehensive automatic role audit history remain backlog.

## Next push: management transaction accuracy and deduplication
- Production example Nov 30: TheBossNYC named GM of Vegas Golden Knights generated both Management Update and Roster Addition (staff). Treat the automatically created staff roster spot as part of the management appointment, not a separate public signing; likewise review management-related roster removals and private DM duplicates. Preserve genuine independent roster moves.
- Distinguish accepted management offers from direct staff appointments, role changes, resignations and removals using authoritative offer/management records or structured event context, not guesswork based on player names. Publish only after the offer is accepted and the appointment succeeds; pending offers stay private. Example: 'TheBossNYC has accepted an offer to become General Manager of the Vegas Golden Knights.' Direct appointments retain accurate appointment wording. Spell out Owner, General Manager and Assistant General Manager in public announcements.
- Verify each management workflow, including existing roster players, newly added staff roster players, replacement and removal, against public transaction filters and player DM settings. One logical appointment announcement per completed action, preserving team branding and no backfill.

## Welcome delivery correction
- Welcome on joining Discord is private DM only, independent of registration confirmation and the player transaction DM master switch. No public welcome channel or fallback. Existing channel welcomes are retired and disabled on migration; explicitly activate private welcome after testing to own account. Closed DMs are recorded as delivery failures. No backfill. Management transaction wording/deduplication remains the next separate task.

## Phase 3.2 / Phase 4 initial release (pending live verification)
- Structured accepted-offer and direct-management events; suppress secondary staff roster writes and management departures caused by roster moves. No-op role changes do not announce. Accepted-offer confirmation uses existing offer DM switch. Departure wording is neutral unless the source records a specific reason.
- Specific transaction titles and bold known player/team/role names. Existing completed-trade two-team embeds are unchanged.
- New Reminders tab: game night, management lineup, bidding close, registration close, draft start, and first published regular-season game. Rules disabled by default, selectable channels, minute-based lead time, upcoming preview, browser-local manual dates, Discord localized timestamps, no historical backfill, deduplication and validation before send. Registration and draft timestamps are configured here because the season/draft schemas do not yet provide them. Bidding/game dates are source-driven.
- Deferred: opening reminders, weekly recaps, registration milestones, multi-offset countdowns, timezone-aware editable recurring manual messages, comprehensive live transaction testing and player-specific lineup DMs.

## Future: Discord member directory and server cleanup
- Leadership-only directory using live guild membership, including members without linked website accounts. Display username, Discord ID, configured verification role status, linked account status, server join date and current roles; support search, role filters and join-date sorting.
- Review unverified accounts for server cleanup independently of recruitment campaigns. Protect bots, leadership/staff, registered players and other configured protected roles. Recheck current membership, roles, registration and bot permissions immediately before any removal.
- Require explicit selection, dry-run preview and confirmation before kicks; keep an audit record of actor, target, time and outcome. No automatic pruning, no bans by default, and no action on historical records.
- Keep member-directory data separate from campaign recipient selection; do not bypass recruitment consent or opt-outs. Deferred until requested; no implementation or removal authorized by this roadmap entry.
