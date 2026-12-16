## item_416_supervisor_card_on_the_nest_desk - Supervisor card on the Nest Desk
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 16:07:38

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: supervisor, card, nest, desk
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- The owner cannot see what the supervisor is doing from Nest; a supervising hub at rest was listed as needs you (2026-12-02).

# Scope
- In:
  - Mockups first as a crow ask with one board per option; build only the owner's pick.
  - States: idle, supervising N, needs you (only for a pending owner question).
  - Live children list, fix log, open a chat with the supervisor.
  - Uses the Nest design system and current theme; mouse first, overflow scrolls.
  - Owner pick 2026-12-09: the supervisor uses the owner's live droid (the Nest droid art), reacting to its state; next to it a plain status line: idle, supervising N, waiting for you, failed, limit reached (Jarvis keeps emotion in the face and plain words in the line, nexus #5).
- Out:
  - Other Desk cards.

# Acceptance criteria
- AC1: Owner picked a board before any build.
- AC2: With two live children and no question, the card shows supervising 2, not needs you.
- AC3: Verified live in Nest on laptop and phone.

# AC Traceability
- request-AC6 -> This backlog slice. Proof: AC1: Owner picked a board before any build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Primary task(s): `task_043_orchestrate_the_nest_supervisor_and_butler_split`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-15 Lane A run: skipped. AC1 needs the owner to pick a board first. Next step: mockup boards with the live droid and the status line, sent as a crow ask.
- 2026-12-15 Run on branch `item-416-supervisor-card` (not merged): AC1 boards built, build of the picked layout skipped until the owner picks.
  - Built: status line logic `tools/nest/src/data/supervisorCard.ts` with tests (AC2 case: two live children, no question = supervising 2); card `tools/nest/src/ui/SupervisorCard.tsx` in three layouts (A strip under the launcher, B side card above Detail, C dock above the panes) with the live droid, children list, fix log and Chat; Lab view `/lab?view=sup&opt=A|B|C`; render script `tools/nest/scripts/sup-card-mockups.mjs`.
  - Boards (gundam dark, laptop and phone, all five states): vault `CR-0W/Research/supervisor-card/{A,B,C}-{laptop,phone}.png`.
  - Not done: the crow ask itself (the run may not post), the Desk wiring of the picked layout, the data feed (supervisor state, owner asks, fix log are not served yet; only the chat thread is), AC3 live check.
  - Next: hub posts the ask with one board per layout; then wire the pick into Desk.tsx and add a supervisor status endpoint.
- 2026-12-15 Owner pick (ask af4543): option A, a small strip on the Desk. Detail (log, children, state like option C) goes in the chat pane where R4-VN lives. Option boards are shown in the Inbox, never as vault links. Next: a background run builds layout A plus the chat-pane detail, then drops B and C.
- 2026-12-15 Run on branch `item-416-supervisor-card` (not merged): built pick A plus the chat-pane detail, dropped B and C.
  - Desk: `SupervisorStrip` under the launcher (laptop) and under the header (phone): live droid, status line, up to four live children (a click opens the unit), Details opens the chat pane on the R4-VN thread (rail on laptop, sheet on phone).
  - Chat pane: `SupervisorDetail` above the R4-VN thread: droid, status line, children, fix log, own scroll.
  - Data: `supervisorViewOf` builds the view from the children registry named by Desk units and the asks Butler announced still open in the Inbox; a thread error reads failed. Tests: 733 pass, AC2 case covered.
  - Removed: Lab boards for B and C, `sup-card-mockups.mjs`. Added `scripts/sup-strip-check.mjs` (fixtures, gundam dark, 8 checks pass). Shots: vault `CR-0W/Research/supervisor-card/build-A/`.
  - Open: no core feed yet for the fix log or a usage limit (both stay empty). The gundam theme draws a hazard stripe and corner brackets around the strip; check whether the owner wants them off. AC3 live check needs a merge, a build and the deploy.

# R1 landing 2026-12-16
- Merged to main by 28404991 (branch item-416-supervisor-card). Left: core feed for the fix log and usage limit, gundam stripe check, AC3 live check after the Nest build.
- 2026-12-16 roadmap driver (road_003 R1): stays open: Desk strip on main; core feed for the fix log and limit still to build (road_003 R1).
- 2026-12-16 Run on branch `item-416-core-feed` (not merged): core feed for the fix log and the usage limit.
  - Core: `GET /api/supervisor/status` (read only, 404 without a supervisor). State: limit, then failed, then waiting (open supervisor asks), then supervising (live children from the children section), else idle. Fixes: last 20 lines of `local/state/supervisor/fixes.jsonl`, newest first. Limit: latest limit still on the session's account (`butler.Manager.Limits`, reset time from the limit text when it carries one), or a failure whose text is a limit. Failed: why the last start failed (`supervisor.Controller.Failure`). Go tests cover each state, the tail and the limit.
  - Nest: `supervisorStatus` on the data source (API and fixtures), polled every 15 s while visible. The fix log shows the Paris time, the action with its cause, and the child. The line reads `limit reached · back at HH:MM`, or `limit reached` when the reset is unknown. A feed failure reads failed. Same components and tokens, no new style. Vitest covers the fix log, both limit cases and a feed failure; the AC2 case stays green.
  - Picks: a new `/api/supervisor/status` route, since `/api/supervisor` already serves the thread. Nest keeps its own children and asks counts (they follow the Desk units); it takes only the fix log, limit and failure from the feed. The limit account is not shown on the strip.
  - Gundam hazard stripe and corner brackets around the strip: left as is, still for the owner to judge on the live check.
  - Open: the limit list lives in core memory and is lost on a core restart. AC3 live check after the merge, the Nest build and the deploy.

## Landed on main (2026-12-16)
- Merged in d5c4be03 and pushed; Nest rebuilt, crow-core restarted. `GET /api/supervisor/status` answers on the tailnet (state failed: the account sat under the 10% hub minimum, a true reading).
- Stays open for AC3 only: the look of the strip on laptop and phone. Review nits left for follow-up: log a ListAsks error, fallback limit `at` moves each poll, `readFixes` reads the whole file, day missing on older fix-log times.
