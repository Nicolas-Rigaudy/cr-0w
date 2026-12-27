## item_568_test_runs_clean_their_temp_folders_so_tmp_keeps_free_inodes - Test runs clean their temp folders so /tmp keeps free inodes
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
- Summary: Crow removes the temp folders of its own runs and test suites, within a bound, and warns when a disk runs low
- Keywords: test, runs, clean, temp, folders, tmp, keeps, free, inodes
- Use when: temp folders pile up in /tmp or ~/.cache, or crow doctor warns about disk
- Skip when: the space goes to anything crow did not create

# Problem
- 2026-12-24: /tmp (tmpfs, 1,048,576 inodes) ran out with 10 GB free. Shells, test runs and landing checks failed across sessions.
- Biggest user: /tmp/pytest-of-<user> (625,601 files). Several /tmp/tmp.* folders held about 59,000 each.

# Scope
- In:
  - Find which tests and scripts leave folders behind. Remove them on exit, and limit kept pytest folders.
  - Widened by the owner on 2026-12-27: crow deletes its own temp files and stops filling the disk, in /tmp and in ~/.cache.
  - Remove the leftovers of dead runs regularly, with a bound on size and inodes.
  - `crow doctor` warns when /tmp or the main disk is low on space or inodes.
- Out:
  - Resizing /tmp.
  - Deleting a folder a live process uses, or one crow did not create: it is reported only.
  - The macOS pipeline failure.

# Acceptance criteria
- AC1: A full test suite run leaves no new /tmp/tmp.* folder behind.
- AC2: Several suite runs in a row keep a bounded number of pytest folders.
- AC3: A passing or stopped suite removes its own temp folder, a given `--basetemp` too. A killed one is swept later.
- AC4: Each background run has its own marked temp folder, removed once the run is dead.
- AC5: Kept leftovers stay within 3 folders, 24 hours, 100,000 files and 2 GiB in total.
- AC6: A folder in use and a folder with no known owner are never removed; the large unowned ones are reported. Tests cover both.
- AC7: `crow doctor` warns under 10% of free space or inodes on the temp dir and the main disk.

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
- Branch: `item-568-temp-cleanup`, not merged. Close this item once it is on main.
- Causes found (2026-12-27):
  - Agents ran the suite in shards with `pytest --basetemp` inside a `mktemp -d` folder. Pytest never clears a given folder: about 59,000 files per run.
  - Killed suites left their lock in /tmp/pytest-of-<user>, which stops pytest's own cleanup for three days.
  - The Go store opened its SQLite file by URI without escaping `#`: subtests named `x#01` wrote a database next to their temp folder.
  - `tools/nest/nest-modules.test.ts` and `motion-compare.py` never removed theirs.
  - Two fake Claude scripts in the Go tests outlived their test and kept its folder in use. They now end with their parent.
- Cleanup: `bin/crow_temp.py`, called when a run ends, by `crow-sweep`, by `crow-tidy --apply` and at the start of each suite.
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

