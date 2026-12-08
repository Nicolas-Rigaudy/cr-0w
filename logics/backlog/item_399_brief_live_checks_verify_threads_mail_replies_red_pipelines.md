## item_399_brief_live_checks_verify_threads_mail_replies_red_pipelines - Brief live checks: verify threads, mail replies, red pipelines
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
- Summary: The 07:30 brief checks live state instead of repeating stale threads: thread state vs MR/Logics/mail, replies to important mails, new red pipelines.
- Keywords: brief, live, checks, verify, threads, mail, replies, red, pipelines
- Use when: Brief shows outdated or wrong items.
- Skip when: Mail sending or any write action.

# Problem
- The 08/12 brief repeated weeks-old threads as current. The headless ritual run had crow-mrs piped and crow-log denied, so it could not check MR or pipeline state.

# Scope
- In:
  - Fix the ritual sandbox so `crow-mrs json` and `crow-log` run (allowed-tools in the brief skill, no pipes).
  - Per thread: check linked MR state, Logics status, mail reply (Graph search by person) and flag 'looks done' or 'still waiting since N days'.
  - Section 'New since yesterday': replies to mails the owner sent and is waiting on, red pipelines on default branches and open MRs.
  - Jira tickets in Pending Release with post-deploy steps (e.g. CD-569 prod steps, Antonin read-only on prod): remind them when a new prod tag ships.
- Out:
  - Auto-closing threads (item_400 owns thread hygiene).

# Acceptance criteria
- AC1: A headless brief run lists MR states and pipelines without permission denials.
- AC2: Brief flags threads whose MR is merged or whose mail got a reply.
- AC3: Brief lists replies received to waited-on mails and red pipelines since the last brief.

# AC Traceability
- AC1 -> owner check. Proof: (pending)
- AC2 -> owner check. Proof: (pending)
- AC3 -> owner check. Proof: (pending)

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
- Created 2026-12-08 from the open-threads cleanup.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

