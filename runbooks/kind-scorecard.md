# Kind scorecard: how each kind of work performs (item_496)

`GET /api/state/kinds?project=<name>&days=7` or `?week=YYYY-Www` (one of the two, days 1 to 30), on the core socket like the other state routes (runbooks/core-service.md). Without `project` it has one row per project and kind. Code: `tools/crow-core/internal/scorecard`.

## What is counted
- Unit: a mission with its runs, or a run without a mission plus the runs that resume or continue it. `runs` gives the runs, so the sum over kinds equals the ledger's runs of the window.
- Window: a unit is in when one of its runs started in it. Cost and corrections count what falls in the window. The outcome and the rounds are the unit's present ones.
- Kind: the mission's kind, else the ledger's (`task` and `mech` read `build`). Runs from before the ledger kept kinds are `unlabelled`.
- Outcome: done, failed (also budget, stuck, limit), abandoned (cancelled, stopped, lost), open, unknown (started over 30 days ago: cdx is not asked that far). Success is done over done, failed and abandoned.
- Rounds: missions only. A plain run has none.
- Data: `crow-runs history` (ledger joined with cdx; it exits when a cdx call fails, and the route answers 500), the mission store and its events, `retros/batches/`.

## Owner corrections (`correction_sources`)
- `dig`: each dig answer.
- `answer`: one per round after round 1 whose answers (`answer`, `pick`, `msg`, `change`) started another round. `go`, `ok` and `approve` accept, `no` and `abandon` cancel: they do not count, nor does the resume-cap question.
- `review_fix`: a `review-fix` run or mission (once per review, however many runs), or a build on a branch after a review of that branch. It counts for the kind that first built the branch. `unmatched_fixes` counts those without one.
- `retro`: the corrections the retro batch counted in the session of the run.

## Flag and note
- `needs_work`: at least 3 units and a success rate under 60% or more than 2 rounds on average. `why` says which.
- crow-core looks at the current ISO week every 15 minutes and posts one Inbox note per flagged kind and week, naming the projects. Kinds already told: `<state>/kind-notes.json`. No model is woken.
- Thresholds in `local/policy.yaml`, read at every look:

  ```yaml
  kind_scorecard: {min_units: 3, min_success: 0.6, max_rounds: 2}   # off: true stops the note
  ```

## Weekly rollup
`crow-gather weekly` has `kinds`: `table` (Markdown, ready to paste) and `needs_work` (one line per flagged kind). It needs crow-core up, else the key is an `error`.
