## item_499_one_landing_ask_per_finished_work - One landing ask per finished work with its buttons
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Finished work that is not on main raises one ask in Desk, with the buttons that finish it. One tap lands a personal branch; a work branch goes to its MR.
- Keywords: desk, land, merge, push, needs you, run, buttons, inbox
- Use when: changing what a finished run asks of the owner or how its branch reaches main.
- Skip when: changing automatic landing of autopilot runs (item_275).

# Problem
- A finished run asks twice. Desk offers Push for the branch, then the same row returns as "1 commit on <branch>, not on main".
- The second ask has no button. `unshipped` in `tools/crow-core/internal/work/work.go` returns before it builds an action when nothing is left to push, and `rowAct` in `tools/nest/src/screens/Desk.tsx` only knows Push. The owner has to ask the butler for every merge.
- Open on that row leads back to Desk, not to the run (owner, 2026-12-22, item_275 run).

# Scope
- In: personal repos. One ask, "Ready to land: N commits on <branch>", with **Land on main** and **Keep on branch**. Land reuses `land.Land` of item_275 (rebase, repo check, fast-forward, pre-push check, push, local main). No separate Push of the branch is asked first.
- In: Land works for any finished run of a personal project on the owner's tap, whatever its label. The automatic landing flag and the `autopilot-` label filter only apply to the tick.
- In: the confirm sheet lists the commits that reach main, including other unpushed commits of local main.
- In: a stopped landing keeps the same row, names the step and the reason, and offers **Retry landing**, **Fix in a session** and **Keep on branch**.
- In: work repos. Never landed. An unpushed branch offers Push, a pushed branch without an MR offers **Open MR** (repo session with the mr skill), and a branch with an open MR files the run done because the MR row carries on.
- In: every "needs" row of a finished run has at least one action that resolves it. Its Open, from any screen or notice, selects that run in Desk with its report.
- In: the core notice names the same action as the button.
- Out: switching automatic landing on, conflict resolution, merging work MRs.

# Acceptance criteria
- AC1: A finished personal run with commits off main shows one row with Land on main and Keep on branch, pushed or not.
- AC2: One confirmed tap puts the commits on local and remote main. The row turns done with the landed commit and no second ask appears.
- AC3: A stopped landing leaves main untouched and shows step, reason, Retry landing, Fix in a session and Keep on branch.
- AC4: The land endpoint refuses a work project, an unknown run and a second landing while one runs. A long check does not block the request or the page.
- AC5: Work repos follow Push, then Open MR, then done once the MR exists.
- AC6: A test walks every state a finished run can take and fails when a needs row has no resolving action.
- AC7: Open on such a row or notice selects the run itself.
- AC8: Go tests use fake repos and remotes. Nest tests cover the buttons. Screenshots show the row, the confirm sheet and a stopped landing.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Owner, 2026-12-22: "make sure the landing flow of any work is clear and not 20 different asks to me and each ask actually has buttons for me to answer and act on".
- Built on branch `item-499-one-land-ask`, on top of `item-275-land-stage` (item_275). Follows item_391 (Push and Keep local).

# Progress
- Branch `item-499-one-land-ask`, on top of `item-275-land-stage`. All AC met on the branch. On main since 2026-12-22.
- AC1: `unshipped` returns a Land block for a personal run, pushed or not (`internal/work/unshipped_test.go`). Desk shows Land on main and Keep on branch (`Desk.test.tsx`, "One ask per finished run"). Commits 54363b45, ca69c11a.
- AC2: `TestLandRunLandsOnMain` (`internal/api/land_run_test.go`): local and remote main equal the tip, outcome landed, row "run done, landed on main as <sha>". Commit cd1f2926.
- AC3: `TestLandRunStopped`: main untouched, row names step and reason. Desk shows Retry landing, Fix in a session, Keep on branch. Commits cd1f2926, ca69c11a.
- AC4: `TestLandRunRefusals` (work 403, unknown 404, busy 409), the 202 reply while the check is held, `TestTickSkipsABusyProject`, `TestFindRefusals`. Commit cd1f2926.
- AC5: unshipped cases for work runs (Push, Open MR, done with MR open), `push_run_test.go`, Desk Open MR tests.
- AC6: `TestFinishedRunNeedsAreResolvable` walks every finished run state and fails on a needs row without an action.
- AC7: Inbox `workHref` sends a run to `/desk?unit=run:<id>`; Desk test selects the run. Core notices name the Desk action (hubfeed `shipping`, `bin/crow-runs shipping_note`, commit 0e17ea82).
- AC8: fake repos and remotes in Go tests; Nest tests (890 pass). Shots in the vault `CR-0W/Research/item-499-landing/` (`desk-land`, `desk-land-sheet`, `desk-land-stopped`, 1440x900 gundam dark), reproducible with `scripts/shots.mjs --only=desk-land,desk-land-sheet,desk-land-stopped`.
- Open: "Push all" in Desk only covered personal runs and no longer shows. Core notices have no Nest link yet.
- Follow-up, on main 2026-12-22 (9c7cd509): the Inbox carries the same actions, Land on main, Retry landing, Fix in a session, Keep on branch and Open MR, on laptop and phone.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T09:41:35.300646+00:00 | cdx | 429640d0849c4628bbd71cd1d68bc6d1 | item-499-one-land-ask | succeeded |  |  |

