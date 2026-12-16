---
name: brief
description: Morning briefing. One screen covering reviews waiting, sprint, open MRs/PRs, open threads, vault tasks, background runs, plus mail/calendar when connected. Ends with a suggested top 3. Use when the user says "brief", "briefing", "what's on today", or starts the day.
context: fork
model: sonnet
effort: low
background: false
allowed-tools: Bash(bin/crow-gather:*) Bash(bin/crow-mrs:*) Bash(bin/crow-log:*) Bash(git fetch:*)
---

# Brief

Runs in its own context (no conversation history): everything needed is gathered below. Return only the brief.

## Pre-gathered
Everything the brief needs from files and scripts, as one JSON (`bin/crow-gather brief`; keys below refer to it). Don't read state files or rerun these scripts.
!`"${CLAUDE_PROJECT_DIR}/bin/crow-gather" brief --json 2>&1 || true`

`modules` lists the bricks that are on (crow.yaml); keys of off bricks are absent: skip the step or section that reads a missing key, without a placeholder.

Keys: `today_priorities` (null unless dated today), `afk` (summary of a run since yesterday, log tail, report path), `open_threads` (`Me`, `Waiting` as "<age>d [tag] text", STALE past 14 days; other sections only counted), `stale_threads` (today's stale-thread asks: `section`, `line`, `age`; at most 3 a day), `pending` (`runbooks/pending-items.md`: per source items, waiting and settled rows to purge; `overdue` as "<n>d late [source/kind] who: text"; `done_to_log`: ticked Open Threads lines to log with crow-log, then remove), `status`, `activity` (crow-activity since yesterday), `notes` (vault notes, 3 days), `releases`, `tidy` (safe cleanups already applied, `runbooks/repo-tidy.md`), `fleet` (Logics next moves, reviews left out), `long_sessions` (past 120k, `runbooks/long-sessions.md`), `accounts` (headroom), `usage_split` (token cost split, 14 days; baseline in `local/state/research/token-baseline-2026-11.md`), `runs` (today's runs that did not succeed), `mrs` (open MRs and PRs read live: `rows` with project, ref, title, role, draft, pipeline, failure, threads_open, updated; `branches_without_mr`; `red_mains` (failed default-branch pipelines: project, branch, failure, url, at); `forge_errors` when a forge failed), `live_checks` (live state since the last brief, see step 1b), `vault_tasks` (due on or before today, inbox count), `checks` (crow-checks rows: sprint rituals, 1:1s, old mail, rituals, overdue notes, Confluence mirror failed or older than 2 days), `retros` (reports since the last brief, pending proposals, worker status), `toolwatch` (latest tool-update note while it has open proposals, else null), `targets.activity_log`. A source that failed is `{"error": ...}`; `_cut_to_fit` lists fields shortened to stay in budget.

Read-only except for one activity-log line. Target: **one screen, ≤ 40 lines**. Gather cheaply, in this order.

## Gather
-1. **Refresh before stating state**: `mrs` is read live at brief time (`crow-mrs json -f`): use its rows (state, pipeline, open threads) before saying an MR is open, red or waiting. Run `git fetch -q` in every repo you cite before saying a branch is behind. State files and the activity log lag the same morning; the owner has had to say "check again, some of it is outdated". Run every command alone: no pipes, `&&` or `2>&1` (a headless run refuses them). To re-read an MR, run `bin/crow-mrs json -f` bare and read its output.
0. **Last AFK run first**: if `afk.summary` is set, start with how the run ended (its notes and project lines). Never state how the night ended without it; if `afk.log_tail` shows jobs since yesterday evening and `afk.summary` is null, say which jobs never finished and offer to compile the report (see `runbooks/afk-runs.md`, Morning).
1. **Open threads + status**: `open_threads` and `status` (format: `runbooks/open-threads.md`). Show `Me` first, then `Waiting` with each line's age. Then every `pending.overdue` line (a follow-up past its due date, any pending source). `## Crow` is left out on purpose. Never write a status note into the file. Threads hold only work outside Logics: never add a line for something with a Logics item, link the item instead.
   - **Stale threads** (`stale_threads`, lines untouched for 7 days, any section, at most 3 a day, already capped by `crow-threads stale`): ask one short question per line, done / still on / drop, in one `AskUserQuestion` call (main session) or the Nest ask dock. File each answer at once: done → `bin/crow-threads close "<unique text>" --reason "<why>" --done`; drop → `bin/crow-threads close "<unique text>" --reason "<why>"`; still on → `bin/crow-threads refresh "<unique text>"`. Close moves the line to `Closed Threads.md` with the reason; nothing else edits it. Empty list, nothing asked.
1b. **Live checks** (`live_checks`, `bin/crow_brief_checks.py`): never repeat a thread as current without them.
   - `threads`: one row per open `Me`/`Waiting` thread with a live flag. `looks done` (its Logics item is Done, its branch or MR merged; `why` says which): show it with the reason and offer `crow-threads close ... --done`. `replied` (the waited-on person mailed since the thread date; `why` has sender, date, subject): show it as "replied, check". `replied` matches the sender on first name only: a namesake can trigger it, so read the subject. `no reply`: show the thread with "still waiting since N days". `not checked`: the thread is older than the mail read covers; show it with its age and no reply claim.
   - `mail_replies`: replies from waited-on people received since `since_last_brief` (sender, subject, preview, the thread it answers). They go in "New since the last brief".
   - `red_pipelines.new`: pipelines red now that were not red at the last brief (open MRs and default branches). `still_red` only counts. They go in "New since the last brief"; a red pipeline on the owner's own MR also goes in "Needs you".
   - `mail_unread` + `mail_to_check`: the mailbox script could not read mail (`mail_unread` says why). When Microsoft 365 tools are available in this session, search the mail from each `mail_to_check` person since its `since` date (`outlook_email_search`, read only) and report replies the same way. Without them, one line: "mail replies not checked (<mail_unread>)". With `mail` off in `modules`, skip it without a line.
