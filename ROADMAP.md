# UHL Development Roadmap

## December 4 staff workflow follow-up

### Ticket system and player identity workflow

- On the staff ticket detail view, make the submitting player's name a clickable link that opens the associated UHL player profile in a new browser tab or window, leaving the ticket open. Resolve by the linked account ID rather than the displayed Gamertag so name changes do not break the link. Authorized staff should be able to reach the existing name editing workflow directly from the profile; retain current edit permissions.
- Coordinate with the proposed Discord nickname synchronization so an approved website Gamertag or PSN ID change updates the linked member's server nickname. Both features are pending implementation.

## December 3 financial model decision — supersedes fixed-prize assumptions

Owner approved a variable prize pool funded by net actual team entry collections, rather than a fixed promised amount. Published payout percentages by placement must total 100% (or no prizes for an unfunded free event). Gross entries less redeemed credit discounts, actual refunds/chargebacks and payment/payout costs, plus confirmed additional funding, determine distributable proceeds. Do not subtract credits again from cash already collected net of discounts; avoid duplicate refund/chargeback accounting. Credits reduce the prize pool unless separately funded. Any guaranteed minimum is optional and requires explicitly committed funding; do not advertise an estimate as guaranteed. No live payment acceptance or prize distribution before PayPal approval and applicable requirements are satisfied.

Phase 1 on feature/plg-financial-settings-20261203: draft event financial configuration in the existing season creator/settings, free/paid type, CAD/USD, team entry fee in minor units, existing maximum teams plus minimum teams, payment deadline, planned supplemental funding and planned credit acceptance, validated placement percentages, illustrative net prize/payout calculator (not saved or tied to payment records). Database guard makes paid events draft-only. The existing free-event behavior is unchanged; minimum participation and funding enforcement are follow-up. No actual checkout, payments, financial ledger, real credit issuance/redemption or approved funding are represented by these settings. JS syntax and mocked form/calculator checks pass; database migration, browser and end-to-end tests remain outstanding.

Next financial phases: team readiness and owner payment lifecycle (roster freeze, invoice snapshot, payment reconciliation, disqualification, schedule gate); private My Account credit ledger and staff administration (disabled live issuance/redemption pending policy approval); owner Management Hub, financial dashboard, isolated dummy credit and mock payment fixtures, refunds and notifications. Add server-side financial ledger and cent-exact reconciled payout allocation; estimated/finalized public pool only from appropriate records. PayPal sandbox integration can follow later, live activation requires written approval. Do not implement the old fixed prize pool model by default.

## Current work list | December 3, 2026

This section supersedes older status labels and priority ordering below. Detailed requirements and policy decisions remain in [the December 2 development handoff](HANDOFF_2026-12-02.md) and [the Discord roadmap](discord-bot/ROADMAP.md). Implementation in GitHub does not establish production acceptance.

### Implemented baseline / verification outstanding

- Pro League ranking foundation: versioned configurable rules, rolling window, recent-event and best-N options, placement points, event weights, reviewed official/external results, CSV/JSON historical import, snapshots, public player/team rankings and top-six team rating. Ranking commits 1375e96d, c9ffc586 and ffbe8239 are in the repository; owner reports pushing the latest ranking update and viewing the interface. Initial scoring policy remains unpublished; no historical results assumed imported.
- Pro League event/team registration, custom clubs, offers, round robin, Swiss and manual schedules, box scores, separate staff portal; existing Discord role/channel sync and opt-in recruitment/notifications implemented. Verify actual lifecycle and Discord permissions.
- Scheduled Discord message editing merged (eedf42f9); verify deployment and editing/recurrence.
- Isolated 60-player/four-team demo workbench, native staff previews and Sixes lineup rehearsals implemented. Live transaction coverage is incomplete; no real accounts, rankings, payments or Discord effects from demos.
- Main UHL roster/cap/IR/transaction compliance and player-stat-free forfeits have implementation commits; the older pending labels below are historical. Test production behavior rather than rebuilding from scratch.

