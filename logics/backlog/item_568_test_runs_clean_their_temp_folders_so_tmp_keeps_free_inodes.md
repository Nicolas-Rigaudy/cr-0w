## item_568_test_runs_clean_their_temp_folders_so_tmp_keeps_free_inodes - Test runs clean their temp folders so /tmp keeps free inodes
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Test runs leave their temp folders behind and fill the /tmp inode table
- Keywords: test, runs, clean, temp, folders, tmp, keeps, free, inodes
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- 2026-12-24: /tmp (tmpfs, 1,048,576 inodes) ran out with 10 GB free. Shells, test runs and landing checks failed across sessions.
- Biggest user: /tmp/pytest-of-<user> (625,601 files). Several /tmp/tmp.* folders held about 59,000 each.

# Scope
- In:
  - Find which tests and scripts leave folders behind. Remove them on exit, and limit kept pytest folders.
- Out:
  - Resizing /tmp.

# Acceptance criteria
- AC1: A full test suite run leaves no new /tmp/tmp.* folder behind.
- AC2: Several suite runs in a row keep a bounded number of pytest folders.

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
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

