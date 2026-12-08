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
3. On failure with retries left: a transient `systemd-run --on-active` unit (WSL: a one-shot task) runs the next attempt; the receipt carries `retry_at`. Retries are separate runs with their own receipts.
4. After the last retry: a final fail receipt "failed after N attempts: ...", a critical desktop notification, and `check` lists the job as failed.

`crow lock <name> -- <cmd>` gives the same lock to any command.

## Receipts
`local/state/receipts.jsonl`, one line per run: job, kind (routine, watcher, run), started, ended, result (ok, fail, skipped), summary, next_due, grace, attempt, exit. Dispatched runs (`crow runs`) add `run:<project>/<label>` receipts, once per run id.
- `crow schedule since today` (or `24h`, an ISO time; `--json`): what ran.
- `crow-routine receipt <job> --result ok --summary "..." --next-due +1d`: a receipt from a script that is not a routine.
- `crow schedule check [--json]`: jobs whose last receipt is past `next_due + grace` (stale; says when the timer is paused) or failed after the last retry. Exit 1 when any. Grace defaults to 30 min plus the jitter.
- `crow schedule list`: timers, definitions, last receipt and status side by side.

## Operate
- `crow schedule pause|resume|run <name>` keep their JSON output for Nest and crow-core. `run --account <a>` runs once on another account.
- Remove: `crow schedule rm <name>`. Removing writes a skipped "routine removed" receipt so `check` stops flagging it.
- Logs: `journalctl --user -u crow-<name>`.

## Test on a paused timer
1. `crow schedule add receipt-probe --every 1m --grace 1m -- /bin/sh -c 'echo probe ran'`
2. After two receipts (`crow schedule since 10m`), `crow schedule pause receipt-probe`.
3. Two minutes later `crow schedule check` prints `stale receipt-probe: ... late (timer paused)` and exits 1.
4. `crow schedule rm receipt-probe`, then `check` again.
