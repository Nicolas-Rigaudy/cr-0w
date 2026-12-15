## item_445_autopilot_per_project - Autopilot per project fills free slots from Ready items
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 60%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Autopilot per project fills free slots from Ready items.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Capacity sits idle when the owner is away (req_087 Case 4).

# Scope
- In:
  - Per project autopilot toggle (q8 C): core fills free slots from that project's Ready items, within account policy and the two background run cap.
  - Each start shows on the Desk as core's decision with the reason.
  - Projects page: an autopilot on/off toggle per project and a pause-all (owner 2026-12-15).
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: With autopilot on, a free slot and a Ready item, core starts the item on the next tick on an allowed account.
- AC2: Autopilot off starts nothing.
- AC4: The Projects page switches autopilot on and off per project, and a pause-all turns every project off; the change shows in `GET /api/autopilot` on the next tick.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC4 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_087_see_core_decisions_quota_blockers_and_a_fuller_queue
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner picks 2026-12-11 on the Desk and Ops design.

# Notes
- Dependencies: After the Ready rail.
- 2026-12-15 Lane A run: skipped, blocked on the Ready rail (item_444), itself waiting on account lanes and the Start card.
- 2026-12-15 Lane E run (core half built; item stays Ready until the Desk line lands):
  - Done, AC1 and AC2: `internal/autopilot` (flags in `local/autopilot.json`, off for every project; decisions in `local/state/autopilot/decisions.jsonl`), tick wired into serve after each core tick, `crow-core autopilot [list|on P|off P]`, `GET /api/autopilot` and `POST /api/autopilot/{project}`. A start goes through `crow-runs dispatch` (account pick by scope, launch queue) under the global cap of 2. Only Ready items whose Notes lack the words skipped or blocked; an item autopilot started once is not started again (owner clears it by removing its line from the decisions file). Go tests cover both ACs.
  - Skipped, Desk line: `GET /api/autopilot` already returns the one-line texts (`lines`), but the Desk panes need a new Nest section and a placement pick, and that needs zoom checks in a browser. Next: add the section and show the newest line in the Desk header.
  - Skipped, AC3: no browser in runs, no screenshots taken.
  - Autopilot is OFF for every project.
- Owner pick 2026-12-15 (decision session): autopilot on for every personal project (cr-0w, vault-personal, obsidian-stacks, archeotech-dotfiles, archeotech-shell, lazytf, lorenzini-track, cdx-manager, homelab, nicolas-rigaudy-profile, godot-isometric-cyberpunk-3d). Core rebuilt from main and restarted 16:08 so the autopilot tick runs.
- Owner ask 2026-12-15: a place to switch autopilot on and off per project, on the Projects page, so the owner can pause projects to save tokens. `POST /api/autopilot/{project}` already exists; Nest needs the toggle in the Projects list or project header, plus a pause-all. Added to scope.
- Owner answer 2026-12-15 (ask 20261215-151919-f5344f, boards in vault `CR-0W/Research/desk-ops-visibility/autopilot-line/`): neither one-line placement. The owner wants something with better visibility, a better view and better UX and UI. Next: a design pass with richer options (e.g. a dedicated autopilot pane or strip showing projects on, the last starts and why), shown as Inbox boards before any build. Desk display waits on that pick; the Projects page toggle (AC4) can be built now.
