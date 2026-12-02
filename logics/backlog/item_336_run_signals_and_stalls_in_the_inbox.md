## item_336_run_signals_and_stalls_in_the_inbox - Run signals and stalls in the inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: run, signals, stalls, inbox
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- A dispatched run can only park at the end; a blocker found halfway waits until the run stops, and stuck runs are not flagged.

# Scope
- In:
  - Dispatch and mission prompts explain `$CDX_SIGNAL_FILE` and when to use blocked, question and warning.
  - crow-core polls `cdx run-signals --since` for running runs and writes inbox items.
  - `stalled` and `stall_reason` from `cdx runs --json` show in crow runs and Nest dispatch rows.
- Out:
  - Answering a signal into the running run (needs remote control for headless runs; later).

# Acceptance criteria
- A scratch mission writing a question signal shows an inbox item within one poll while the run continues.
- A forced idle run shows as stalled with its reason.

# AC Traceability
- request-AC3 -> This backlog slice. Proof: A scratch mission writing a question signal shows an inbox item within one poll while the run continues.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

