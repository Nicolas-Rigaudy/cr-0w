## item_552_finished_runs_of_personal_repos_land_by_themselves - Finished runs of personal repos land by themselves
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A finished run of an ordinary personal repo goes through the land stage and reaches main with no tap. The Land on main ask stays for work repos, sensitive personal repos and every landing that stops.
- Keywords: land, auto, ask, registry, main, review, check, keep on branch, git cherry
- Use when: changing which finished runs land without the owner, or what the landing shows afterwards.
- Skip when: changing the owner's own Land on main tap (item_499) or the steps of a landing (item_275, item_529).

# Problem
- Every finished run of a personal repo asks for Land on main. The owner wants that ask for work repos and sensitive personal repos only.
- The land stage already reviews, rebases, checks and lands a branch. It only takes autopilot runs of projects switched on by hand, or a branch given to `crow land`.
- A branch whose commits are all on main still asks when one of them was rebased over changed context lines: its patch id differs, `git cherry` marks it `+`.

# Scope
- In:
  - the registry key `land: auto|ask`, for personal projects, auto when absent.
  - the land stage takes finished runs of auto projects. One landing path, `land.Land`.
  - what Desk, the Inbox, the run notice and the landing log say about it.
  - a proof that a rebased commit is on main although its patch id differs.
- Out:
  - work repos: they keep their MR path.
  - the hub guard and the approval rules for agent messages.
  - runs of plan missions: their mission decides about the branch.

# Acceptance criteria
- AC1: `land` is read from the registry. A personal project without it is auto, an unknown value is ask, a work project is never landed whatever it says.
- AC2: A run lands by itself only when it ended done, its worktree holds no uncommitted and no untracked file, the project has a `check`, the review has no blocking finding, the rebase has no conflict and the check passes on the rebased commits. No `check` is an ask.
- AC3: A failure leaves main as it was and shows the Land on main ask with the step and the cause. The run is not tried again. One landing runs per project.
- AC4: A branch the owner kept is never landed by itself, also when a later run ends on it. A run whose prompt or item says to stay on its branch, or not to land, asks.
- AC5: After an automatic landing the run is a done row that names the project, the branch, the number of commits, the landing commit and the check result. Nothing asks.
- AC6: Only runs that ended after the project became auto qualify.
- AC7: A commit counts as on main when main holds a commit with the same author, author date and subject that changes the same lines of the same files. Any other difference still asks.
- AC8: `crow land off <project>` holds the automatic landings of a project.

# Decisions
- 2026-12-23: an automatic landing gets no repair run. A blocking finding, a conflict or a red check goes to the owner at once. Autopilot runs of a project switched on with `crow land on` keep their one repair.
- 2026-12-24: replaced. An automatic landing gets the same single repair run as an autopilot branch, and one that meets unpushed commits on local main waits for their push. Built on branch mission/auto-land-repairs-once.
- 2026-12-23: a prompt that says "do not land" asks, even when it meant the run itself. "Never push or merge" does not count: 45 of the last 51 build prompts say it, and it binds the run, not the land stage.
- 2026-12-23: a landing would also push commits of local main that are not on the remote. The automatic one stops there and asks.
- 2026-12-23: a project counts as auto from the first core tick that sees it. `crow land off` then on starts that time again.
- 2026-12-23: a run whose prompt or linked item cannot be read asks.
- Branch: `mission/auto-land-personal`. Not on main yet. Built and tested there; left to do: land it, rebuild core and Nest, restart core.

# AC Traceability
- AC1, AC4, AC7 -> `tests/test_crow_land_auto.py`, `tests/test_crow_registry.py`.
- AC1 to AC6, AC8 -> `tools/crow-core/internal/land/auto_test.go`.
- AC5 -> `tools/crow-core/internal/work/autoland_test.go`, `tools/crow-core/internal/api/autoland_test.go`, `tools/nest/src/screens/Desk.test.tsx`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Related: item_499_one_landing_ask_per_finished_work, item_529, item_275
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: every finished run costs the owner one tap.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

