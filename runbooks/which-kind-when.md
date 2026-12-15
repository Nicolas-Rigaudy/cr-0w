# Which kind when: session, background run or mission

Three kinds of work unit. Each ask gets one, picked by three tests in order, stated in one line, then started.

| Kind | Use it for | How the owner follows it | Start it with |
|---|---|---|---|
| Session | live chat: owner decisions, back-and-forth, or an owner-gated action (push, merge, mail, Teams, int/prod) | talks to it now, in the terminal or the Desk detail | `crow handoff <project> --task ... --end-state ...` (Butler: `session_new`) |
| Background run | one Ready Logics item or one runbook, no owner decision | reads the report when it ends | `crow dispatch <project> <label> --prompt-file F --logics REF` (Butler: `dispatch_run`) |
| Mission | a plan, research or a report | answers its asks in the Inbox, over hours or days | `crow mission new --project P --goal ... --end-state ...` (Butler: `mission_new`) |

## The three tests, in order
1. Talk now, or an owner-gated action: **session**.
2. A Ready item or a runbook: **background run**.
3. Otherwise (a plan, research, a report): **mission**.

State the kind and the reason in one line, then start it. `crow route "<ask>"` prints that line
(runbooks/hub-routing.md); a lookup or a small hub fix stays inline and makes no unit at all.

## Samples
- "Write a plan for the offline mode": mission, a plan answered from the Inbox over time.
- "Build item_900" (Ready): background run, no owner decision expected.
- "Fix the review threads on the MR": session, back-and-forth and a push the owner approves.

## Where it shows
- Nest: the Desk detail shows this guide when nothing is picked.
- Butler: its persona carries the three tests (tools/crow-core/internal/butler/persona.md).
- Hub sessions: CLAUDE.md routing line and `crow route`.
