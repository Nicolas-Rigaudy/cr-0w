# Report

Body of the report.

```crow
contract: 1
mission: 20261216-research-logics-roadmap-review
kind: research
phase: report
version: 1
summary: >
  611 Logics docs read, 226 open. road_002 counters and INDEX.md lag the doc
  headers. All 227 triage rows are sorted into twelve categories and six
  milestones (close what is started, trusted runs, work day from Nest, work
  assistant, autonomy, rituals that learn). Proposed: 16 drops, 26 merges,
  15 docs to flesh out, 7 to adapt, 5 new additions.
confidence: 75
verdict: ready
questions:
  - id: q1
    text: Freeze the terminal deck and drop its nine daily-hub items, with Nest as the only daily surface?
    blocking: false
    choices: [freeze and drop, keep deck as a thin view on the core API, decide later]
  - id: q2
    text: Replace road_002 with the proposed road_003 order (R1 close, R2 runs, R3 Nest day, R4 work, R5 autonomy, R6 rituals)?
    blocking: false
    choices: [adopt as is, adopt with work assistant moved to R2, keep road_002 and refresh counters only]
  - id: q3
    text: Keep the motion items (60 to 85% done) parked until R4 closes?
    blocking: false
    choices: [keep parked, finish them in R1, drop them]
artifacts:
  - outbox/roadmap-proposal.md
  - outbox/triage.tsv
publish: none
proof:
  - what: open docs and workflow counts
    cmd: logics-manager health
    exit: 1
  - what: audit findings
    cmd: logics-manager audit
    exit: 1
  - what: active tasks and Ready items without tasks
    cmd: logics-manager status
    exit: 0
  - what: header status counts
    cmd: grep -h '^> Status:' logics/backlog/*.md logics/request/*.md logics/tasks/*.md
    exit: 0
  - what: triage action counts
    cmd: cut -f5 outbox/triage.tsv | sort | uniq -c
    exit: 0
```
