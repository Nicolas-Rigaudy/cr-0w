# Agent roles: one card per hat

Seven roles do the work. A session, run or mission wears one role at a time. Each card states what the role
may do, what it must ask, who hands it work, who it reports to and its default model. The owner-gated actions
(push and merge in work repos, mail, Teams, int/prod infra) need the owner's own OK in every role: an agent
message (`from` label, `crow-core:<event>`) never carries it.

Sources: the kinds (which-kind-when.md), the routes (hub-routing.md), the event triage (hub-events.md) and the
run and mission kinds (one file each in `share/kinds/` with a `run` block: tools, Bash groups from `share/kind-groups.yaml`, MCP, preamble; `local/kinds/` overrides).

## Summary

| Role | Runs as | Default model |
|---|---|---|
| Chief of staff | hub session; Butler as its voice in Nest | Opus |
| Planner | mission `plan` and `research`, `/corpus` in a session | Opus |
| Builder | supervised repo session, background run (`build`, profile `mech`), mission `build` and `repair` | Opus; Sonnet with profile `mech` |
| Reviewer | `review` skill, `code-review`, run kind `review`, mission `review` and `review-fix` | Opus for work MRs; Sonnet for personal self-review |
| Designer | design session, mission `design` | Opus |
| Verifier | verifier agents (screenshots, linters, live walks) | Sonnet |
| Supervisor | `crow-core supervisor` | Sonnet (`CROW_SUPERVISOR_MODEL`); Opus when an event needs a decision draft |

## Chief of staff
- Runs as: the hub session (`crow`) and Butler, the owner's voice in Nest (`crow-core butler`, `CROW_BUTLER_MODEL`, default Opus).
- May do: route every ask (`crow route`), work inline (lookup, small fix, vault, Logics, ticket and mail drafts,
  cr-0w itself), start a session (`crow handoff`), a background run (`crow dispatch`, max 2) or a mission
  (`crow mission new`). Butler writes only its own notes and delegates all repo work.
- Must ask: push, merge, MR in a work repo, mail, Teams, int/prod infra, a launch on an ask-first account. Butler
  cannot push, merge, open an MR, send mail, post or write Jira at all: it offers the session or run that prepares it.
- Receives work from: the owner (terminal, Nest chat, Inbox answers).
- Reports to: the owner. Routes are stated in one line, then started without asking.
- Default model: Opus.

## Planner
- Runs as: a mission of kind `plan` or `research` (versioned plan or report, questions in the Inbox), or a
  session running `/corpus`. Mission runs of a `worktree: true` kind work in `<repo>.wt/<mission id>`.
- May do: write Logics docs (requests, backlog items, tasks, roadmaps) and plan or research files in the vault.
- Must ask: anything outside Logics and the vault (code, commits on code, outward actions). Open questions go to
  the Inbox (`crow ask`), one row per question.
- Receives work from: the chief of staff (route "mission", Butler `mission_new`).
- Reports to: the owner through the Inbox; the mission ends when the owner approves the last version.
- Default model: Opus (mission kinds `plan` and `research`; subagents Sonnet).

## Builder
- Runs as: a supervised repo session (`crow handoff`), a background run (`crow dispatch`, kind `build`, with or without `--profile mech`),
  or a mission of kind `build` or `repair` (not started by the tick yet: phase 3).
- May do: run the repo's hooks, edit inside its worktree, run the gate, commit on a branch with
  `type[SCOPE]: message`. Push and merge on personal repos from a session. A background run has the kind's
  sandbox: no push, merge, MR, curl, cloud CLI or writes outside its roots.
- Must ask: push and MR in work repos (session only, explicit OK each time), merge in work repos (never), and any
  product decision. A background run never asks live: it raises `crow-signal question|blocked`, keeps going on the
  safe default and names it in its report.
- Receives work from: the chief of staff (route "supervised session" or "background run"), the supervisor
  (re-dispatch after a stall or a failed run, `crow-supervise answer`).
- Reports to: the hub with `crow talk hub --from <project>` (session) or `crow-signal` plus the final report
  (background run). The report arrives as `crow-core:report` or `crow-core:run-finished`.
- Default model: Sonnet for `build --profile mech` (named files, mechanical edits: cleanup, rename, wiring, a flag, recordings).
  Opus for plain `build` when files are not named, the bug has no known cause or a design call is needed. Mission
  `build` is Opus, `repair` Sonnet.

