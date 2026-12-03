## item_361_nexus_and_review_ledger_sources_for_the_learnings_store - nexus and review-ledger sources for the learnings store
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: learning loop
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-03 15:11:47

# AI Context
- Summary: Automate nexus both ways: watch peer cards and issues, file reuse candidates, keep the CR-0W card current, ask and answer questions on its own after the deny-list check.
- Keywords: nexus, review, ledger, sources, learnings, store
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Reuse candidates from peer agents and new review patterns are found by hand.

# Scope
- In:
  - `crow nexus scan` on a timer (hourly): pull the clone, diff peer cards since last read, read new issues and comments; a changed card files one approve item per reuse candidate
  - incoming questions labelled to:cr-0w: draft an answer from CR-0W's runbooks and code, post it after the deny-list check, log it in the learnings feed
  - own card: weekly (and after a /wrap with hub changes) refresh cards/cr-0w.md Recent changes, Lessons and Shareable modules from the changelog and retro lessons; commit and push after the deny-list check
  - questions to peers: when a reuse candidate needs detail, open an issue (to:<peer>, how-to) after the deny-list check, linked from the learnings item
  - deny-list check before every post: the nexus repo's own check plus crow-prepush-check private terms; a hit blocks the post and files an approve item instead
  - every post is listed in the daily learnings note with a link (FYI)
  - new review-ledger patterns from review-threads filed as auto items (FYI with revert)
  - last-read marker in local/state
- Out:
  - rewriting other agents' cards or closing their issues
  - posting work data (tickets, customers, people) even if it passes the deny-list

# Acceptance criteria
- AC4: a scan after a card change files one item per reuse candidate and none on a second run
- AC4b: a to:cr-0w question gets an answer posted after the deny-list check; a deny-list hit posts nothing and files an approve item
- AC4c: the weekly card refresh pushes a card update listing that week's changes, and nothing when there are none

# AC Traceability
- request-AC4 -> This backlog slice. Proof: AC4: a scan after a card change files one item per reuse candidate and none on a second run

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)
- Request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Primary task(s): `task_037_orchestrate_the_daily_learnings_review`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
