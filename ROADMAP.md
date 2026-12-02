# UHL Development Roadmap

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
