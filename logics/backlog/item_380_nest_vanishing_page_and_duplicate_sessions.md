## item_380_nest_vanishing_page_and_duplicate_sessions - Nest vanishing page and duplicate sessions
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 75%
> Progress: 80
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
- 2026-12-17, branch `item-380-vanish-dupes`, merged to main in e4939bde, Nest rebuilt and crow-core restarted:
  - AC1: `ScreenBoundary` from item_464 already keeps the header and tabs and retries. Tests now cover retry (refetch, then clear, also when the refetch fails).
  - AC2: live Nest posts render errors, uncaught errors and rejections to crow-core `POST /api/client-errors` (`src/data/clientErrors.ts`). Core appends them to `local/state/nest-client-errors.jsonl` (`internal/api/clienterrors.go`). Repeats within 10s are dropped, 20 reports per page load at most, past 1MB the file rotates to `.1`. A report does not mark the owner active.
  - AC3: `dedupeAgents` (`internal/api/dedupe.go`) keeps one dispatch agent per key: `run_id`, else `session_id`, else `pid`. It runs in `readExt` (work feed, Desk, Projects, `/api/state`) after the prompts merge, so a row with a pending prompt wins, and in `opsInput` (Ops, Desk forecast). The kept row is the one waiting on the owner, else the newest. Fixture and tests in `dedupe_test.go`. Cause found: crow-runs lists processes, so a conversation resumed while its old process still runs shows under two pids.
  - Gap: a closed session (`session:<pid>`, from closed.go) and a parked one (`parked:<conversation_id>`) for the same conversation can still both show. WorkItem carries no session id to match them.
  - Kept In progress: AC4 still needs a week of owner use (check 2026-12-24), or reading `local/state/nest-client-errors.jsonl` after the next vanish.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-17T16:55:50.398982+00:00 | cdx | 94e41c92edc243528595a31039ea53a7 | item-380-vanish-dupes | succeeded |  |  |

