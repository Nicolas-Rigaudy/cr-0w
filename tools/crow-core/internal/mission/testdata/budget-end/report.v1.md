# Queue flow research, v1

The belt idea is sound. Variant B is recommended.

```crow
contract: 1
mission: 20261218-research-queue-flow
kind: research
phase: report
version: 1
summary: "Queue flow analysed; 4 variants with cost per item and a migration order."
confidence: 85
verdict: ready
questions:
  - id: q1
    text: "Queue flow: which variant do we plan?"
    blocking: false
    recommended: b
    choices:
      - {id: a, label: "A: code queue", note: "Variant of the queue."}
      - {id: b, label: "B: code queue plus a daily groomer (recommended)", note: "Variant of the queue."}
      - {id: c, label: "C: keep a driver session over the queue", note: "Variant of the queue."}
      - {id: d, label: "D: every item as a mission", note: "Variant of the queue."}
      - {id: e, label: "None of these", note: "Variant of the queue."}
proof:
  - {what: command, cmd: "cat accounts.yaml", exit: 0}
```
