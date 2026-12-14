## item_438_background_weekly_run_gets_its_vault_writes_and_jira_and_mail_reads - The background weekly run gets its vault writes and its Jira and mail reads
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 75
> Progress: 0%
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

# Links
- Request: `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue` (Case 6)
