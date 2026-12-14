## item_438_background_weekly_run_gets_its_vault_writes_and_jira_and_mail_reads - The background weekly run gets its vault writes and its Jira and mail reads
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: small
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: the weekly ritual run (Thursday 14:00 timer) can write its rollup, slide and note and read Jira and mail without an owner tap.
- Keywords: weekly, ritual, timer, sandbox, allowlist, vault, Jira, Graph mail
- Use when: changing the weekly ritual run's permissions.
- Skip when: the weekly skill's content.

# Problem
- 2026-12-11: run b6a33b2f ended blocked. Writes to the vault rollup path (`CR-0W/Rollups/`), the slides folder (`10 Work/6 Management/`) and `local/state/shots/weekly-wNN/` were refused, and Jira (keyring token) and mail (`bin/crow-today` token) could not be read. The slide was finished in a supervised session. Due: before the next timer, Thursday 2026-12-17 14:00.

# Scope
- In:
  - The ritual run kind for the weekly allows writes to those three paths and the Jira and Graph mail reads, and nothing outward (no mail send, Teams, Confluence edit).
  - A dry run of the weekly ritual proves it renders the PNG and posts the Inbox ask unattended.
- Out:
  - Other rituals, unless they need the same paths.

# Acceptance criteria
- AC1: A weekly ritual run with no owner present writes the rollup, slide PNG and note and posts the ask.
- AC2: It reads Jira and mail; a send, a Teams post or a Confluence write is still refused.
- AC3: Verified before 2026-12-17 14:00.

# AC Traceability
- AC1: rituals.yaml `writes` (rollups, local/state/shots, the slides folder) become `--add-dir` + Edit/Write rules (crow_lib `sandbox_settings`/`sandbox_args` with `write_dir`), `commands` plus `crow ask post` become Bash allow rules, and the WRITING prompt plus the skill's timer section require the render and the ask. Run 7f3b23ce (2026-12-14, rk1, unattended) wrote the W51 rollup, `weekly-w51/slide.png`, the slides note and ask 20261214-133914-104bce. Test `test_a_writing_ritual_may_edit_its_folders_run_its_commands_and_post_one_ask`.
- AC2: tokens stay outside the run. `crow-gather weekly` reads Jira (`crow_sprint.search`, keys `jira.done`/`jira.review`) and mail (`crow-today mail`). The ritual deny list (push, gh/glab writes, curl, wget, WebFetch) and the read-only base stay. The same test checks `crow-today draft` is not allowed. Test `test_search_reads_any_jql_with_the_assignee_and_says_why_it_failed`.
- AC3: verified 2026-12-14, before the 2026-12-17 14:00 timer.

# Notes
- The first test run (d2760b80) had no denials but stopped after the rollup: the skill told it to offer the deck to the main session. The timer section now overrides that.
- Compound `cd ... &&` commands are refused by the prefix rules; the prompt asks for one command at a time with absolute paths.
- Confluence still came out as `Missing:` in the test run; the mirror search is allowed, worth a look if it repeats.

# Links
- Request: `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue` (Case 6)
