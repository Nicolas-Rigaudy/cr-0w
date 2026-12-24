# Runbooks

Short, tested procedures for things the hub does often. Read the matching runbook
before exploring; update it when reality differs. One file per procedure.

- `runbooks/`: generic, publishable (no names, companies or personal paths).
- `local/runbooks/`: private specifics (accounts, repos, people), indexed in `local/runbooks/README.md`.

Promote a runbook to a skill (`skills/`, listed in a brick manifest under `skills` or `hub_skills`; private ones in `local/hub-skills/`) once the user would
want to trigger it by name.

## Index
- `logics-task-closeout.md`: close a Logics orchestration task (scoped AC proof, validation, repair side effects).
- [install-and-update](install-and-update.md): engine vs data dir, install, `crow update`, restore on a new machine
- [land-stage](land-stage.md): from a finished run to main: personal runs that land by themselves (`land: auto`), review, one repair, landing or MR draft, `crow land`, `land_hook`
- [away-mode](away-mode.md): let the butler keep personal projects moving while the owner is away: turn it on, what it may do, repairs, parking, report, log
- [hub-events](hub-events.md): `crow-core:<event>` messages in the hub session (run finished, signal, stall, limit, review, batch): who sends them, how to triage each, quiet hours and rate
- [which-kind-when](which-kind-when.md): session, background run or mission, the three tests in order; shown in Nest and followed by Butler
- [find-a-skill](find-a-skill.md): find and turn on a skill or connector that is off in the hub
- [agent-roles](agent-roles.md): one card per role (chief of staff, planner, builder, reviewer, designer, verifier, supervisor): may do, must ask, receives work from, reports to, default model; Codex sessions
- [hub-routing](hub-routing.md): `crow route` picks inline, supervised session, background run or mission per ask, one stated line; dispatch refuses push, merge, mail, Teams and int/prod prompts
- [dispatch-background-runs](dispatch-background-runs.md): start, track and recover cdx background runs in project repos; isolated runs (`--isolate`) and `crow-isolation-probe`
- [review-findings](review-findings.md): read-only review run of one MR, its findings JSON schema, resume for the apply phase
- [shared-agents](shared-agents.md): the shared reviewer and verifier agents (`.claude/agents/cr-0w-*.md`), their models, and `crow-agents link` into a repo
- [cost-audit](cost-audit.md): measure token spend by context size, model, project and skill; re-measure after a change
- [sub-project-work](sub-project-work.md): hand repo work off with `crow handoff`, or `crow work` for lookups; the hub guard hook
- [open-project-session](open-project-session.md): open a project session in a new kitty window from the hub (HOME + inherited Claude markers)
- [session-retros](session-retros.md): daily retro batch (Mon–Fri timer → no-model pre-filter → one /retro run → dated report with skipped list)
- [tool-update-watch](tool-update-watch.md): weekly read of crow's tool changelogs (no-model check → one Sonnet run → vault note with proposals, last_read bumped after)
- [scheduled-routines](scheduled-routines.md): `crow schedule add` timers with lock, retry and wake from sleep; JSONL run receipts; `crow schedule check` flags quiet jobs with no model; prepared rituals (`crow-ritual`) save brief, daily and weekly drafts
- [agent-tooling](agent-tooling.md): third-party agent tools installed (code graph, graphify, ast-grep, claude-hud), pinned versions, verdicts, undo
- [service-tokens](service-tokens.md): personal API tokens in the keyring via `crow secret` (store, read without printing, rotate, revoke), registry in local/tokens.yaml
- [ci-secrets](ci-secrets.md): prod-scoped CI variables and secrets (owner runs the generator script; scope/protect rules)
- [reproduce-ci](reproduce-ci.md): run the tests as the GitHub runner sees them (bwrap, fresh clone, Python 3.12, no cdx, no `local/`) when a test is red only in CI
- [interrupted-sessions](interrupted-sessions.md): quota warning before a usage limit, `crow rescue` for every session it stopped, relaunch one by id
- [new-account](new-account.md): bring a fresh cdx profile up to crow parity (memory links, env, hooks, skills, MCP); `crow doctor` checks it
- [memory](memory.md): memory lives in local/memory, linked into allowed cdx profiles (never copied)
- [design-sessions](design-sessions.md): design work that survives compaction: `design-notes.md` convention, post-compact hook, `crow-crop` crops and contact sheets
- [design-canvas](design-canvas.md): add or change boards in a Design canvas artifact without losing the owner's layout (live index merge, one file per publish)
- [motion-iteration](motion-iteration.md): Nest animations: record the Lab reference and the app (seeked, lossless), `motion-check` timeline lint, side-by-side `motion-compare` sheets, one joined clip per verdict ask
- [design-references-in-items](design-references-in-items.md): cite only files a Decision.md approves; re-check Sources copied from parent items
- [visual-concepts](visual-concepts.md): purpose, content, flat sketches, then image-model prompts before any render run for a visual world
- [tui-render](tui-render.md): render a TUI (or ANSI mockup) to PNG in the kitty theme at real monitor sizes; fallback-glyph and contrast checks
- [afk-runs](afk-runs.md): unattended AFK runs (night or day): queue, guardrails, pre-push denylist, return report
- [repo-tidy](repo-tidy.md): daily repo hygiene via `bin/crow-tidy` (safe auto-cleanup in the brief) and the by-hand cleanup steps
- [own-routines](own-routines.md): write your own daily/weekly-style skills in local/hub-skills from the generic examples
- [personal-domain](personal-domain.md): personal domain on Cloudflare Registrar and DNS, page on Cloudflare Pages, tailnet-only subdomains with a DNS-01 wildcard cert
- [ship-command](ship-command.md): when the user's `/ship` fits the `mr` skill (personal GitHub only, after the gate) and the first-trial checklist
- [live-claude-session-test](live-claude-session-test.md): drive a hidden tmux Claude session to live-test hooks and permission prompt answers
- [readme-showcase](readme-showcase.md): method for a marketing README per repo (visuals, header options, structure, audit, preview)
- [claude-and-codex](claude-and-codex.md): what changes on a Codex account (instructions, skills, permission, models) and what the hub guard covers
- [codex-download-relay](codex-download-relay.md): hub-side downloader (`crow-download-relay`) for signed URLs a run without network cannot open
- [long-sessions](long-sessions.md): hub automatic handoff at 120k through cdx, then the fallback: context cap at 200k, warning at 120k, when to wrap and how to split one session into scoped handoffs
- [vault-capture](vault-capture.md): `crow note`, `crow notes` JSON, the `eod` skill and the capture tags that feed every recap
- [tui-review-ux](tui-review-ux.md): review-tool UX research for the deck MR page: stage rail, whose-move rule, badge options, TUI constraints
- [tui-home-ux](tui-home-ux.md): home dashboard UX research: triage table, day timeline, project cards
- [tui-agents-ux](tui-agents-ux.md): agent monitor UX research: process table, day lanes, inbox-first
- [tui-projects-ux](tui-projects-ux.md): project portfolio UX research: ledger, runway gantt, who-acts lanes
- [tui-usage-ux](tui-usage-ux.md): token and cost usage UX research: ledger, runway timeline, account cards
- [tui-themes-ux](tui-themes-ux.md): TUI theme research: axes a theme can change, four skeleton-level theme specs
- [open-threads](open-threads.md): the three-section format (me, crow, waiting) of `Open Threads.md`, the done and stale rules, who reads and writes it
- [work-approvals](work-approvals.md): `crow approve` gets the owner's OK in Nest on the exact text of a work push, MR, mail or Teams post, then runs it
- [ask-the-owner](ask-the-owner.md): `crow ask` posts a question to the Nest Inbox and gets the owner's answer back in the session; cdx channel needed for live delivery; the ask standard (title, summary, reasons, recommendation)
- [pending-items](pending-items.md): one schema over Open Threads and pending files (`crow-pending`): loss check, overdue follow-ups for brief and Inbox, purge of settled rows
- [graph-today](graph-today.md): Entra app + device-code login for `bin/crow-today`, the Graph calendar and mail feed of the deck Today box
- [jira-sprint](jira-sprint.md): `bin/crow-sprint`, open sprint tickets from Jira with an hourly cache, project mapping, how crow-ready swaps them in for work items
- [confluence-mirror](confluence-mirror.md): `bin/crow-confluence`, local mirror of the configured Confluence spaces (sync by page version, offline search, daily timer, stale row in the brief)
- [confluence-images](confluence-images.md): page with images, MCP for text, REST v1 for attachments and the ac:image body; info banners and page moves to an archive folder
- [pptx-deck-edit](pptx-deck-edit.md): edit an image-heavy pptx deck: texts via python-pptx, icons redrawn in the background PNGs, before/after renders
- [mail-drafts](mail-drafts.md): `bin/crow-mail-draft`, one reply draft per input file through graph, classic Outlook COM or the connector, with post-write checks; never sends
- [releases](releases.md): VERSION, per-release changelogs, the aggregate and the version-bump gate, `crow release propose`
- [mission-e2e-scratch](mission-e2e-scratch.md): real cheap mission run (dispatch, park, answer, resume) in a scratch core store, and how to read a failed run
- [headless-webgl-render](headless-webgl-render.md): render WebGL pages to PNG and bench frame time headless (SwiftShader and real GPU)
- [core-service](core-service.md): install and probe the crow-core service (read API under /api, Nest at /, tailnet identity, socket)
- [kind-scorecard](kind-scorecard.md): how each kind of work performs per project and week (`GET /api/state/kinds`), what is counted, when a kind reads `needs_work` and the weekly Inbox note
- [nest-screenshots](nest-screenshots.md): headless screenshots of the Nest PWA at the board sizes, both themes; hero layout, idle and perf scripts
- [nest-phone-install](nest-phone-install.md): serve Nest on the tailnet and install it as an app on Android (Play parks it while the VPN is up)
- [vault-sync-new-device](vault-sync-new-device.md): add a machine to the vault Syncthing mesh (direct pairing, ignore patterns, conflict cleanup)
- [remote-computer-use-windows](remote-computer-use-windows.md): give a Windows Claude Code session desktop control from the phone (RC + Windows-MCP, no admin)
- [desktop-apps-hang](desktop-apps-hang.md): GTK apps (Thunar, LibreOffice) open no window: check a wedged gvfsd-metadata before glycin or packages
- [office-documents](office-documents.md): office brick: DOCX build (`simpledoc.py`), tracked-changes redline (`crow-docx-redline`), mail text (`crow-mailtxt`), PDF render and xlsx form gotchas; needs `uv`
- [roadmap-upkeep](roadmap-upkeep.md): keep a repo's Logics roadmap current: crow-roadmap place/move/sync/lint and the PostToolUse hook
- [laptop-perf-check](laptop-perf-check.md): why the laptop or a WebGL page is slow: power state and firmware caps, CPU clocks under load, GPU/browser renderer checks, background load, report format