### Recommended next work (order proposed, not a new policy)

1. **Main UHL Season 9 launch readiness:** verify real EA connectivity after rotating the exposed credential; club/identity matching, lagout merge, manual reporting, forfeits, Game Day codes/server veto/lineups, compliance and transaction deadlines. Complete end-to-end rehearsal before January 27, 2027. Review the outstanding playoff/IR rules with leadership.
2. **Account security:** verify current implementation, then finish audited per-account-pair shared-IP review/dismissal/restore and young-account alert review; no automatic bans.
3. **Pro League release eligibility:** implement/verify the confirmed rule: 0 official event GP allows a different team but never any previous team in that event; 1+ GP after release ends event participation. Enforce atomically across offers, acceptance, staff additions and transfers; clarify exceptional departure scenarios.
4. **Discord:** verify PLG role sync, notifications, rejoin restoration and existing scheduled message editing. Implement the previously agreed sent-message embed editor (edit original bot-authored server posts without reposting); keep scheduled editing separate.
5. **Pro League competition lifecycle:** finish and test automatic registration/deadline validation, team readiness, roster locks, schedule publication, Swiss pairing/recovery, playoff brackets and completion/results as required; plan first pilot event. Inspect existing code before adding features.
6. **Payments:** settle PayPal Business provider approval, applicable competition requirements and owner-paid entry/refund/fixed-prize policies. Implement registration and payment windows, owner checkout, verified webhooks, payment reminders and disqualification/reconciliation in sandbox; no real-money collection before approval. Only then develop Sixes loyalty credits with private balances and funded redemption.

### Deferred ranking integration (owner requested later, December 3)

- Add Ranking Settings to Pro League event creation/editing, linked to the existing ranking engine rather than a second source of truth: ranked/unranked toggle, default 1.0x, 0.5x/1.0x/1.5x/2.0x presets and custom positive multiplier (zero/unranked excluded from points). Show weighting publicly. Staff retroactive changes require audit and recalculation/review of official results; preserve previously published snapshots.
- Add configurable optional event rating caps; keep enforcement disabled until leadership approves thresholds, treatment of unrated players, eligibility snapshot timing and prospective top-six roster checks. Open events remain unrestricted.
- Defer historical CSV/JSON result preparation/import, verification of external source permissions/identity and initial historical points until requested. Import tooling already exists; do not rebuild it or assume results have been loaded.
- Defer player profile rank cards/badges, dated movement indicators, ranking graphs, ranking-based group/tier/seeding integration, organization aliases/rebrand links and isolated ranking fixtures. Small roster/standings rank links already exist; verify them. Verify team historical event results presentation before further implementation.
- Before the first ranked event, approve and publish scoring rules and verify final-result staging, weighted calculations, snapshot/recalculation and official vs external data separation. A pilot may be unranked; historical imports need not block launch.

### Later backlog / policy decisions

- Native demo transaction adapters (draft, bidding, waivers, additional management flows), test-only rankings/credit/payment previews when those systems are ready.
- NHL/AHL affiliation and eligibility rules engine; performance-based management salary formula; final playoff policies; historical data enrichment and game logs.
- Tutorials remain intentionally removed until separately requested; retain the authoring facility.
- Optional Discord slash commands, advanced automation/recaps and moderation, plus general UI/accessibility/mobile polish.

## Future: Eligibility Rules Engine

**Status:** Backlog — deferred until league leadership determines the eligibility policy. No thresholds or classifications have been approved.

- Season-specific configurable rules for draft versus bidding eligibility and NHL versus AHL eligibility.
- Support career games, regular-season and playoff games, league-specific games, seasons played, previous-season participation, management history, and other approved criteria.
- Use verified linked historical records and live statistics, with duplicate game/account protection. Incomplete or unverified history should be flagged for staff review rather than treated as zero games.
- Treat acquisition eligibility (draft/bidding) and league-level eligibility (NHL/AHL) as separate classifications, with configurable interactions where the approved rules require them.
- Provide rule priorities, effective seasons, preview/dry-run assessments, explanations of matched criteria, audited staff overrides, and optional automatic classification at signup or verified history changes.
- Reassess safely without changing existing roster assignments, completed acquisitions, or staff overrides automatically. Confirm transition, promotion, demotion, and cross-league rules with leadership first.

