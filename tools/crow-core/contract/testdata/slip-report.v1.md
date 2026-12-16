# Report

Body of the report.

```crow
contract: 1
mission: 20261216-research-logics-roadmap-report
kind: research
phase: report
version: 1
summary: "Report written to outbox. 19 open items already have their work on main, 18 branches hold 51 unlanded commits, 1 branch is stale, 3 item docs are uncommitted. Mermaid blocks checked by hand; the CLI needed an approval this run could not get."
confidence: 75
verdict: ready
questions:
  - id: q1
    text: "Drop the nine deck items that assume the deck is the hub (item_064, 085, 086, 145, 150, 186, 205, req_011, req_022)?"
    options: ["drop all nine", "keep them parked in Later"]
    blocking: false
artifacts:
  - path: "outbox/2026-12-16 Logics roadmap review.md"
publish:
  - action: vault-write
    target: "/vault/crow/reviews/2026-12-16 Logics roadmap review.md"
    body: "Replace the file with the full content of outbox/2026-12-16 Logics roadmap review.md from this mission folder, unchanged."
proof:
  - what: unmerged branches
    cmd: "git branch --no-merged main"
    exit: 0
  - what: merged branches
    cmd: "git branch --merged main"
    exit: 0
  - what: commits not on main, run for each of the 19 unmerged branches
    cmd: "git log --cherry-mark --right-only --oneline main...<branch>"
    exit: 0
  - what: item ids in main history
    cmd: "git log main --oneline --grep item_"
    exit: 0
  - what: uncommitted and untracked docs
    cmd: "git status --short"
    exit: 0
```
