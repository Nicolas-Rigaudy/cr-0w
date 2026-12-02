## item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run - Hub picks inline work, a supervised repo session or a background run
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 80
> Confidence: 75
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The hub decides per ask whether to do it inline, open a supervised repo session, or dispatch a background run.
- Keywords: hub, routing, background run, supervised session, triage
- Use when: Changing how the hub routes a request.
- Skip when: Plumbing of cdx send or agent state (item_334, item_335).

# Problem
- The owner decides by hand where each piece of work runs, and asks the hub where to launch a session.
- Easy scoped work with no back-and-forth still takes an interactive session.

# Scope
- In:
  - A routing rule in the hub instructions and a runbook: inline (lookup, small fix, hub-owned work), supervised repo session (repo work with expected back-and-forth or owner decisions), background run (scoped, a ready backlog item or runbook, no owner decision expected, no push, merge, mail or int/prod).
  - The hub states the route in one line and starts it without asking, inside the autonomy rules and the 2-run background cap.
  - A background run that hits a question raises a signal (item_336) and the hub turns it into a supervised session or asks the owner.
- Out:
  - Changing the autonomy table.

# Acceptance criteria
- Three sample asks (a lookup, a design change in a repo, a ready backlog item) get the three different routes, each stated in one line.
- A background run never starts for work that needs a push, merge, mail, Teams or int/prod action.

# AC Traceability
- request-AC8 -> This backlog slice. Proof: Three sample asks (a lookup, a design change in a repo, a ready backlog item) get the three different routes, each stated in one line.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

