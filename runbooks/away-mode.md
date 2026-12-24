# Away mode

The owner turns it on before leaving. Until it ends, the butler may act on its core turns for the personal
projects the owner named, with no Allow to wait for. A job that fails twice gets up to two more repairs, then
it is parked with its cause.

## Turn it on

```
crow away on --project <name> [--project <other>] --for 8h
```

- From a terminal, or by asking the butler in Nest or in its chat ("away mode for <name>, 8 hours"). The
  butler then runs the command on that message's turn.
- `--for` takes hours or minutes (`8h`, `90m`), 24 hours at most. The default is 8 hours.
- `crow away` says whether it is on. `crow away off` ends it and prints the report.
- A period on record is never extended. End it first, then turn it on again.

The command checks who runs it (`owner_here` in `bin/crow_away.py`). It accepts a terminal with no agent above it
in the process tree, or the butler during a turn the owner's message opened. It refuses every other agent session,
a core turn, the wrap turn and a turn opened by a finished background command. The butler's guard also denies the
command on those turns, and denies any edit of the away state.

The check reads the process tree. It stops an agent that follows its rules and one that makes a mistake. It is no
barrier against a program that detaches itself and fakes a terminal under the owner's own user account.

## What a core turn may do

| Call | Condition |
|---|---|
| Reads, `crow runs list`, `crow land status`, forge reads | none |
| `crow dispatch <project> <label>` | project first, personal scope, no `--force` or `--over-cap`, `--cwd` inside that project |
| `crow queue add <project>`, `crow queue drop <id>` | the entry's project is named, no `--job` |
| `crow land <branch> --project <project>`, `crow land drop` | `--project` is required |
| `crow runs stop <id>` | the run's project is named |
| `crow mission new`, `cancel`, `steer`, `crow steer` | the mission's project is named |
| `crow-supervise` verbs | the child's or run's project is named |
| The butler's notes | settings (`local/*.yaml`) and `local/state/` ask |

The core tools that do the same (`dispatch_run`, `run_stop`, `mission_steer` and others) follow the same rule.
While the mode is on, a hand-off or dispatch to a project it does not name asks on a core turn. Without away mode
that call is free.

These still ask, or stay denied where they were: work projects, push and merge outside the land stage, mail,
Teams, Jira, int and prod infra, accounts, guards and permissions, `crow land on` and `off`. A product, design or
plan question stays the owner's: the butler parks it (`crow away park`). No hook can read that from a command. The
persona and the wake message carry this rule.

Write one plain command: a `$`, a backtick, a line break or a redirection makes it ask. Long prompts go in a file
(`--prompt-file`).

## Failures

1. A run's normal single repair is unchanged (`crow-supervise`), and so is the land stage's own.
2. A second failure in a run's chain, or a branch that ends as `needs`, wakes the butler: a `[core · away]` turn
   with the cause, the repairs left and the command to use.
3. The butler reads the cause and starts one repair with new instructions:
   - a run: `crow-supervise repair-run --id <run> --text '...'`
   - a branch: `crow-supervise repair-branch --project <project> --branch <branch> --text '...'`. The run works in
     the branch's own worktree. When it is done, core sends the branch back to the land stage.
4. Two away repairs per branch at most, over all periods. The next failure parks it. A run also gets its usual
   Inbox ask. A repair refused at its start counts too: the butler may try again while one is left. A run whose
   last repair is refused is parked at once.
5. The autopilot never starts an item twice, so it moves on to other items by itself.

A repair cut by a usage limit is resumed as usual and does not count as a failure.
A branch repair still running when its period ends is taken up by the next period, unless it failed in between:
the supervisor then has it.

## The end

It ends at its end time, at `crow away off` or at the owner's next message to the butler, whichever is first. At
that message core ends the mode before the butler reads it. The report shows right after the message, before the
reply. A period that ran out of time still gives its report there.

The report lists what landed, what is parked and why, repairs under way, failures with no repair (or one
that did not start), and the other
actions. `crow away report` shows the last one again.

## Log and state

`local/state/away/`: `log.jsonl` has one line per action, wake, repair, landing and parked branch
(`crow away log` prints the current or last period). `mode.json` is the running period, `last.json` the last one,
`wakes/` the messages core has not delivered yet. Core retries a refused wake at its next tick. An action that
cannot be logged asks.

## When it does not work

- No `[core · away]` turn after a failure: `crow away` (on, right project?), `crow away log` (a `wake` line?), then
  core's journal (`away:` lines).
- Repair refused with "no worktree of its own": the branch is checked out nowhere, or in the main checkout.
- A change to the Go part needs a core restart: `crow core restart`.

Code: `bin/crow_away.py`, `bin/crow-butler-guard` (`away_decision`), `bin/crow_supervise.py` (`second_failure`,
`away_repair`), `tools/crow-core/away_cmd.go`. Tests: `tests/test_crow_away.py`, `tools/crow-core/away_cmd_test.go`,
`tools/crow-core/internal/butler/away_test.go`.
