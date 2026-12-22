## req_087_see_core_decisions_quota_blockers_and_a_fuller_queue - See core decisions and quota blockers, and keep the queue full
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:02:03

# AI Context
- Summary: Nest shows what core decides (held, refused, started) and every usage blocker, and the workflow keeps the queue used across projects, quotas and tasks.
- Keywords: nest, desk, ops, core, tick, held, quota, accounts, queue, usage, blockers
- Use when: designing Desk or Ops changes about queue state, account limits or core decisions.
- Skip when: the change is about a single run's content.

# Needs
- The owner sees what core decides and why: a mission held, a dispatch refused, a run started, and on which account.
- Every blocker caused by usage is visible where the work sits: account out, weekly limit near, no allowed account free, and when it frees.
- The queue is used: work waits for a reason the owner can read, and free capacity is filled from Ready items across projects.
- Desk and Ops are rethought (workflow and UI/UX) to give more information and handle projects, quotas and tasks better.

# Context
- 2026-12-10, owner ask after the workflow-audit mission was created.
- Case 1: mission 20261210-plan-workflow-audit was created at 17:08 and held on every tick ("<main account> is out (5h limit, resets 18:30). No allowed account is free"). Nest showed nothing: no inbox row, no held state, no reason. Only journalctl --user showed it.
- Case 2: the hub session 2459321 failed at 15:29 on the main account's 5h limit, but the Desk still showed it as working in the moving pane.
- Case 3: the godot Phase 1 run was launched with a raw cdx call from a repo session, on rk1 with 1% weekly quota left. The Desk row has no run id and an empty detail.
- Case 4: the queue was underused today (1 of 2 slots busy most of the afternoon).
- Case 5: the queued weekly slides run (q-20261210-172020-0456) started only at 20:27 because the machine slept from 18:30 to 20:27. It then failed with rc 1 two seconds after the workflow-audit run took the cr-0w checkout, very likely cwd_busy, and the queue log kept no reason. Nest said nothing.
- Case 6 (2026-12-11): the rerun weekly slides run (b6a33b2f) ended blocked. Its sandbox refused writes to the vault rollup path (`CR-0W/Rollups/`) and to `local/state/shots/weekly-wNN/`, and it could not read Jira (no Atlassian MCP, keyring lookup needed approval) or mail. A background weekly run needs write access to the vault rollup path, the slides folder (`10 Work/6 Management/`) and `local/state/shots/`, plus Jira read (keyring token, `secret-tool lookup service crow-jira`) and Graph mail read (`bin/crow-today` token), whitelisted for that run kind. Without it, Thursday's timer fails the same way. The W50 slides were finished in a supervised session.
- Case 7 (2026-12-11): both cr-0w missions (workflow audit, Desk/Ops design) sat in Needs you after a usage limit cut their v6 runs, with every question already answered. The owner read them as stuck sessions: the mission detail looks unlike a session, its transcript is a terminal in a tiny box, and there is no message box. Desk does not tell missions, runs and sessions apart. The owner does not know which kind to use when, or which one Butler should create. Owner input for both this design and the workflow audit (roles and kinds).
- Case 8 (2026-12-11): item_421 runs blocked twice. 3e76a299: the run allowlist refused `git worktree add`. 53f6685d (`--isolate`): bwrap failed (uid 0 without CAP_SETFCAP), so the run had no shell. The supervisor (R4-VN) diagnosed both but acted on neither: it did not create the worktree or re-dispatch without `--isolate`, though item_414 scopes worktree fixes in. Butler had no channel to hand it the fix. Two queued hand-offs (q-20261211-100203-6d67, q-20261211-100206-a473, then q-20261211-101330-8fe7) also vanished from the launch queue without starting. Owner direction: Butler is the owner's single chat and passes orders to R4-VN, and R4-VN acts on hub-side blockers itself.
- Account policy lives in local/accounts.yaml (some accounts never, one ask-first and work only).
- Related: mission 20261210-plan-workflow-audit (agent roles, rules and links across projects). This request is the Nest and core visibility half.

# Acceptance criteria
- AC1: A held or refused mission or dispatch shows on the Desk with core's reason and the time it can start.
- AC2: Desk and Ops show per account: state, % left (5h and week), reset time, policy, and what waits on it.
- AC3: A session or run stopped by a limit shows as failed or blocked with the reset time, never as working.
- AC4: Ops shows the queue with why each item waits, and free slots against Ready items across projects.
- AC6: Desk shows the kind of each unit (mission, run, session) at a glance, and the mission detail shows its transcript at full size with a way to message it.
- AC7: One plain guide, shown in Nest and followed by Butler, says when to use a mission, a background run or a session.
- AC5: The workflow rethink is written as a design with mockups and the owner's picks before building.

# Owner picks (2026-12-11)
- q6 B: Desk Blocked pane. q7 B: Ops account lanes with held work. q8 A+B+C: Start sheet, plan lanes, autopilot per project. q9 T2: live loud, past quiet. q10: combined model OK.
- Queue list: C, the Desk Queued pane; queued items also show ahead on the Ops timeline; a Queue chip on every screen stays a later idea.
- Launch pane: the launch B card layout (time per choice, mini timeline) as a centred pop-up, no side drawer.
- Unit kinds: B, a kind column with an icon instead of a letter, plus the coloured kind word from A.
- Mission detail: A, the same layout as any session, no custom look.
- Notes and boards: vault `CR-0W/Research/desk-ops-visibility/`.

# Definition of Ready (DoR)
- [x] Owner picks on the Desk and Ops design.
- [x] Links to the workflow-audit mission outcome (req_088: item_426 covers AC7, item_435 covers Case 8, item_437 the vanished hand-offs, item_438 Case 6).

# Backlog
- `item_498_autopilot_gate_dependencies_owner_gates_and_order`
- item_439_desk_blocked_pane (AC1, AC3)
- item_440_ops_account_lanes (AC2)
- item_441_ops_timeline_live_loud_past_quiet (AC4)
- item_442_desk_queued_pane (AC4)
- item_443_start_card_centred_popup (AC4)
- item_444_ops_plan_lanes_and_ready_rail (AC4)
- item_445_autopilot_per_project (AC4)
- item_446_desk_kind_column (AC6)
- item_447_mission_detail_like_a_session (AC6)
- AC5 closes with these picks. AC7: item_426 (Done 2026-12-15: runbooks/which-kind-when.md, Desk guide, Butler persona, `crow route` mission route).