**Example only:** More than 50 verified career games could qualify a player for bidding. The actual threshold, game scope, boundary treatment, NHL/AHL criteria, exceptions, and rollout timing remain to be decided. Do not implement or activate this engine until the rules are agreed.


## UHL Pro League: Self-service Open Events and Custom Teams

**Status:** Initial website framework committed. Pro League reuses UHL account identities but has separate event, team, roster, offer and staff tables so regular NHL/AHL operations are unaffected. No event has been seeded or activated.

- Event configuration: enable self-service team creation, registration window, team limit, roster minimum/maximum, management limits, salary/contract-free acquisition, player eligibility, roster lock, and release/reacquisition policy.
- A registered, eligible participant can create a team; provision an initially unnamed team and assign the creator as Owner atomically. Prevent duplicate ownership and concurrent duplicate team creation. A setup wizard collects unique event team name and abbreviation, required exact EA club name, and optional validated logo upload. Incomplete teams remain drafts and cannot be scheduled until ready.
- Owners can send management and direct player roster offers to eligible registered participants. Recipients explicitly accept or decline. Enforce roster and management limits, one active event team per player, and no salary/contract fields for salary-free events. Reuse existing notifications and Discord integrations where appropriate.
- Configurable release restrictions: choose no reacquisition by the releasing team or no further acquisition by any event team, with scope limited to that event and optional audited leadership override. Record durable release history and enforce the policy at offer creation and acceptance, direct staff adds, transfers, and roster mutations. Do not assume the precise restriction until leadership confirms it.
- Readiness checks: completed branding/club details, minimum roster, valid management, confirmation deadline; staff can inspect incomplete teams, approve if required, and manage exceptions. Schedule only ready teams.
- Optional future policies: team creation cap, team rename/logo deadlines, roster freeze, substitute rules, owner succession, team withdrawal, approval or moderation of logos/names, waitlist, and event-specific eligibility.
- Use server-side transactional checks and event-scoped permissions; prevent self-escalation, duplicate offers, roster overfill and cross-season effects. Existing NHL/AHL salary and acquisition systems must be unaffected.

The initial website implementation includes draft event creation, independent registration, team setup with custom logo upload, direct offers, roster limits, event-scoped release restrictions, staff-initiated deadline validation and round-robin schedule generation, and a separate Pro League staff portal. Website deployment and database testing are pending. Automated deadline execution, game reporting, results, playoffs, notifications, configurable staff permissions and event policy expansion remain follow-up work.

## Future: Pro League automation, payments and Discord

- Automate deadline closure, eligibility and minimum-roster validation, disqualification of incomplete teams, schedule generation, optional staff approval before publication, notifications, roster freeze, bracket generation and archiving. Define schedule format and game frequency with leadership before enabling automated runs.
- Optional free, per-player or owner-paid team entry. UHL retains no share of prize proceeds; distribute the net prize pool to winning owners or cover payment fees separately as approved. Record payer, payment state, receipts, verified webhook events, refunds, chargebacks, and staff-approved prize payouts. No real-money event until provider approval, applicable competition terms, and legal review are complete.
- Provider-independent payment integration; PayPal Business is the preferred automation candidate subject to written approval for paid esports competitions. Support manual confirmation if permitted, and configurable full or partial refund policies (e.g. team fails to reach six eligible players at registration deadline). Confirm responsibility for nonrefundable processing fees and owner distribution terms.
- Discord (deferred): keep all existing UHL categories, channels, roles and permissions as they are, including general chat. Do not create a separate 6s League category or restructure the server. Add only a Pro League category with announcements and participant chat (additional channels only if needed), plus a public Pro League looking-for-players channel in the existing general/community area. Registered free agents can use the public recruitment channel; grant Pro League participant access after a player joins an eligible team. Synchronize a separate Pro League Staff role from website staff assignments later. Preserve all existing UHL role access; preview changes before applying. No bot or server changes until requested.
- Branding: working name UHL Pro League; green and gold crest approved; matching portal and homepage styling implemented. Logo asset path: src/assets/proleague-logo.webp (copied to site/proleague-logo.webp by the build). Tentative advertised game nights Monday/Tuesday at 9 PM ET, not a confirmed event schedule.

