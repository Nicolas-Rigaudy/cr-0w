## item_399_brief_live_checks_verify_threads_mail_replies_red_pipelines - Brief live checks: verify threads, mail replies, red pipelines
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 35%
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
- AC1 -> owner check. Proof: tests/test_crow_ritual.py (prompt bans pipes, crow-ritual logs the run), tests/test_crow_gather.py (live `mrs` rows). Live proof: next 07:30 brief front matter has no `denied:` line.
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
- 2026-12-15 run, branch `item-399-brief-live-checks` (not merged): AC1 built. Cause of the denials, from the brief front matter of 09/12 to 15/12: the model piped `bin/crow-mrs json -f` into python and called `bin/crow-log`, both outside the read-only ritual sandbox. Fix: `crow-gather brief` carries a live `mrs` key (compact rows: pipeline, open threads, role; forge brick key), the brief skill says to use it and to run commands alone, the prepared prompt bans pipes and the crow-log step, and `crow-ritual` logs `[hub] <name> (prepared)` itself.
- Skipped this run (one scope per run): AC2 (per-thread MR, Logics and mail-reply check), AC3 ("New since yesterday": replies to waited-on mails, new red pipelines) and the Pending Release post-deploy reminder. The `mrs` rows give AC3 its pipeline data.
- Pre-existing failures on main, unrelated: test_crow_isolation continuing-run test, test_every_piece_has_a_known_brick, test_engine_names_match_nest_modules_ts.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:09:03.806575+00:00 | cdx | 517de7624e134094ab12a15617af6f38 | autopilot-item_399_brief_live_checks_verify_threads_mail_replies_red_pipelines | succeeded |  |  |

# R1 landing 2026-12-16
- Exec row updated to succeeded. AC1 built (850e42d1). AC2 and AC3 remain: stays In progress.
- 2026-12-16 roadmap driver (road_003 R1): stays open: AC2 and AC3 still to build (road_003 R1).
