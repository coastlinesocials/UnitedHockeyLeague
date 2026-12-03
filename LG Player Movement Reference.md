# LG Player Movement Reference

Research and development reference for UHL NHL and AHL.
Prepared December 3, 2026.

## Purpose and source limitations

This document records the LeagueGaming (LG) player movement model discussed in the preceding research and translates it into a proposed UHL architecture for Claude to review. It is not an adopted UHL rulebook or a directive to implement LG's exact rules.

Primary source: [LeagueGaming Constitution, Article III](https://www.leaguegaming.com/esports/Leaguegaming_Constitution_Article_III.pdf), particularly sections 1 through 4. The preceding research also considered older league rulebooks and playoff rules. Older rules, particularly Amateur status, graduation and random assignments, may differ from the consolidated constitution. The numeric rules below are the findings reported in that research, not freshly reverified or approved UHL rules. Verify the applicable LG revision before relying on exact thresholds. LG's private database, assignment algorithm and authenticated management functionality were not available for inspection. The UHL design below is a proposed interpretation, not reverse engineered LG software.

## LeagueGaming structure

LG separates career classification, acquisition method, organizational rights, active roster assignment and eligibility.

- LGHL (NHL), LGAHL (AHL) and LGECHL (ECHL) form affiliated organizations.
- LGCHL (CHL) and LGNCAA (NCAA) operate as separate development organizations connected by player rights.
- UHL initially needs only NHL and AHL, while allowing future tiers without redesigning player rights.

### Reported LG eligibility and acquisition reference

| Rule | LG research finding |
| --- | --- |
| Veteran qualification | 27 NHL, 54 AHL, 54 ECHL, 72 CHL or 72 NCAA career games |
| Prospect draft qualification | 6 previous season CHL games or 10 NCAA games |
| Status graduation | Offseason only |
| Entry draft | Before bidding; two rounds |
| Drafted contract | Normally two seasons |
| Bidding minimum | $750,000 |
| Bid increment | $250,000 |
| Waiver period | Eight hours |
| Veteran late signup | Misses all bidding if registered after NHL bidding begins |
| Prospect bidding | CHL and NCAA acquisition sessions |
| Early bidless player | Assigned to training camp without late signup designation |
| Late signup player | Randomly assigned with additional restrictions |
| Veteran assignment salary | Career highest salary for late signups |
| Upper tier full time promotion | Veterans and draftees; late signup veterans excluded |
| Send down exemption | Eligible draftees within affiliated organization |
| Training camp promotion | Three games required before subsequent removal |
| ECU | Temporary appearance without active roster promotion |

Exact thresholds are LG reference values, not UHL policy. Different revisions have inconsistent calendar dates and bidding durations; avoid hardcoding those.

### Conceptual acquisition flow

1. Player signs up.
2. Determine career status, existing contract and organization rights.
3. Players under contract are retained subject to applicable rules.
4. Evaluate free agents for the entry draft.
5. Drafted players receive organization rights and exit the acquisition pool.
6. Undrafted eligible players enter sequential bidding pools: NHL, AHL and remaining eligible tiers.
7. Successful bidders acquire player rights; the player exits future pools.
8. Timely players who go bidless enter training camp assignment.
9. Late registrations follow a separate assignment pathway with additional restrictions.

## Proposed UHL architecture for Claude

### Objective

Audit the existing UHL website and database architecture and determine how to implement a comprehensive player allocation, eligibility and movement system inspired by LG. Focus on traditional UHL NHL and AHL. Pro League remains a separate competition system.

Do not automatically adopt LG's numerical thresholds, salaries, roster limits or deadlines. Make them configurable by UHL administrators. Preserve existing Season 9 functionality and rules unless explicitly approved.

### 1. Player classification

Player classification must be separate from acquisition and current playing tier. Store independent attributes.

| Attribute | Example |
| --- | --- |
| Career classification | Veteran, Prospect |
| Seasonal designation | Drafted, Random Assignment |
| Acquisition method | Bidding, Draft, Assignment, Contract Renewal |
| Original acquisition tier | NHL or AHL |
| Current active tier | NHL or AHL |
| Organization rights | Parent organization |
| Training camp rights | Assigned organization |
| Contract salary | $1,500,000 |
| Contract expiration | Season 10 |
| Current roster status | Active, Training Camp, Waivers, IR |
| Protection status | Protected or Unprotected |
| Eligibility restrictions | Callup or transaction restriction |

A Veteran acquired through AHL bidding may subsequently play in the NHL following promotion while retaining the original AHL acquisition record. Movement must not overwrite original acquisition information.

### 2. Career status and graduation

Create a configurable classification system. Administrators specify how many official career games at each tier are required to graduate from Prospect to Veteran.

Support:

- Separate career game totals per tier and previous season game totals.
- Active roster games versus ECU appearances.
- Configurable inclusion of playoff games.
- Historical UHL participation.
- Staff approved status exceptions.
- Automatic offseason eligibility calculations and a preview of status changes.

Calculate status before acquisition sessions and preserve it during the season unless an authorized correction is required. Historical participation is incorporated only where records and player identity are verified.

### 3. Season registration

Record registration timestamp, position, calculated status and relevant contract information. Determine acquisition pathways automatically.

Possible outcomes:

- Returning player under contract.
- Draft eligible free agent.
- NHL bidding eligible free agent.
- AHL bidding eligible free agent.
- Late signup requiring random assignment.
- Ineligible due to suspension, ban or another restriction.

Do not use a single manually selected eligibility field. Players can qualify for multiple future sessions but should be available only in their currently active eligible session. Evaluate registration cutoff separately for each classification. For example, UHL could require Veterans to register before NHL bidding to qualify for subsequent AHL bidding, while Prospects may have a different deadline. These are configurable policies.

### 4. Offseason workflow

Proposed configurable phases:

1. Previous season completion.
2. Player classification and eligibility review.
3. Registration for the upcoming season.
4. Management appointments.
5. Contract renewals and roster retention.
6. Offseason transaction window.
7. Entry Draft.
8. Drafted player placement.
9. NHL bidding.
10. AHL bidding.
11. Assignment of remaining eligible players.
12. Final roster compliance review.
13. Regular season begins.

Allow administrators to open and close phases independently, with automated transitions where appropriate. Prevent actions incompatible with the active phase.

### 5. Entry Draft

Independent acquisition process before bidding. Configurable rules:

- Eligible classifications.
- Minimum previous season games and minimum/maximum career games.
- Whether players must finish the previous season on active roster or training camp.
- Current season registration requirements.
- Position restrictions.
- Rounds, number of picks, order and lottery.
- Drafted salary structure and contract length.
- Management eligibility.
- Maximum picks an organization may hold.

Draft picks are independent assets with original and current ownership. A draft selection must atomically record the pick, assign organization rights, create the contract, apply the drafted designation, remove the player from all other acquisition pools, record the transaction and arrange notifications after commit.

Parent organization may then place the drafted player on its NHL roster, AHL roster or training camp subject to configured rules. Active roster placements consume applicable cap and roster capacity before bidding. Undrafted players proceed to their next eligible pathway.

### 6. Bidding

Sequential tier sessions: NHL followed by AHL initially. Each has independent:

- Start and end times.
- Eligible player pool.
- Minimum salary and bid increment.
- Bid expiration timer and final bidding restrictions.
- Roster and salary cap requirements.
- Authorized management.
- Staff correction and review tools.

Calculate available spots and cap before bidding, including management contracts, retained players and drafted players as applicable. Leading bids reserve relevant salary and roster capacity so managers cannot overcommit simultaneously. Release reservations when outbid.

At bid expiration, finalize the winning bid, create the contract and assign the player to the winning team. Remove the player from future pools. Successful bids are binding, subject only to authorized staff corrections. Validate on the server; explain restrictions in the interface. Handle concurrency atomically to prevent duplicate contracts, invalid bids and cap violations.

### 7. Movement between bidding sessions

Players receiving no successful NHL bid should automatically enter AHL bidding if classification permits. Preserve original registration timestamp and status; no new signup.

Example:

1. Player A registers before NHL bidding.
2. Player A is not drafted.
3. Player A receives no NHL bid.
4. Player A becomes eligible for AHL bidding automatically.
5. Player A receives a winning AHL bid.
6. Player A joins that team on the finalized contract.
7. Player A is removed from random assignment and subsequent acquisition pools.

Players going bidless in both sessions are evaluated for training camp assignment.

### 8. Random Assignment

Distinguish two groups.

**Group A: Timely eligible players who went bidless.** Registered before applicable deadlines, participated in normal acquisition, but not selected. Assign training camp rights after their final eligible session. Do not automatically impose late registration restrictions.

**Group B: Late registration players.** Registered after the applicable acquisition deadline. Bypass affected sessions and enter separate assignment. Configure different salaries, destinations, full time callup eligibility, ECU eligibility, renewal eligibility, waiting periods and assignment deadlines.

**Assignment engine:** independent of bidding. Potential UHL algorithms include completely random, balanced by training camp population, balanced by position or weighted allocation. These are proposed options, not claims about LG's exact algorithm.

Record method, eligible destinations, resulting organization and timestamp. Preview bulk assignments before processing. Manual exceptions require reasons. Repeated execution must not assign players twice.

### 9. Organization rights and affiliations

Support season specific NHL and AHL affiliations. Example: Vancouver Canucks organization with NHL active roster, AHL affiliate active roster and organization training camp.

An organization can control rights without an NHL roster placement. Rights ownership is separate from active roster placement. Movement among NHL, AHL and training camp must not create duplicate contracts or active roster memberships. Preserve historical affiliation records. Allow future tiers without redesigning rights.

### 10. Training camp

Training camp players belong to an organization but do not occupy ordinary active roster positions. Potential eligibility includes emergency appearances, full time promotion, rights trades, replacements and future development games.

Do not automatically apply full time weekly scheduling obligations. Preserve salary, acquisition source, contract term and restrictions.

### 11. Full time promotions

Full time callup creates an active roster placement. Validate:

- Organization rights and player classification.
- Original acquisition method and destination tier eligibility.
- Random Assignment restrictions and protection status.
- Roster capacity and salary cap.
- Scheduled games and games already played that week.
- Transaction deadlines, suspensions and bans.
- Minimum time or games before another movement.

Distinguish training camp promotion from affiliate active roster promotion because requirements and implications for the losing team differ. Update active roster membership while preserving the contract and transaction history.

### 12. Send downs and waivers

Movement down a tier may require waivers. Configure waiver eligibility by classification, drafted status, acquisition method and contract status.

Workflow:

1. Management submits request.
2. Server validates eligibility.
3. Player becomes unavailable for games while on waivers.
4. Eligible teams claim.
5. Waiver period expires.
6. Select winning claimant by configured priority.
7. If claimed, transfer relevant rights and contract.
8. If unclaimed, move to configured affiliate or training camp.
9. Record transaction and notify affected parties after commit.

Configure claim priority, duration, waiver limits, withdrawal restrictions and whether a claimed player must play before being waived again. Distinguish ordinary waivers, direct exempt send downs and complete removal from the league.

### 13. Emergency Callups (ECU)

An ECU is a temporary appearance, not a full time roster transaction. Rights, active roster status and contract remain unchanged.

Validate current active tier, organization rights, career classification, acquisition designation, weekly/seasonal/playoff ECU usage, position eligibility, scheduling conflicts, suspensions and bans.

Track ECU usage by player and season, not merely current team. Trades and movements must not automatically reset ECU usage.

### 14. Protected players

Optional lower tier protection system to prevent excessive loss of players to upper tier promotions. Configurable:

- Protected players per team and eligible acquisition methods.
- Automatic management protection.
- Expiration and voluntary waiver of protection.
- Whether trades or waivers remove protection.
- Maximum simultaneous promotions from a lower tier team.

Protection may prevent full time promotions without preventing ECUs, as policy permits.

### 15. Contracts and offseason retention

Maintain contracts independently from registration and roster placement. Include player, acquiring organization and tier, original/current salary, start/expiry season, acquisition method, renewal history, drafted restrictions and waiver exemptions.

Review expired contracts in offseason. Allow eligible renewal offers before draft and bidding if policy permits. Configure renewal limits, salary increases and maximum contract length. Accepted renewals remove players from applicable free agent pools.

### 16. Trades and player rights

Distinguish trades involving active roster players, training camp rights, drafted players, draft picks, multiple assets and affiliated organizations.

Validate ownership, acquisition restrictions, protection, management permissions, transaction windows and pending transactions. Lock assets against incompatible transactions while a trade is pending. Transfer all assets atomically on approval or reject the entire transaction. Classification, contract history and ECU usage survive trades.

### 17. Centralized eligibility engine

Implement server side checks instead of duplicating eligibility logic across pages.

Potential checks:

```text
can_enter_draft
can_enter_bidding
can_receive_bid
can_be_randomly_assigned
can_join_active_roster
can_be_promoted
can_be_sent_down
can_be_waived
can_be_claimed
can_ecu
can_be_traded
can_be_protected
can_be_resigned
can_play_game
```

Return eligibility, human readable explanation and machine readable reason code.

Example:

```text
Eligible: No
Reason: Player registered after NHL bidding began.
Reason code: LATE_REGISTRATION
```

Use consistently in staff panel, Management Hub, profiles, bidding, draft and lineup systems.

### 18. Staff administration

Centralized eligibility and movement page covering:

- Registered players and current/projected classification.
- Career games by tier.
- Draft eligible players.
- NHL and AHL bidding eligible players.
- Late registrations, bidless players and unassigned players.
- Contract rights, callup restrictions, protection and active transaction restrictions.

Preview effects of rule changes before applying. Manual overrides require administrator identity, timestamp and reason. Support appropriate bulk actions.

### 19. Player and management interface

Players see status and pathway on their profiles. Example:

| Field | Value |
| --- | --- |
| Player classification | Prospect |
| Draft eligibility | Eligible |
| NHL bidding | Ineligible |
| AHL bidding | Eligible if undrafted |
| Current contract | None |
| Current assignment | Awaiting Draft |

Managers see eligibility indicators beside players in acquisition pools and training camp. Explain unavailable actions rather than requiring manual eligibility calculations.

### 20. Discord integration

Potential notifications:

- Draft eligibility and selection.
- Bidding acquisition.
- Random assignment.
- Promotion, waiver placement, claim and send down.
- Trade.
- Contract renewal offer.
- Organization or active team change.

Only send notifications after a successful database commit. Sync existing roles with actual website status. Demo and test environments must not generate real player notifications.

### 21. Testing scenarios

| Scenario | Expected behavior |
| --- | --- |
| Veteran receives no NHL bid | Moves into eligible AHL bidding |
| Prospect drafted | Removed from free agent acquisition pools |
| Prospect undrafted | Moves to next eligible pool |
| Late registration | Restricted assignment pathway |
| Timely signup goes bidless | Ordinary training camp assignment |
| Drafted player placed in AHL | Appropriate AHL roster capacity consumed |
| Training camp player promoted | Active roster membership without duplicate contract |
| Protected player targeted for promotion | Rejected unless authorized exception applies |
| Player clears waivers | Moves to configured affiliate or training camp |
| Player claimed | Rights and contract transfer correctly |
| Player traded after using ECUs | ECU usage unchanged |
| Two managers bid concurrently | Only valid server accepted bids recorded |
| Assignment job reruns | No duplicate assignments |
| Player banned during pending transaction | Eligibility rechecked before completion |
| New season begins | Historical contracts and movement records retained |

### 22. Development instructions

Audit existing UHL code, migrations and functions first. Determine what already exists and what requires changes. Preserve Season 9 rules and functionality unless explicitly approved. Do not automatically implement LG's precise numerical rules.

Return a proposed implementation plan identifying:

- Existing and missing functionality.
- Required database changes.
- Staff Panel changes.
- Management Hub changes.
- Player profile changes.
- Discord integration.
- Dependencies and implementation order.
- Outstanding UHL policy decisions.

Do not deploy until proposed architecture and rule settings are reviewed.

## Outstanding UHL policy decisions

| Decision | Question |
| --- | --- |
| Prospect status | What qualifies someone as a new or developing player? |
| Veteran graduation | How many NHL or AHL games are required? |
| Draft eligibility | Do previous UHL seasons qualify players? |
| Draft contracts | One season or two? |
| Affiliations | Does each NHL team have one permanent affiliate? |
| Random Assignment | Completely random or balanced by training camp size? |
| Late signups | What restrictions differ from timely bidless players? |
| Assignment salary | League minimum or historical salary? |
| Protected players | How many can an AHL team protect? |
| Promotions | How many players can an NHL team take from its affiliate? |
| Retention | How many players can management retain each offseason? |

## Final note

The intent is to establish a flexible eligibility and player rights architecture, not recreate LG wholesale. UHL already has substantial transaction infrastructure, so audit and extend existing functions where practical. All proposed rules and examples require UHL policy review before implementation.
