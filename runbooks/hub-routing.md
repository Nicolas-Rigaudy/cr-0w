# Hub routing: inline, supervised session, background run or mission

Every ask the hub gets runs in one of four places (the three kinds: which-kind-when.md). The hub picks it, states it in one line and starts it
without asking, inside the autonomy table and the 2-run background cap.

## Pick
```
crow route [--project P] [--logics REF] [--runbook R] "<ask>"     # --json for {route, project, ref, outward, why, line}
```
Read only. The project comes from `--project` or the registry names and aliases in the ask; the Logics ref from
`--logics` or the first id in the ask, its status from the project's `logics/` folder. A bare id names a hub item.

| Route | When | Start it with |
|---|---|---|
| inline | a lookup, a small fix (`crow work <project>` first), hub-owned work (vault, tickets, mail drafts, cr-0w itself) | nothing: do it in the hub |
| supervised session | repo work with back-and-forth or owner decisions: design, UI, review threads, MR, debugging, a doc that is not Ready | `crow handoff <project> --task ... --end-state ...` |
| background run | a Ready (or In progress) Logics item, or a runbook to follow, with no owner decision and no owner-gated action | `crow dispatch <project> <label> --prompt-file F --logics REF` |
| mission | a plan, research or a report, not Ready, with no "now" or "with me" and no owner-gated action | `crow mission new --project P --goal ... --end-state ...` |

Owner-gated actions (push, merge, mail, Teams, int/prod) never go to a background run. A scoped ask that needs one
routes to a supervised session (repo) or stays inline (hub), and the action waits for the owner's OK.

## State it
One line, then start: `Route: background run in deck on item_900, builder (kind build) on claude-opus-5-6:
item_900 is Ready, no owner decision or owner-gated action expected.` No question to the owner about where to run it. Name the work in plain words when
talking to the owner (owner-prefs: no bare ids).

## Model per role
The line names the role the route puts on and its default model, as an exact id (item_434, role cards in
agent-roles.md). Start the route on that model: `crow dispatch --kind <kind> [--profile mech]` (the kind file carries the model),
`crow mission new` (the mission kind file), a hub session on Opus. `crow handoff` passes it on its own
(`--model <id>`, from `crow route --route session`) and prints `crow: hand-off as <role> on <id>`; `--model` overrides it,
and a Codex account keeps its own default.

| Route | Role | Model |
|---|---|---|
| inline | chief of staff | Opus |
| session | reviewer (review, threads) / designer (design, UI) / builder | Opus; Sonnet for a personal self-review and for mech work |
| background | builder (kind `build`, `--profile mech` for mech work) / reviewer (kind `review`) | the model in the kind file (`share/kinds/`) |
| mission | planner (`plan`, `research`, `write`) / designer / reviewer | the mission kind file's model |

Mech work: named mechanical edits (rename, wiring, a flag, cleanup, recordings) with no debugging or design call.

## Guards
- `crow dispatch` refuses a prompt that asks for a push, merge, mail, Teams post or int/prod action
  (`crow_route.outward_asks`, error code `outward_action`). Sentences that forbid or gate the action
  ("no push", "push needs the owner's OK") are rules and pass. `--force` overrides.
- The cap: `crow runs` shows the slots, 2 per account by default. An item that finds every account full waits in the queue.
- An item with commits on an unmerged branch: the route line names the branch and the run continues there
  (`--cwd` its worktree); dispatch refuses a run from main.

## A background run that hits a question
The run raises a signal (`crow-signal question|blocked`, item_336) and keeps going on its safe default.
The supervisor agent gets `crow-core:signal` (hub-events.md). A terminal hub gets it only as the fallback. The handler:
1. Decides it from owner-prefs or the item: note the answer, re-dispatch with it in the prompt if the default was wrong.
2. Needs back-and-forth in the repo: `crow handoff <project> --task "<the question>, continue on <branch>"`.
3. Owner-only decision: AskUserQuestion (or `crow ask` for artifact-sized picks), then 1 or 2.