## Pro League competition formats and player profiles

**Status:** Website and database code committed; deployment and functional acceptance testing pending.

- Competition settings: full and grouped round robin, manual custom schedules, fixed-round or qualification/elimination Swiss. Configurable series length (individual, two guaranteed games, best of 3/5/7), nightly capacity, repeat opponents, group assignment, initial seeds, points, tiebreaks and scheduled series gaps. Swiss batches may be paired after each matchup, game night or week, with automatic generation on finalized results and optional staff publication.
- Schedule creator validates teams, then generates or manually creates matchups. Staff can move unpublished matchups within configured slots; conditional best-of games are marked not required after a series is clinched. Swiss strict no-repeat pairing currently uses a greedy heuristic; a global matching solver, audited pairing overrides and recovery tools remain to be added if needed. Qualification thresholds are evaluated between batches. Playoff team count and series length are stored, but bracket generation and playoff game workflow are deferred.
- Pro League box scores link to the same player account UUID as UHL NHL without changing NHL statistics. Staff enter only participating players after a final score; public Pro League leaderboards and player career views read those finalized statistics. The profile has NHL / Pro League navigation, including linked historical careers. Team participation does not automatically count as a game played.
- Follow-up: test migration and all event formats in staging; check Swiss odd-team byes, no-repeat recovery, batch generation after finalized scores, series clinching, schedule moves, role access and career totals. Add automated EA/game-report ingestion, player game logs and career records as a later phase.


## Main UHL: roster, salary cap and transaction compliance

**Status:** Requirements captured; implementation pending. Applies to main UHL only, not the independently managed Pro League. Regular season rules only; playoff rules and performance-based salary formula deferred. All numerical limits and applicable deadlines configurable per season.

