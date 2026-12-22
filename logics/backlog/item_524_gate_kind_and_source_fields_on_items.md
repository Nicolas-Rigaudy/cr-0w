## item_524_gate_kind_and_source_fields_on_items - Gate, kind and source fields on items
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 90%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Four gate values, a kind and a source on each item, read by one filter.
- Keywords: gate, prep, live, owner, kind, source, filter
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- `item_498` built the owner gate only. An item that needs a few answers is held like one the owner must launch by hand.

# Scope
- In:
  - `gate`: `unattended`, `prep`, `live`, `owner`. `prep` does all it can, writes one Inbox ask and parks with its branch. `live` starts only while the owner is in Nest and has said yes.
  - `kind` and `source` on items.
  - Prep asks of one tick go out as one Inbox doc. An answer resumes the item at the head of its belt.
  - Draft of the upstream Logics issue for the fields.
- Out:
  - Posting the upstream issue without the owner OK.
  - Setting gates by agent: that is the groomer.

# Acceptance criteria
- AC1: Each gate value has a test: starts, parks, waits for presence, never starts.
- AC2: A prep item parks with one ask and resumes on the same branch after the answer.
- AC3: `Gate: owner` items keep their behaviour.

# AC Traceability
- AC1 -> this item. Proof: tests.
- AC2 -> this item. Proof: real run.
- AC3 -> this item. Proof: existing tests.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 3 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Branch: `mission/night-524`, not on main yet. Code in `tools/crow-core/internal/autopilot/gates.go` and `bin/crow_gate.py`; fields described in `runbooks/roadmap-upkeep.md`.
- AC1 and AC3 are proven by `gates_test.go` and `tests/test_crow_gate.py`. AC2 is proven with the real Inbox asks and a stubbed dispatch (`autopilot_gate_test.go`). The real run on the live core is still to do.
- Review fixes, 2026-12-22:
  - A yes to a live item holds 15 minutes. Then the row is asked again while the owner is in Nest. A plain "yes" in words counts. "Not now" pauses 12 hours from the answer.
  - A failed ask holds its own item and is logged. The other items and projects go on.
  - A prep round lands only with its `done.vN.md`. A round without that file or questions is held.
  - An answer to a doc of several items resumes the items it names. The questions of the others go out again.
  - An empty questions file is asked as such. The parked record is written before the start. A malformed or second Gate line holds the item.
- The upstream issue text is in the run report. It is not posted.

# Dependencies
- `item_521_roadmap_order_drives_the_ready_list`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T21:56:32.092175+00:00 | cdx | 69f06c4bd7294b559c4b5321c111ca8a | night-524 | succeeded |  |  |

