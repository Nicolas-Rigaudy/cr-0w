# Roadmap upkeep

Keep a repo's Logics roadmap doc in step with its requests while crow works. Tool: `bin/crow-roadmap`.

## Format

Under `# Milestones`, one `## <n> - <name> (Now|Next|Later)` per milestone, in execution order. A heading
ending in the lane word (`## 7 - Later`) also counts. Each milestone has `- Goal:`, optional `- Target:`,
`- Scope:` (refs in execution order, one sub-bullet each), `- Exit signal:` and a `- Progress: d/n closed`
line written by `sync`. A delivered milestone gets ` (delivered)` on its heading and its exit signal starts
with `Met YYYY-MM-DD:`. A request's lane is the lane of the milestone that cites it.

The doc is the registry's `release.roadmap` for the repo, else the newest `logics/roadmap/road_*.md` with
`> Status: Active`. A pinned doc that is missing or marked `Superseded` gives way to the Active one.
`--roadmap PATH` overrides it.
`crow-ready` and the autopilot gate read the same doc: projects in registry order, then inside each one open
milestones in order, unplaced items (newest first), then parked work. A ref the roadmap names itself is placed
there, whatever milestone its request is in. `crow-ready` names a missing pinned file in `skipped`.
Exception: a project planned in another repo (its `release.roadmap` points outside its own checkout) gets no
roadmap order from the gate. That doc names the other repo's refs.

## Item header fields

Optional lines in the header of a backlog item. `bin/crow_gate.py` reads them, `crow-core autopilot plan <project>`
says what each item waits for.

- `> Gate:` who the item needs. Without it an item is `unattended`. An unknown value, a malformed line or two
  `Gate` lines hold the item.
  - `unattended`: starts when its turn comes.
  - `prep`: the run does all it can, writes its questions last and parks with its branch. Questions found in one
    tick go out as one Inbox doc (copy in the vault Drafts). The answer starts the next round on the same branch,
    ahead of the project's other items. In a doc of several items the answer names each one (`item_12: 1 yes`).
    The questions of an item it does not name go out again. Landing skips the branch until a round writes its
    `done.vN.md`. A round that ends with neither file waits for the owner.
  - `live`: while the owner is in Nest (an action in the last 15 minutes) one Inbox row asks to start it. It starts
    on a yes, with the owner still there. A yes holds 15 minutes, then the row comes back. "Not now" asks again 12
    hours after that answer.
  - `owner`: never starts from autopilot.
- `> Kind:` the work kind (`build`, `mech`, `design`...). `mech` starts the run on the `mech` profile
  of the build kind (smaller model and budget). Recorded on the start, no effect for the other values.
- `> Touches:` the files or folders the item changes. Two items of one repo run together only when both name
  areas that do not overlap. Without the line an item counts as touching any file, and runs alone in its repo.
- `> Source:` where the item came from, for example `github#12` or `jira#AB-34`. Recorded on the start.

State: `local/state/autopilot/parked.json`, questions and answers in `local/state/autopilot/prep/<project>/<ref>/`.

## Commands

- `crow-roadmap place <ref> [--lane now|next|later] [--after <ref>]`: cite a request (or item). New refs go
  to the first open milestone of the lane, Later by default. A ref cited in another lane is moved.
- `crow-roadmap move <ref> --before <ref>`: reorder. The Projects page ranks Ready items by first mention in
  the roadmap, so reordering the doc reorders the page.
- `crow-roadmap sync`: progress lines, and delivery once every exit ref is closed (Done, Obsolete, Withdrawn,
  Archived). Exit refs are the ones cited in the exit signal, else every ref of the milestone.
- `crow-roadmap lint`: Ready items whose item and request are both uncited, and open milestones citing
  nothing. Exit 1 when it finds any. The brief shows the count.
- All take `--repo-root` and `--dry-run`.

## Automatic upkeep

A PostToolUse Bash hook (`crow-roadmap hook`, installed per profile with `crow-roadmap install [ACCOUNT]`,
checked by `crow doctor`) reads every `logics-manager` call:

- `flow new|scaffold|deliver|split|promote`: each `req_` ref in the output is placed in Later.
- `flow start <ref>`: the ref's request moves to Now (the first open Now milestone).
- `flow closeout|close|finish|withdraw`: `sync`.

It tells the session what it changed so the doc gets committed with the work. It is silent in repos without
a roadmap doc and never fails the call. `/wrap` also runs `sync` for each repo touched.

The hook lives in profile settings because the corpus, implement-task and lifecycle-ops skills are bundled by
logics-manager and get overwritten on update; logics-manager itself is an external CLI.

## Limits

- Trailing notes on a moved line (for example "(after the MR session)") stay where they were.
- `place --lane now` is refused when every Now milestone is delivered: add the next milestone by hand.
- Rewriting milestone content (goals, exit signals) is manual.
