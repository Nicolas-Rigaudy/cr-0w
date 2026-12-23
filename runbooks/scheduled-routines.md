# Scheduled routines: timers, locks, retries, receipts

`bin/crow-routine` (also `crow schedule`) owns every crow timer. One definition gives a timer that survives sleep, a lock, a retry policy and a receipt per run. `crow schedule check` says which job went quiet, with no model call.

## Add a routine
```
crow schedule add <name> (--at HH:MM [--days Mon..Fri] | --every 10m | --calendar "<OnCalendar>") \
    [--retry 30m,60m] [--grace 30m] [--jitter 5m] [--lock <name>] [--desc "..."] -- <command> [args]
```
- systemd: writes `crow-<name>.timer` and `.service` in `~/.config/systemd/user/` (`CROW_SYSTEMD_DIR` overrides), `Persistent=true` for calendar times, then `enable --now`. Both files carry a "Written by crow-routine add" mark; `rm` refuses files without it.
- WSL (`microsoft` in /proc/version, or `CROW_ROUTINE_BACKEND=wsl`): a Task Scheduler task `crow\<name>` with WakeToRun, StartWhenAvailable and IgnoreNew. `--calendar` is systemd only.
- The definition lives in `local/state/routines/<name>.json`. Run `add` again to change it.
- The scripts' `install-timer` verbs (crow-retro, crow-toolwatch, crow-dealwatch) call `add`.

## What a run does (`crow-routine exec <name> -- cmd`)
1. Takes the lock `local/state/locks/<lock>.lock` (flock, holder pid inside). Held: skipped receipt "locked by <pid>", exit 75 (a success for the unit).
2. Runs the command, passes its output through, keeps the last line as the summary. A last line starting `skipped:` gives a skipped receipt.
3. On failure (any non-zero exit of the command, 75 included) with retries left: a transient `systemd-run --on-active` unit (WSL: a one-shot task) runs the next attempt; the receipt carries `retry_at`. Retries are separate runs with their own receipts.
4. After the last retry: a final fail receipt "failed after N attempts: ...", a critical desktop notification, and `check` lists the job as failed.

`crow lock <name> -- <cmd>` gives the same lock to any command.

## Receipts
`local/state/receipts.jsonl`, one line per run: job, kind (routine, watcher, run), started, ended, result (ok, fail, skipped), summary, next_due, grace, attempt, exit. Dispatched runs (`crow runs`) add `run:<project>/<label>` receipts, once per run id.
- `crow schedule since today` (or `24h`, an ISO time; `--json`): what ran.
- `crow-routine receipt <job> --result ok --summary "..." --next-due +1d`: a receipt from a script that is not a routine.
- `crow schedule check [--json]`: jobs whose last receipt is past `next_due + grace` (stale; says when the timer is paused) or failed after the last retry. Exit 1 when any. Grace defaults to 30 min plus the jitter.
- `crow schedule list`: timers, definitions, next run (from the schedule, `-` while paused), last receipt and status side by side.

## Operate
- `crow schedule pause|resume|run <name>` keep their JSON output for Nest and crow-core. `run --account <a>` runs once on another account.
- Remove: `crow schedule rm <name>`. Removing writes a skipped "routine removed" receipt so `check` stops flagging it.
- Logs: `journalctl --user -u crow-<name>`.

## Test on a paused timer
1. `crow schedule add receipt-probe --every 1m --grace 1m -- /bin/sh -c 'echo probe ran'`
2. After two receipts (`crow schedule since 10m`), `crow schedule pause receipt-probe`.
3. Two minutes later `crow schedule check` prints `stale receipt-probe: ... late (timer paused)` and exits 1.
4. `crow schedule rm receipt-probe`, then `check` again.

## Prepared rituals (`bin/crow-ritual`)
Brief, daily, weekly and mgmt-weekly run headless before the owner needs them, read only, and save their output.
1. Times live in `local/rituals.yaml` (template `examples/rituals.yaml`): `at`, `days`, optional `skill`, `args`, `account`, `jitter`, `retry`, `grace`, `min_5h` / `min_week` (% left the account needs, else the run is refused and retried) and `once_a_day` (skip when today's output exists; `--account` bypasses both checks).
2. `crow-ritual install` adds one routine per ritual (`ritual-<name>`, shared lock `ritual`, retry 20m). Run it again after changing a time.
3. A run picks an account (`crow-accounts pick --scope hub`, or the ritual's `account`), runs the skill with the `ritual` sandbox kind (crow_lib: read tools, gather and forge read scripts, no Edit, Write or posting) and saves the final message as `<notes>/Rituals/<YYYY-MM-DD> <name>.md` with front matter `kind, skill, at, account, run_id, status: draft`. The receipt summary is the output's title.
4. A ritual that makes its own files lists `writes` (folders: a notes kind such as `rollups`, a hub-relative or an absolute path) and `commands` (extra Bash prefixes, e.g. a renderer; `bin/` scripts in both path forms) in its spec, plus `budget` and `timeout_min` when the default 3 USD / 20 min is short. The run then gets Edit/Write under those folders only (`--add-dir` each), those commands and `crow ask post`, and a prompt that says to post the ask and end without waiting. The shared denials (push, MR/PR writes, curl, WebFetch) still apply. The weekly uses this for its rollup, slide source and slides folder.
4. crow-core serves these files in the `reports` section (kind from the front matter, `prepared: true`). Nest reads them there.
- Headless runs have no claude.ai connectors and no MCP server. Tokens stay outside the run: `crow-gather weekly` reads the team's Jira tickets (`crow_sprint.search`) and the week's mail (`crow-today mail`) in its own process, and Confluence comes from the local mirror (`crow-confluence search`). Other sources are named on a `Missing:` line. mgmt-weekly is still a local-data draft.
- Run one now: `crow schedule run ritual-brief`, or `crow-ritual run brief` in the foreground. `crow-ritual list` shows the times and today's file.
