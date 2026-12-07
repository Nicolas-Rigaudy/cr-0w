## item_380_nest_vanishing_page_and_duplicate_sessions - Nest vanishing page and duplicate sessions
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 75%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Reproduce and fix two Nest bugs: the page content vanishing until reload, and sessions listed twice.
- Keywords: nest, bug, vanish, blank, duplicate, sessions, reload
- Use when: Nest shows an empty page or a session twice.
- Skip when: latency work (item_377, item_378).

# Problem
- Owner 2026-12-07: "sometimes everything disappears and I have to reload", "duplicate bugs in session".
- No repro yet. Suspects: a render error with no error boundary blanks the app; the feed treats a failed section as empty; a session seen in two sources (work feed and live sessions) is not deduplicated by pid or id.

# Scope
- In:
  - Add an error boundary per screen that keeps the shell and shows the error with a retry.
  - Log client errors to core (`/api/client-errors`) so the next vanish leaves a trace.
  - Reproduce the duplicate with the live feeds; dedupe sessions on one key in one place.
  - Regression test for each.
- Out:
  - new session features

# Acceptance criteria
- AC1: A thrown render error shows the screen error and keeps the header and tabs; retry works.
- AC2: Client errors land in a core log the hub can read.
- AC3: The duplicate session case has a fixture and a test; no session shows twice on Desk or Projects.
- AC4: The owner sees no vanish for a week, or the logged error leads to a fix.

# AC Traceability
- request-AC4 -> AC1-AC4.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_083_nest_answers_every_action_at_once`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Forces reloads; trust in the app.

# Notes
- Planned 2026-12-07 from the owner's feedback on Nest speed.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