2. **Forge activity**: `activity`. Don't explore repos further. "My open MRs" lists every open MR with its unresolved thread count.
   - "My GitLab/GitHub actions" are the owner's OWN outgoing actions (comments he left on others' MRs, MRs he accepted). Never put them in "Needs you" and never write "comments from you" as a to-do: a comment he left on a colleague's MR is waiting on the colleague. Only "Awaiting my review", unresolved threads on "My open MRs", approvals pending and failed pipelines on his MRs belong in "Needs you". If all three are "none", write "Nothing waiting on you (no review, no open MR)".
   - Comments on MRs may be SonarCloud's quality-gate note posted through the owner's token (crow-activity filters them). Never read an action as a review he gave unless it is clearly his.
   - Use the actions only as context ("reviewed !210"), and only when it changes the day (e.g. a review he gave that is still unanswered after 2+ days).
3. **Tracker** (optional, e.g. Jira through the Atlassian MCP; skip if none is connected): `searchJiraIssuesUsingJql` with
   `assignee = currentUser() AND sprint in openSprints() AND statusCategory != Done ORDER BY priority DESC`
   Ask only for key, summary, status and priority fields.
4. **Vault tasks**: `vault_tasks.due` (already filtered to due on or before today) and `vault_tasks.inbox_files`. Don't read notes further.
5. **Release tracks**: `releases`.
6. **Long sessions**: each line of `long_sessions` goes under "Needs you" with the proposal: `/wrap`, then split the rest into `crow handoff` runs with one narrow end state each. Nothing listed, nothing printed.
   **Background runs**: `runs.not_succeeded` (running or failed). **Accounts**: from `accounts`, one line only when the recommended account is under 30% or an account the owner uses is blocked (with its reset).
   **Checks**: each row of `checks.rows` goes under "Needs you" as "what (why): action", the same rows as the deck's You decide. `checks.skipped` lists sources it could not read; say nothing about them.
   **Logics next moves**: from `fleet`, only moves that unblock work (blocked docs, a task at 100% in a repo in delivery); skip pure closeout chores unless nothing else is open.
7. **Retros**: `retros.reports` (one line each: project, what was applied; open a report only when its name says nothing), `retros.pending_proposals`, and failures from `retros.status`.
   **Tool updates**: when `toolwatch` is set, one line: the note name and its open proposals count, then the proposals (at most 5). In the main session, ask which to take up in one `AskUserQuestion` (multi-select); each pick becomes a Logics item or a line in an existing one, then tick it in the note (`- [x]`). Declined ones get ticked too, with "(declined)".
8. **Mail + calendar**: only if `mail` is in `modules` and Microsoft 365 tools are available in this session; with `mail` off, skip the step without a line. Today's meetings, and unread mail that needs a reply. If unavailable, print one line saying so and move on.
9. **Owner notes**: from `notes`, mention anything that changes the day (a #blocage, a #decision, a note for tomorrow) in one line each. Then pick at most three live topics (open threads, sprint tickets, release tracks) with no trace in the notes or activity for 3 days and ask them in one `AskUserQuestion` call, only in the main session; file answers with `bin/crow-note ... --section capture`. Nothing stale, nothing asked.

Skip any source that errors and note it in one line at the bottom.

## Output (exactly this shape, skip empty sections)
```
# Brief: <weekday DD/MM>

## 🎯 Your priorities today
- each line of today.md with its state (done / open), then what blocks it; skip if the file is not dated today

## 🔴 Needs you
- review feedback on my MRs (unresolved threads, always first: fixing it gets them merged), reviews waiting on me (they unblock devs), approvals pending, failed runs, overdue tasks

## 📅 Today
- meetings and recurring rituals (listed in `local/context.md`), deadlines

## 🏃 Sprint
- KEY status: summary   (mine, in priority order)

## 🆕 New since the last brief
- replies to waited-on mail (`live_checks.mail_replies`): who, subject, the thread it answers
- pipelines turned red (`live_checks.red_pipelines.new`): where, failing job

## 🧵 Open threads
- stale (>3 days) or due ones only, each with its live flag (`live_checks.threads`): looks done (why), replied, still waiting N days

## 🚀 Release tracks
- one line per track: name → target, next milestone (or "no roadmap yet"); then one suggested next step for the most recently active personal project
- for each repo with a roadmap doc, `bin/crow-roadmap lint --repo-root <path>`: show "N Ready items in no milestone" when N > 0 and offer to place them (`crow-roadmap place <ref> --lane ...`)

## 🧹 Repos
- what crow-tidy cleaned (one line), then per project only: uncommitted work, unpushed main, branches older than 3 days (offer to merge/delete), worktrees in /tmp

## 🔁 Learned
- one line per retro since the last brief (what changed); pending proposals to approve; failed retros
- tool updates: note name, open proposals (from `toolwatch`)

## ✅ Suggested top 3
1. …  (follow the priority order in CLAUDE.md)
```

## After
Run `bin/crow-log "[hub] brief"` (writes `- HH:MM [hub] brief` to the daily note's CR-0W section). Nothing else. A prepared run (timer, read only) skips this step: `crow-ritual` logs it.
