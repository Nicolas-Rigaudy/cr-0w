---
name: afk
description: Prepare an AFK run (a night, an afternoon, any time the owner is away) about an hour before the owner leaves. Checks the machine, gathers what could run, asks the owner every open question up front, writes the job prompts and queue, sets up worktrees and hooks, then waits for "go" to start orchestrating. Use when the user says "afk", "going afk", "night", "prep the night", "prepare tonight", "overnight", or says they will be away for hours.
---

# AFK prep

Goal: a queue that fills the whole window with nothing paused on a question the owner could have answered before leaving. Follow `runbooks/afk-runs.md` (rules, pacing, report) and use these steps to build the night. Night state lives in `local/state/afk/`.

## 1. Archive the last run
Move the last run's `job-*.md`, `plan.md`, `log.md`, `reports/`, `shots/` and `report-*.html` into `local/state/afk/archive/<date that run started>/`. Keep `preamble-*.md` and any `decisions-*.md` not yet applied.

## 2. Machine check
Run `bin/crow-afk-preflight <path of every repo that might get a job>` and act on it:
- FAIL: fix what is yours to fix (install a missing hook, prune a stale worktree). Tell the owner what is theirs (plug in, reboot or relogin for packages upgraded since boot, scrub a denied pattern from pushed history).
- WARN: say it in one line each, in plain words (e.g. "nothing stops the laptop suspending; closing the lid or idling pauses the runs", never just "sleep isn't blocked"). Start the sleep inhibitor only once the owner says go.

## 3. Gather candidates (scripts, not exploration)
- Runs stopped by a usage limit: `bin/crow-sessions` and `bin/crow-runs list`.
- Pending owner decisions already taken: `local/state/afk/decisions-*.md` (they unblock items).
- Each registered project in `local/projects.yaml` (personal first; work repos only as local-only jobs): `logics-manager status` in the repo for the next eligible items, and the "Next eligible" line of its last AFK report.
- The `## Crow` section of `Open Threads.md` (`bin/crow-state path threads`) (format: `runbooks/open-threads.md`). Ignore `## Me` and `## Waiting`.
For each candidate, note what it needs: a database, a GUI, cloud access, a visual choice, an owner decision. Anything the machine can't provide goes on the "needs env" list.

## 4. Ask the owner, once, before writing anything
Use AskUserQuestion (self-contained questions with context and a recommendation, at most 4 per call):
1. Which jobs go in (multiSelect, grouped by project, one line each on what it would deliver by morning).
2. Every decision a chosen job would otherwise pause on: visual choices with mockups when they exist, product choices, push/merge permissions in repos with their own push rule.
3. The morning time and which accounts may run (show `cdx status`).
Record the answers in `local/state/afk/decisions-<today>.md`.

## 5. Write the jobs
- One `job-<project>-<topic>.md` per job: the matching preamble with `{RETURN}` replaced by the owner's return time, (`preamble-personal.md` pushes, `preamble-work.md` local only) followed by the repo path, the worktree to create (`<repo>.wt/<topic>`), the expected commit identity from `local/projects.yaml`, the owner's decisions that apply, files to leave alone ("Protected"), the task, and when to stop.
- Add one fallback job per active project: "next eligible roadmap item, same rules".
- Queue each job in priority order with `crow queue add --job job-x.md --when tonight` (`--account` for its account). `crow queue` is the only source of order. Drop the leftovers of the last run first (`crow queue drop <id>`). Core lists AFK jobs and never starts one.
- `plan.md`: the numeric floors (5-hour and weekly) under which no new run starts on each account, the lanes and dependencies, and the "needs env" list.
- Create each worktree now and check its hooks (`commit-msg`, `pre-push`) resolve.

## 6. Hand over
Show the owner the queue as a short table (job, account, expected result, stops when) plus the WARNs left. On "go":
- start `bin/crow-keep-awake` as a background command and check it prints `awake for`;
- append the start line to `log.md`;
- orchestrate per `runbooks/afk-runs.md`. Core writes the report (a "Queue report" note) from its log.

After each write of the summary, run `bin/crow-afk-summary check` and fix every key it names.

Write each decision in the summary (`decisions[]`) to be answered from the Nest Inbox alone, without opening a report:
- `q`: the full question. Each question of a project has its own wording. Keep the wording once written: core finds an answer by project and wording, and a reworded question comes back as open.
  - To ask the same question again on the same date, write a new wording (say what changed). The same wording stays closed by its first answer.
  - Add a new question at the end of the project's list. One added above moves the numbers under the owner's click, and the Inbox refuses that answer.
- `context`: what happens today, why it matters and the measured facts, in Markdown. Lists and tables render. The Inbox does not show `rows`.
- `options`: a `label` and a `note` each. The note says what changes if the owner picks it, and what it costs.
- `recommend`: the label of the recommended option, word for word.
- `doc` (optional): a fuller `.md` or `.pdf` file under `local/state/afk`, as `"doc": "505/proposed-list.md"`. It opens from the detail. The context still carries what the choice needs.

Whenever you ask the owner to run steps (install, merge, relogin), put the exact copy-pasteable commands in that same message. Never point at "the line above" or a report.

In every job prompt, a paused visual or UX choice must ship with its options rendered to PNG (same framing, one per option, under the run's shots dir) before the run ends. "Paused, not rendered" is a miss (themes run 2026-11-04 left 5 choices unrendered). Cost is not a reason to skip: a cheap render of 2 options beats a text-only question.