- Active roster minimum 12, maximum 15; IR maximum 3; training camp unlimited. Active contracts count against cap; IR, TC and waived players exempt. Trades, regular waivers, permanent callups and activations may temporarily exceed cap and roster size. Check actual compliance at every scheduled game start, retain timestamped snapshots, flag violations for staff review, no automatic punishment.
- Fixed management salaries on appointment: owner $0, GM $0, AGM $5M (configurable); former AGM retains assigned contract. Management follows normal weekly playing limits. Future performance formula separate, do not retroactively change contracts.
- Bidding: aggregate outstanding commitments cannot exceed available cap plus configurable $1M allowance. Winning bids may use that allowance; team must clear any overage before games. Recheck affordability when processing bids.
- Trades can be proposed, accepted and staff-approved outside processing window; queue separately until after conclusion of last game of league week and before noon Eastern on day of next week's first scheduled game. Final seasonal trade cutoff after week N-2 (e.g. after week 4 of 6, after week 5 of 7); same weekly noon cutoff; no further processing afterward.
- Regular waiver deadline before final regular-season week, with final ordinary claims resolved 24 hours before final noon Eastern roster lock. Conditional waivers only for teams whose successful final regular waiver claims cause active roster count to exceed maximum; permit only enough conditional demotions to remove the claim-caused roster excess, not unrelated changes. Proposed timing for Wednesday first game: ordinary submission cutoff Monday noon, final ordinary claims Tuesday noon, conditional submissions Tuesday noon to Wednesday midnight (00:00), claims through Wednesday noon, process and lock then. Midnight submission cutoff is a proposed default awaiting confirmation. Conditional claims require active roster space; proposed cap-space requirement also awaiting confirmation. Revalidate aggregate successful claims when processing; preserve waiver priority; no recursive conditional waiver rounds; successful conditional claims must be retained. Unclaimed players return to TC. No ordinary transactions after final roster lock; ECU game participation and approved IR placements with linked temporary IR replacements remain permitted under applicable eligibility rules through the end of the playoffs, including the Stanley Cup Finals. Manual staff override for banned-player replacements; require reason and audit record.
- IR requests require staff approval before first game of league week; full-week durations only, one or two weeks, maximum two total per player per season. Optional linked temporary IR callup from TC counts as active, normal contract salary, 3–6 games per week; returns to TC without waivers when approved IR expires and original player returns. Distinguish planned IR replacement minimum from general movement exemption. Waived and IR players ineligible for games. IR is an explicit exception to the final roster lock and remains available through the Stanley Cup Finals. Management must submit a legitimate reason and supporting player communication or other appropriate evidence; staff must approve before any IR status or replacement takes effect. Keep request evidence and deliberation private to authorized staff; record decision, applicable period, linked replacement, and audit history. No automatic approval. Prevent use as a discretionary roster upgrade: linked replacement is temporary, returns to TC without waivers, and original player is ineligible during approved IR. Additional post-lock/playoff IR restrictions, playoff duration and usage rules, and evidentiary standards remain to be finalized; do not assume regular-season weekly limits apply unchanged in playoffs.
- Regular roster/management weekly min 3 max 6; ECU weekly min 0 max 3; ECU stays on TC, does not count against roster or cap, actual games count for statistics. ECU appearances count toward combined six-game limit if permanently called up; totals follow player across teams, not reset by movement. Midweek roster movements exempt minimum for that week, maximum remains. Managers may plan lineups over limits with visible warnings, not hard-block preliminary scheduling. Clean weekly played/upcoming/total and season GP tally, actual game-time checks and week-end minimum reports. Staff override with explanation/audit.
- Staff compliance dashboard, manager cap/roster summary and bidding commitment view, deadline indicators, IR approval/usage tracker, weekly eligibility reports, game snapshots and documented overrides. Preserve Pro League's separate simpler direct offers/release rules, no main-league trade, waiver, salary, or roster-lock rules.

## Future main UHL statistics pass: forfeits

**Status:** Requested, deferred until statistics/game reporting pass. Winning management can submit a dedicated "Win via Forfeit" result. Record a 1–0 team result and standings outcome, explicitly mark as forfeit. Do not create player box scores, credit individual GP, goalie wins/shutouts, or any individual statistics or weekly game-limit appearances; no EA source record required. Existing result confirmation/review flow is proposed; verify final staff workflow. Include forfeit-specific checks in season and career aggregation to prevent any accidental player credits.

### IR expiration automation

Approved IR periods expire at noon Eastern on the calendar day following the last scheduled game of the final approved week. A scheduled database worker checks every minute, returns the original player to active status and any linked replacement to TC without waivers, and records an audit entry. The staff-only manual processor remains a fallback. The ending week's schedule must exist when submitting an IR request; the worker recalculates the expiration if scheduled games change, retaining the approved cutoff if the entire ending week is cancelled. A banned original player is not automatically activated. Supabase pg_cron deployment and functional tests pending.

## Future phase: NHL and AHL affiliation

**Status:** Requested; deferred. Do not implement or alter existing NHL, AHL or Pro League rules until the affiliation and movement rules have been agreed.

- Link a specific NHL season to its corresponding AHL season; define affiliated team pairs and independently managed season settings, schedules, standings and playoffs.
- Agree shared player identity, contracts and roster ownership, eligibility for NHL/AHL assignments, callups and send-downs, waivers, ECU appearances, IR replacements, cap accounting, transaction deadlines, and weekly game limits across both leagues. Define when movement is permanent or temporary and what happens when the leagues have different schedules or roster locks.
- Design management permissions, approvals, notifications, transaction logs, historical stats attribution and season rollover for linked and unlinked seasons. Verify that existing main UHL and separate Pro League workflows continue to work.
- No numerical limits or player movement policy are assumed; finalize these with league leadership before coding.
