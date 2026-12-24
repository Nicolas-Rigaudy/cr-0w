<div align="center">

<img src="docs/img/logo.svg" alt="CR-0W, Central Repository Orchestration Workspace" width="560">

### Know what every agent is doing, what it costs, and what needs you. In one terminal.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Built on cdx](https://img.shields.io/badge/built%20on-cdx%20%2B%20Claude%20Code-d97757)
![Terminal first](https://img.shields.io/badge/terminal-first-2f334d)

<img src="docs/img/watch-agents.png" alt="crow watch, the live board" width="900">

<sub>`crow watch`, the live board. Sample data, rendered in a kitty theme.</sub>

</div>

---

CR-0W (crow for short) is a chief of staff for developers who run several repos and several Claude accounts.
It watches every session, run and limit, briefs you in the morning, moves work to another account when you hit a usage cap,
and turns each review comment and each correction into something the next session already knows.

You stay in charge. Crow drafts, flags and queues. You approve.

## A day with crow

- **Morning.** `crow brief` shows what needs you first: reviews waiting, MRs with open threads, runs that failed overnight, and a suggested top three.
- **Midday.** `crow watch` shows every agent at a glance. One is waiting for your reply, another is deep in a long task. You jump straight to the right window.
- **Afternoon.** An account hits its 5-hour limit. CR-0W shows when it resets and relaunches the session on another account you allowed.
- **Evening.** You hand a few jobs to background runs and leave. The next morning's brief tells you how the night ended.
- **Always.** Every review comment and every correction you make becomes a check or a note, so you say it once.

## Why you want it

| You have | Crow gives you |
|---|---|
| Five repos and three agents running | **One board** of what needs your reply, what is working, what failed |
| A usage cap at the worst moment | **A rescue** onto another account, in one command |
| A bill you only see at month end | **A live burn rate** and a cost per session, project and model |
| The same review comment every week | **A ledger** that checks every future diff for it |
| The same correction every session | **A memory** that keeps it |
| Rules you hope the agent follows | **Limits you set**, enforced by hooks |

## See it

### Agents: what needs me right now?
Waiting replies, failed runs and sessions cut off by a limit come first. Then what is working, what finished,
and the selected agent's latest prompt and context use. One key jumps to its terminal window.
Below, a timeline shows who worked when today.

<img src="docs/img/watch-timeline.png" alt="crow watch, details panel and the timeline of the day" width="900">

### Usage: where is the budget going?
Headroom per account with a forecast of when it runs out, spend for today, the week or the month,
what your savings tools saved, and cost per project and model. Earlier days fold away until you want them.

<img src="docs/img/watch-usage.png" alt="crow watch, usage tab" width="900">

The board uses your terminal's own colours, so it looks like it belongs there.

## What else it does

**Delegates.** Start a tracked background run in any repo and check its progress and commits at any time.
Before you leave for the night, an AFK routine asks every open question up front, queues the jobs and writes a report for the morning.

**Learns from reviews.** Reviewer comments on your MRs become patterns. Every future diff, yours or a colleague's, is checked against them before it goes out.

**Learns from you.** After each session a retro spots where you corrected the work and writes the lesson into a runbook, a skill or a memory.

**Keeps repos clean.** The brief reports uncommitted work, unpushed branches and forgotten worktrees, and tidies the safe ones.

**Fits your routines.** The hub is the orchestrator. Stand-ups, weekly rollups and the like are yours to shape.
[`examples/skills/`](examples/skills) has starting points, and [`runbooks/own-routines.md`](runbooks/own-routines.md) shows how.

## Your rules

CR-0W does not impose a workflow. You decide which accounts it may use, which projects it manages, what it may do alone
and what needs your OK, and hooks enforce it: no commit, push or MR in a registered repo without asking, no forbidden words in a commit.

The repo ships with the author's rules as an example set: branch-only commits on work repos, a push only after an explicit OK,
no merges, drafts before any mail. Edit them to match how you work. Everything you can configure, and where, is in [`docs/rules.md`](docs/rules.md).

## Get started

1. Install [cdx](https://github.com/AlexAgo83/cdx-manager) and Claude Code or Codex (see [`runbooks/claude-and-codex.md`](runbooks/claude-and-codex.md)).
2. Clone this repo and put `bin/` on your PATH.
3. Create your private `local/` folder: `mkdir local && git -C local init`, then add `context.md`, `projects.yaml` ([example](docs/projects.example.yaml)) and `accounts.yaml`
   (start from [`docs/accounts.example.yaml`](docs/accounts.example.yaml)).
4. Run `crow brief`, then `crow deck`.

Requirements: Linux. Crow reads `/proc` to find live agents. Session windows (`crow term`, `crow focus`) go
through a terminal backend: kitty, tmux, or printing the command to run (`CROW_TERMINAL`, see
[`docs/terminal-backends.md`](docs/terminal-backends.md), which also lists what each platform supports). Python 3 with PyYAML, `jq`, `git`, `gh` or `glab`
for forge activity, and Go to build `crow deck`. Tests (`python3 -m pytest`) need only Python and PyYAML: they
create their own `accounts.yaml` and cdx profiles dir in a temp folder. The `ansi-shot` test also needs Pillow and
fonttools and is skipped without them or without the default font.

Everything outside `local/` is generic. Your people, accounts, projects, memory and state live in `local/`,
which is ignored by this repo and meant to be its own private repo.

<details>
<summary><b>What is in the box</b></summary>

| Path | What |
|---|---|
| `bin/crow` | launcher, grouped as Start, See, Delegate, Rituals, Data (`crow --help`): hub session, one-shot briefs, project sessions, runs, `crow deck` |
| `bin/crow-runs`, `bin/crow-usage`, `bin/crow-activity` | background runs, usage and cost across accounts, git/MR activity |
| `bin/crow-item-cost` | cost of each landed item (build, review, repair, driver) and dollars per quota point per account |
| `bin/crow-gather` | one JSON per routine (brief, daily, weekly) so the skills skip file reads |
| `bin/crow-accounts`, `bin/crow-memory` | account policy, and memory stored once in `local/memory` and linked into allowed profiles |
| `bin/crow-sessions`, `bin/crow-relaunch` | registry of sessions cut off by a usage limit, and the guarded relaunch |
| `bin/crow_proc.py` | pid lookups (environment, command line, start time): `/proc`, or ps and sysctl on macOS |
| `bin/crow_term.py` | terminal backends (kitty, tmux, print) behind `crow term`, `crow focus` and relaunch |
| `bin/crow-retro`, `bin/crow-digest` | automatic retrospective after every session |
| `bin/crow-tidy`, `bin/crow-releases`, `bin/crow-doctor` | repo hygiene report with safe cleanup, release-track progress (`crow projects`), read-only checks of identity, accounts and stale worktrees (`crow doctor`) |
| `bin/crow-room` | quota room per cdx account (min of 5h and week) and whether a background run may start there |
| `bin/ansi-shot` | render any terminal output to a PNG in your own theme or the bundled one (how the screenshots here are made) |
| `tools/crow-deck` | the terminal deck (Go, Bubble Tea), `crow deck` or `crow watch` |
| `tools/crow-watch` | the previous board, kept as a fallback (not built by `crow`) |
| `skills/` (linked by `crow modules link`) | brief, review, review-threads, mr, wrap, afk, retro |
| `examples/skills/` | starting points for your own routines (daily, weekly) |
| `runbooks/` | short tested procedures |
| [cr-0w-archeotech](https://github.com/Nicolas-Rigaudy/cr-0w-archeotech) | desktop-shell widgets, an optional brick in its own repo |
| `logics/` | the project's own requests, backlog and tasks (Logics workflow) |

</details>

<details>
<summary><b>Develop</b></summary>

- Tests for the helpers: `python3 -m pytest tests`
- Deck tests: `cd tools/crow-deck && go test ./...`
- Regenerate the screenshots: [`docs/screenshots.md`](docs/screenshots.md)
- Procedures: [`runbooks/`](runbooks/README.md)

</details>

## License
MIT, see [`LICENSE`](LICENSE).