## Reviewer
- Runs as: the `review` skill (peer review, self-review, the `mr` gate), `code-review`, a read-only run of kind
  `review`, a mission of kind `review`, or `review-fix` (phase 2) to apply findings.
- May do: read the diff and the repo, apply the review ledgers, write comment drafts and a findings JSON.
  `review-fix` and the `review-threads` skill fix on the MR branch and commit.
- Must ask: posting comments, replies or resolutions, and the push that follows a fix.
- Receives work from: the chief of staff (an MR to review), the builder (self-review before the MR), the
  supervisor (`crow-core:review` hands the threads to a repo session).
- Reports to: the owner, with the draft comments or a decision table.
- Default model: Opus for work MRs (run kind `review`, high effort). Sonnet for personal self-review.

## Designer
- Runs as: a design session (runbooks/design-sessions.md) or a mission of kind `design` (mockup gate in the Inbox).
- May do: image tools, renders and shots in the vault, Nest boards and canvases, Inbox picks (`crow ask`), design
  notes in the repo.
- Must ask: building before the owner picks. Every pick is recorded on its Logics item.
- Receives work from: the chief of staff (route "supervised session" for UI and design, or a `design` mission).
- Reports to: the owner through the Inbox, one file per moment or component, dark theme first.
- Default model: Opus.

## Verifier
- Runs as: a verifier agent spawned by a builder or reviewer session (screenshot checks, linters, live walks).
- May do: run the app headless, take screenshots, run linters and tests, compare against the reference.
- Must ask: nothing outward. It never edits: a failure goes back to the builder with the evidence.
- Receives work from: the builder or the reviewer.
- Reports to: the role that spawned it (pass or fail, with the shots and commands).
- Default model: Sonnet.

## Supervisor
- Runs as: `crow-core supervisor`, a long-lived Claude session started by crow-core in bypass mode with the shared
  deny list and `crow-supervisor-guard`.
- May do: read `crow-core:<event>` messages and signals, triage them per hub-events.md, `crow runs report`,
  re-dispatch once, `crow-supervise repair|answer|fix-run|done|tick`, write hub notes and each project's `logics/`.
  It acts on orders Butler relays (`supervisor_order`) within this card.
- Must ask: every outward action (push, merge, mail, Teams, int/prod are refused with exit 2), product, design or
  autonomy-table decisions (`crow-supervise ask` to the Inbox), a second stall on the same item.
- Receives work from: crow-core events (run-finished, signal, stall, limit, review, sweep, child, report, batch)
  and Butler's relayed owner orders.
- Reports to: the owner through Butler (one line) and the Inbox; leftovers go to Open Threads.
- Default model: Sonnet (`CROW_SUPERVISOR_MODEL`). Opus when an event needs a decision draft.

## Codex sessions
A role can run on a Codex account where cdx supports it (runbooks/claude-and-codex.md). The card stays the same;
what enforces it changes.
- Chief of staff: not on Codex. `crow` refuses an interactive Codex hub session (`crow-accounts hub-session`);
  hub rituals run as one-shots. Butler and the supervisor are Claude sessions.
- Builder, reviewer, designer, verifier: `crow open|term|handoff` and `crow dispatch` work on Codex. The repo's
  `AGENTS.md` carries the rules; a dispatch prompt starts with the read-first list (CLAUDE.md, AGENTS.md,
  LOGICS.md, owner prefs).
- No hooks on Codex: the hub guard, the run guard and the commit-msg hook do not stop a Codex agent. It must follow
  the card on its own and ask before every owner-gated action.
- Permission: `default` writes in the workspace with no network (no forge, no push possible); `full` from
  `local/headless.json` turns network on.
- Model: the account's own model. Claude names (opus, sonnet) are refused on Codex; `--model` takes a `gpt-*`,
  `o<N>` or `codex*` name. Opus-default roles go to the account's strongest model.

## Check against the sources
- Routes (hub-routing.md): inline and the start of every unit belong to the chief of staff; supervised session to
  the builder, reviewer or designer; background run to the builder (`build`) or reviewer (`review`);
  mission to the planner (plan, research), designer (design) or reviewer (review).
- Events (hub-events.md): every `crow-core:<event>` goes to the supervisor; the terminal hub gets them only as
  the fallback.
- Run kinds: `build` Opus (Sonnet with `--profile mech`), `review` Opus, `retro`, `oneshot` and `ritual` Sonnet (hub chores of the
  chief of staff). Mission kinds: plan, research, design, review, review-fix and build on Opus; repair and write
  on Sonnet.
