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


## Future: Self-service Open Events and Custom Teams

**Status:** Proposed; event policies and implementation to be approved. Reuse existing team, management, roster, offer and event-season systems rather than create disconnected accounts or rosters.

- Event configuration: enable self-service team creation, registration window, team limit, roster minimum/maximum, management limits, salary/contract-free acquisition, player eligibility, roster lock, and release/reacquisition policy.
- A registered, eligible participant can create a team; provision an initially unnamed team and assign the creator as Owner atomically. Prevent duplicate ownership and concurrent duplicate team creation. A setup wizard collects unique event team name and abbreviation, required exact EA club name, and optional validated logo upload. Incomplete teams remain drafts and cannot be scheduled until ready.
- Owners can send management and direct player roster offers to eligible registered participants. Recipients explicitly accept or decline. Enforce roster and management limits, one active event team per player, and no salary/contract fields for salary-free events. Reuse existing notifications and Discord integrations where appropriate.
- Configurable release restrictions: choose no reacquisition by the releasing team or no further acquisition by any event team, with scope limited to that event and optional audited leadership override. Record durable release history and enforce the policy at offer creation and acceptance, direct staff adds, transfers, and roster mutations. Do not assume the precise restriction until leadership confirms it.
- Readiness checks: completed branding/club details, minimum roster, valid management, confirmation deadline; staff can inspect incomplete teams, approve if required, and manage exceptions. Schedule only ready teams.
- Optional future policies: team creation cap, team rename/logo deadlines, roster freeze, substitute rules, owner succession, team withdrawal, approval or moderation of logos/names, waitlist, and event-specific eligibility.
- Use server-side transactional checks and event-scoped permissions; prevent self-escalation, duplicate offers, roster overfill and cross-season effects. Existing NHL/AHL salary and acquisition systems must be unaffected.

No functionality activated by this roadmap entry.
