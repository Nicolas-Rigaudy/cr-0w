## item_543_land_shows_every_failure_its_step_and_the_elapsed_time - Land shows every failure, its step and the elapsed time
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Low
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Show all landing errors at once, and what the landing is doing.
- Keywords: land, desk, errors, progress
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- On 2026-12-22 Land showed one lint error, and the next one only after a retry.
- A landing shows neither its step nor how long it has run.
- Seen the same night: for some seconds after a core restart, Land refuses a personal run with "only a personal project is landed". The projects section is not loaded yet, and `land.Find` reads the empty registry as a work scope.
- Seen the same night: Land refuses with "nothing to land" when the branch was rebased after its run ended. The commits of a run are counted from its start commit, which the rebase left behind (`unshipped` in `bin/crow-runs`).

# Scope
- In:
  - Every failure of a check in one message.
  - The Desk row shows the step and the elapsed time.
  - The two wrong refusals above.
- Out:
  - Repairing the failure: `item_529`.

# Acceptance criteria
- AC1: A branch with two lint errors shows both.
- AC2: A running landing shows its step and elapsed time on the Desk.
- AC3: Land pressed before the projects are loaded says so, or waits for them. It never names the scope as the reason (test).
- AC4: A finished run whose branch was rebased since still lands (test).

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: the live Desk on 2026-12-22 23:50 during a landing read `check · 6:13`, then `check · 6:15` two seconds later.
- AC3 -> this item. Proof: test.
- AC4 -> this item. Proof: test.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Fix 6 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core/internal/land/land.go`, Desk row in `tools/nest`.
- Built on branch `mission/night-543`, rebased on `mission/night-524`, not merged. Left: land it, rebuild the core and Nest, then the live checks.
- Fixed after the review:
  - A waiting restart names a landing by its run id.
  - A rebased run gets its commits back only on its own branch. They are matched by author, author date and subject.
  - Land lists every commit up to HEAD, later ones on the branch included.
  - A failing test keeps its reason. A long failure list ends with the count of what it drops. An ESLint error names its file.
  - The Desk detail shows the landing step once.

# Dependencies
- Live check of `item_509` (fix 3 of the request)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T22:16:05.986275+00:00 | cdx | bdf67b6da9b04d8980ab1e32262f543c | night-543 | succeeded |  |  |
