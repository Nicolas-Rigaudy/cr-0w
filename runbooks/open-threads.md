# Open threads

One note in the vault crow folder: `Open Threads.md` (`bin/crow-state path threads`; `local/state/open-threads.md` only while `vault.crow_dir` is unset). It lists open work by who acts. It stays a plain checkbox list that Obsidian Tasks can read.

## Format
```
## Me
- [ ] 2026-10-22 [project] text → next step
## Crow
- [ ] 2026-11-02 [project] text → next step
## Waiting
- [ ] 2026-11-02 [project] Person: text → next step
```
- Line shape: `- [ ] YYYY-MM-DD [project] text → next step`. The date is the last touch.
- `## Me`: the owner acts.
- `## Crow`: the hub or a project session acts, on work that has no Logics item.
- `## Waiting`: someone else acts. The text starts with the person's name, then a colon.
- Moving an item to another actor means moving the line and re-dating it.
- Optional due date: `📅 YYYY-MM-DD` at the end of the line (Obsidian Tasks marker). `crow-pending` reads it and the brief lists the line once it is past due (runbooks/pending-items.md).

## Rules
- Done means gone. A ticked item leaves the file in the same write and is logged with `bin/crow-log "[project] done: text"` (daily note, CR-0W section).
- Never write a status note here. Project state goes to `Status.md`, constraints and decisions to one note each in `Decisions/`.
- Threads hold only work outside Logics. Work with a Logics item is tracked there: link the item, never add a line (two places to track go stale).
- Stale: no touch for 7 days. The brief asks about at most 3 a day (`bin/crow-threads stale`): done, still on or drop. Done and drop run `bin/crow-threads close "<text>" --reason "<why>"` (`--done` logs it as done); still on runs `bin/crow-threads refresh "<text>"`. `crow-gather` still flags `STALE` past 14 days in `open_threads`.
- Closed lines go to `Closed Threads.md` next to this note: the original line, then `  ← closed YYYY-MM-DD: reason`, under a `## YYYY-MM-DD <origin>` heading (`brief`, `cleanup`).
- One line per item. Update a line in place, never duplicate it.

## Grooming (when the file grows past ~30 lines)
1. Back up the file to the scratchpad first.
2. Drop lines already tracked by a Logics item or a ticket; the tracker is the source.
3. Ask the owner which lines are done, settled or still live (one prompt, grouped).
4. Important stale work: turn it into a ticket (dedupe first, draft shown) or a Logics request in the owning repo, then drop the line.
5. Low-value ideas: park them as a Logics request or in the project's decision note, not here.
6. Log each removal with `bin/crow-log`.

## Who reads and writes
| Skill | Access |
|---|---|
| `wrap`, `eod` | Write: add, update, move, remove done lines |
| `brief` | Read: Me first, then Waiting with age in days. Write: answers on today's stale asks through `crow-threads close` / `refresh` |
| `crow-gather brief` (`live_checks`) | Read: flags Me and Waiting lines that look done (item Done, branch or MR merged) or whose person replied by mail; lists replies to waited-on items and pipelines red since the last brief. Writes only its marker `local/state/brief-checks.json` |
| `afk` | Read: the Crow section only |
| `crow-threads reconcile` | Write: drops `## Crow` lines whose work landed (item Done, branch merged, MR merged) and logs each; proposes Me, Waiting and open-item lines. Daily from the supervisor sweep (`crow-supervise tick`); the brief shows the last result (`reconcile`) |
| `crow-supervise done` | Write: files a child's done report under `## Crow`, task cut to its first sentence, MR state stated honestly |
| `crow-threads stale/close/refresh` | Write: picks at most 3 stale lines a day (`local/state/threads-asked.json`), archives closed lines in `Closed Threads.md`, re-dates refreshed ones, logs each |
| `crow-pending` | Read: every section through the pending schema. Never purges this note: ticked `- [x]` lines show in the brief as `done_to_log` |

Any new writer follows this runbook and does not add other sections.
