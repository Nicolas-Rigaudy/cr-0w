# Dispatch background runs

Use when the user wants work done in project repos without opening a session there.

## Before dispatching
1. Check slots: `crow runs`, `crow-accounts slots` per account. Default: 2 runs per account (Account limits below).
2. For each repo: `git config user.email` must match the scope identity in the registry,
   and `git status --short` must be checked. Uncommitted owner files get named in the prompt
   as "do not stage, commit, revert or stash".
3. **Land before you dispatch.** `crow dispatch --logics <ref>` refuses when a branch already holds unlanded
   commits for that ref (`crow_lib.unlanded`): run it in that worktree (`--cwd`) or merge the branch first.
   `crow doctor` lists every such branch (check `unlanded`). A Logics doc closed on an unmerged branch made the hub
   build item_220 and the inbox board pick twice (2026-12-08).
4. Pick the work from open threads or the repo's Logics backlog (`logics/backlog/item_*`).
5. **One scope per run.** One bug or one acceptance-criteria group per run. Six bugs in one run read 15M tokens
   (2026-11-16): each call re-reads everything the run has seen so far.
6. **Capture the failure live first.** For a bug, the hub reproduces it and puts the failing state in the prompt:
   log lines, API output, a zoom crop. A run that starts from evidence does not hunt.
7. **Batch review rounds.** Collect every decision on the previous result in one AskUserQuestion round, then
   dispatch once. Each new round is a fresh run that re-reads the same context.
8. **Pick the kind (it picks the model).** `--kind build --profile mech` (Sonnet, $8, 60 min) for mechanical edits: cleanup, delete,
   rename, wiring, a flag, recordings. `--kind build` (the default; Opus, $25) for design and debugging. `--kind review`
   for read-only review. The old names `task` and `mech` still work and print the new one.
   `--model` overrides one run. The dispatch line prints the kind and model.

## Prompt template (write it to the scratchpad, then pass it with --prompt-file)
- One line of context: repo, scope, "identity is already correct".
- Protected files (if any).
- Numbered steps. Keep each step to a single commit, smallest first (e.g. a build fix before a feature).
- Use `/implement-task`, and create the Logics task first if it is missing.
- Quality gate: tests or build green before every commit. Commit on the branch the autonomy table allows; push when green.
- No AI attribution.
- "Stop and report if something needs a product decision", naming the likely one.
- The stop-and-report budget is added by dispatch: build prompts get a footer (`crow_lib.run_brief`) that
  stops the run after the kind's `call_cap` tool calls (build 60, its mech profile 40) without a confirmed cause or a passing step.
- End with: report commits, what is left, open questions.

- **Two runs in one repo:** dispatch refuses a second run in a checkout where one is working. Give the second its own
  worktree (`git worktree add -b <branch> <repo>.wt/<branch> HEAD`, symlink `node_modules` when the run needs it) and
  pass `--cwd`; merge the branch after. Never `--force` two runs into one tree.
- **Runs that only read the checkout** (weekly, mgmt-weekly, brief, rollups: outputs go to the vault or
  `local/state/`) take `--shared-checkout` (kind `ritual` has it by default). They start beside a run that holds the
  checkout, and no run counts them as holding it. They may not commit or move the checkout: Claude deny rules
  (`crow_lib.SHARED_DENY`) plus `CROW_SHARED_CHECKOUT=1` in their env, which `bin/crow-precommit-check` refuses.
  A follow-up run that fixes review findings on an existing run's worktree must not take `--shared-checkout`:
  it cannot commit. Pass `--cwd <worktree>` alone (or `--continue-run`), so the branch gets its commit.
- **A run that commits nothing** (a plan, a report) in its own worktree takes `--no-commit`. Its record says `no_commit`,
  and autopilot starts items beside it. Without the flag a build run without a Logics item counts as touching every file
  and holds every item of the repo. Commits are refused as for `--shared-checkout`; a retry keeps the flag.
- **Mission runs** of a kind with `worktree: true` (plan, build, design, repair, review-fix) get `--worktree <mission id>`
  from the tick: they run in `<repo>.wt/<mission id>` on branch `mission/<mission id>`, created from main when missing.
- **Gate before dispatch:** a run can only commit when the repo's gate is green on main. Run it from the hub first;
  a red main stops every run at its first commit.
- **Tools a step needs:** the kind's allowlist is the `run` block of `share/kinds/<kind>.yaml`. If a step needs a command it lacks
  (bench, linter), add the narrowest prefix with the owner's OK before dispatching, not after the run stops.

## Dispatch
`crow dispatch <project> "<short label>" --prompt-file <file> [--kind build|review] [--profile mech] [--power medium]`
This records the run in `<state>/runs.jsonl` so `crow runs` can show its label and commits.
When relaunching an interrupted run, add `--resumes <run_id>` so the old run is folded into the new one.

## Track
- **Never forgotten (2026-10-29):** `crow dispatch` starts a detached desktop notifier, and a UserPromptSubmit + SessionStart hook runs `crow-runs inbox --hook`, which lists finished runs not reported yet (`<state>/runs-seen.json`; `report` also marks a run seen). When the hook prints "UNREPORTED BACKGROUND RUNS", report them first. The `wait` below is still required: it is the only thing that wakes an idle session.
- **Who consumes the events:** the supervisor agent gets each run's `crow-core:<event>` message and Butler reports to the owner (hub-events.md). A terminal hub session is a plain chat and sees them only as the vision fallback.
- **Get notified:** right after dispatching, start `bin/crow-runs wait <run_id>` as a *background* Bash command (one per run).
  It exits when the run finishes, and that exit wakes the session, so there's no need to ask the owner "tell me when it's done".
  The waiter only lives as long as the session. A run that finishes while no session is open shows up in `crow runs` / `crow watch`.
- `crow deck` (alias `crow watch`): the live deck (Go + Bubble Tea in `tools/crow-deck`, rebuilt on demand; reads `crow-runs json`). The Agents tab lists every run with its state, project, task, last activity, context and commits; the detail pane shows the selected run's timeline, commits and final report. `crow runs stop <run_id>` stops one running run.
- `crow runs`: the same view, printed once. `crow-runs json` gives the same data as JSON for widgets.
- States: ● working / ◌ quiet (a run with no transcript writes for 20s or more) / ◆ waiting (a session whose last message is text, i.e. it is waiting on the user) / ○ idle.
  Finished: ✓ done / ✗ failed / ⏸ usage limit / $ budget cap / ! stuck (killed by the watchdog or its timeout) / ? lost.
- Data sources: `<home>/.claude/sessions/<pid>.json` (current session id and busy/idle status; the id changes on /clear),
  then the transcript at `<home>/.claude/projects/<cwd with non-alphanumerics replaced by ->/<session>.jsonl`, and the ledger `<state>/runs.jsonl`.
- `cdx runs` lists finished runs only. A run's final report is the `result` field in its `stdout_path`.

## Recover
- **⏸ usage limit** (the stdout says "You've hit your session limit · resets HH:MM"): partial work stays
  in the tree. The run's notifier requeues it without the owner: a fresh run with a "RESUME NOTE" (`--resumes <id>`)
  on an account crow may use without asking, else on the same account once its 5h window resets: a Claude or isolated
  run restarts fresh from its prompt file with the RESUME NOTE (a `--continue-run` cannot carry the sandbox settings),
  a Codex run takes `--continue-run` (cdx cannot move a conversation to another account). At most 3 requeues per task; a weekly limit is not requeued.
  The inbox shows `limit` and "resumed as X on Y". By hand: redispatch with a RESUME NOTE saying what is already
  committed or uncommitted and which steps not to redo.
- **Account choice:** `crow dispatch` uses the default account, or the auto fallback when the default is blocked or
  past 95% of its 5h window. It refuses a plain `ask-first` account: get the owner's OK, then pass `--account <name>`.
  When `local/accounts.yaml` has `scopes`, dispatch picks by the project's registry scope instead: usable now, then
  the account's rank for that scope, then cdx priority, then room (same pick as `crow-accounts pick --scope <scope>`,
  which prints the deciding factor). An ask-first pick is never taken unasked.
  `--scope work|personal|hub` overrides the registry scope (also on `crow open/term/handoff`, the core
  `session_new`, `dispatch_run` and `mission_new` tools). A hub run whose first prompt line names a work skill
  (weekly, daily, mgmt-weekly, review, review-threads) and work rituals pick by work scope. A refusal names the
  scope and its source: `scope work (override)`, `scope personal (registry)`, `scope work (work skill)`. `--failover` is on every run.
  Core missions take the same pick: the tick names no account. A refusal (an account outside the policy, or none
  free) is `no_allowed_account` in `--json`; the mission stays queued and its reason shows as `held` in
  `crow mission show` and as the queued row's reason in Nest.
  Two medium runs launched together can exhaust a session window in about 90 seconds. Stagger them if the window was recently used.
- **Permission**: `permission` in `local/headless.json` picks `default` (also when the file is absent) or `full` for
  every headless launch (runbooks/claude-and-codex.md). `--permission review` and isolated runs keep their own mode.
- **Deletions in auto mode**: the permission classifier blocks deleting files with real content, so the run stops and reports.
  If the prompt already expects deletions, name the exact files in it, or plan for the owner to approve them afterwards.
- **Odd infra failures inside a run** (e.g. Docker networking): check `uname -r` against `/usr/lib/modules`. A kernel upgraded without a reboot breaks module loading.
- **Long investigations**: the prompt must say "commit in small steps (on a branch if needed) as soon as each piece passes".
  A run that dies on the usage limit then loses nothing. Before redispatching, check worktrees (`git worktree list`) for
  uncommitted work, and pull the run's progress notes from its transcript
  (`jq -r 'select(.type=="assistant")|.message.content[]?|select(.type=="text")|.text' <transcript>`).
- **✗ failed**: read the stdout/stderr tail before retrying. Never retry blindly.

## After
- Read each report (`crow-runs report <id>`). Summarise the facts in prose: what shipped, and what's left.
  The report ends with a token line (context read, peak, output, calls, model). Mention it when a run read over 5M.
- Day totals: `bin/crow-cost-audit --days 1` (context read per model and per kind, hub and run start context).
- Put every decision the owner must make into AskUserQuestion: up to 4 per round, each self-contained (project + one line of context), recommended option first. Never leave decisions inside the summary text.
- Turn the answers into the next dispatch, update the open threads, and start queued work in the freed slots.

## Headless flags (every launch, `crow_lib.run_flags`)
- Every `cdx run` from crow (dispatch, review runs, retro, `crow` one-shots) takes its flags from one helper, per run kind (`share/kinds/<kind>.yaml`: build, review, retro, oneshot, ritual):
  exact model id (`--model claude-opus-5-6`, never an alias), effort fixed at launch (`--power`), `--budget` USD (Claude only; cdx stops the run with `budget_exceeded`, exit 125) and `--timeout-seconds`.
  Every run also carries `--failover` (a usage-limit stop moves to another allowed account) and retro runs `--kind retro`. `cdx run` has no `--fallback-model` flag: set it per account with `cdx set <account> --fallback-model MODEL`.
  Override per kind with `CROW_<KIND>_BUDGET`, `CROW_<KIND>_TIMEOUT_MIN` and `CROW_<KIND>_CALL_CAP` (build also reads the older `CROW_TASK_*`; the mech profile reads `CROW_MECH_*` only), or for one run with `crow-runs dispatch ... --budget USD` (no default cap beyond the kind's budget). `crow-runs dispatch ... --dry-run` prints the full command and env.
- Env: `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` (no phantom background results) and `ENABLE_CLAUDEAI_MCP_SERVERS=false` (no claude.ai connectors).
- Watchdog: the run's notifier kills a Claude run whose transcript (and subagent transcripts) has not moved for `CROW_STUCK_MIN` minutes (20) and marks it stuck (`<state>/runs-stuck.json`).
- Claude runs also carry `--extra-args "--strict-mcp-config --settings <state>/run-sandbox/<kind>.json"` (see Run sandbox): a repo's own `.mcp.json` servers do not load.
- Prompts pass data through files (`--prompt-file`, JSON on disk), never inline in Bash.

## Account limits (item_526)
`bin/crow_limits.py` holds every limit; values in `local/accounts.yaml` (`docs/accounts.example.yaml` lists the keys).

| Limit | Default | Binds |
|---|---|---|
| policy `never`, work on an account with no work rank, ask-first not named | | everyone, refused, `--force` too |
| run slots (`max_runs`) | 2, ask-first 0 unless named | soft |
| 5h window use (`max_pct`) | 75% | soft |
| room after the expected cost of this run and the ones going (`min_room`) | 10% | soft |
| owner reserve on an account with a live session | 25% of the 5h window | auto runs |
| day share of the week | 60% over the active days left | auto runs, a warning on a manual Now |

- Without `--account`, a run held by a limit moves to the next account that has room. When none has, it queues.
- A `fallback: auto` account takes unnamed runs only once every other `use` account is out on quota (90% of the 5h window). Full slots alone queue the run.
- `max_runs: 0`: on an ask-first account, 0 unless named, then the default. On a `use` account, no background run.
- A run whose checkout is busy waits in the launch queue like one without a slot, in order, and its row names the run it waits for (`crow queue`, the Desk). `--no-queue`, a mission run and `--dry-run` still get `cwd_busy`.
- A queued launch that fails for good stays in the queue as failed, with its cause: `crow queue retry <id>` or Retry on the Desk.
- A queued launch stays queued when `cdx runs` fails or the dispatch lock is held. A restarted run (`retry`, limit requeue) keeps the budget of its ledger row.
- `--when now` (manual) starts past the soft limits: warning on stderr, `override` in the ledger row. `--by auto` always waits.
- `--dry-run` prints the verdict and its reasons on stderr.
- A mission checks the slots and the refusals only; the tick holds it on `too_many_runs`. `--over-cap` skips the soft limits, after trying the accounts with room; the tick sends it for every mission the owner starts now.
- Budget of a build run with `--logics`: $4 Low, $8 Medium, $15 High, under the kind's own budget. `--budget` or `CROW_BUILD_BUDGET` wins.
- Expected cost: $1.70, $2.50, $4.50 by Complexity, turned into quota points with `<state>/quota-points.json` (`crow-item-cost`).
- The weekend weight of an account is learned from `limit-samples.jsonl` 14 days after the first ledger row with `by`.

### Reset sweep (item_528)
Quota that is about to expire is spent on the normal queue. `bin/crow-runs sweeps` prints the sweeps going now.

- Weekly: on in the last 24 hours before the weekly reset, while the week left is above `min_room` plus what the owner's own work usually still takes that day.
- Free reset: on until the time written in `local/accounts.yaml`, while the week left is above `min_room`. Write it when the account has a free reset to use by hand, and delete the line once it is used. crow never uses a reset.
  ```yaml
  free_resets: {main: "2027-01-04T09:00:00+01:00"}
  ```
- During a sweep: the day share goes down to `min_room`, the owner reserve is 10% (`limits.sweep_reserve_pct`), the account has one more run slot, and a `fallback: auto` account takes auto runs before the others are out.
- Still in force: scopes, work hours, the 75% limit of the 5h window, `min_room`, and the caps `max_5h_pct` and `max_week_pct` of a `fallback: auto` account.
- An ask-first account runs nothing without a yes. The autopilot asks once per reset (core-service.md).

## Cap and labels (cdx 0.22)
- `crow dispatch` passes `--label <project>/<label>` to `cdx run`. The run slots are crow's own, per account; one launch at a time holds `<state>/dispatch.lock` from its check to its cdx row. The same-folder check stays in crow.
- cdx 0.23: `running_runs()` is `cdx runs --running --json` (uncapped, no 7-day window) and `crow-runs report` takes `final_message` from `cdx run-report`. `/proc` scanning stays for sessions started outside cdx. Not adopted yet: `cdx sessions --all` for profile and transcript dirs (crow-sessions, crow-relaunch, crow-usage read the profile layout directly; tests use temp profiles).

## Permission mode per account
A cdx account's launch mode is its own setting: `cdx configs --json` shows `permission`, `cdx set <account> --permission auto|full` changes it (full = bypassPermissions). It is not in the profile's settings.json. A session in auto mode blocks external writes (gh issue create, posts); check this setting first when a headless run or session gets "denied by the auto mode classifier". Applies to sessions launched after the change.

## Run sandbox: the shared risky list, allowlists, env, MCP
One file lists the risky actions: `share/risky-actions.json` (item_448). `bin/crow_risky.py` reads it for runs, `crow-run-guard`, `crow-supervisor-guard` and the owner-approval subset (`crow_approval`). crow-core reads the same file for the supervisor's deny rules. Change the list there, never in a caller.

Risky: push, merge, MR/PR create or comment, forge API writes, HTTP clients (curl, wget, httpie), mail and Teams sends, Jira and Confluence writes, any other MCP write, cloud and infra changes (terraform/tofu/terragrunt apply or destroy, kubectl writes, aws, gcloud, az, pulumi, helm), destructive git (reset --hard, clean -f, branch -D, stash drop), `rm` outside the run's worktree and writes outside its roots. Cloud CLIs are denied whole: a command does not say whether it targets dev or a shared environment.

**Free kinds (build, retro, oneshot on Claude, not isolated):** `crow dispatch` starts them with `--permission full` (bypass mode). Everything off the list is allowed. Two layers refuse the list: `permissions.deny` (prefix rules from `deny_prefixes` and `deny_tools`, each Bash prefix also as `rtk <prefix>`) and the `crow-run-guard` PreToolUse hook, which matches the regexes, MCP writes, `rm` outside the worktree and its write folders, and file writes outside the worktree, write folders, hub and vault crow folder. A continued run keeps its parent's permission. If the guard cannot read the list it denies every tool but Read, Grep and Glob.

**Allowlist kinds:** review and ritual stay read-only with their allowlist, and so do isolated runs and Codex runs. `crow-retro`, `crow-ritual` and `crow-toolwatch` still launch with the account permission (`crow-accounts permission`), so their runs keep the allowlist below.

**Supervisor:** crow-core starts it in bypass mode with the same deny rules; a missing list stops it from starting. `crow-supervisor-guard` denies the whole list and what the butler would ask the owner, and keeps writes in the hub notes and each project's `logics/`. A Go change here needs a core restart.

Tools, Bash prefixes, MCP names, model, effort, budget and caps live in `share/kinds/<kind>.yaml` (`local/kinds/` overrides). A named Bash group is in `share/kind-groups.yaml`. A `profiles` entry changes model, effort, budget, time or call cap for dispatched runs: `dispatch` applies when no profile is named, `mech` with `--profile mech`. A kind with `scopes: []` (retro, oneshot, ritual) is never a mission.

The rest is in `bin/crow_lib.py`: `DISPATCH_KINDS`, `KIND_ALIASES` (old names), `RUN_DENY` (every kind, loaded from the shared list), `FREE_KINDS`, `CREDENTIAL_ENV`, `RUN_KEEP_ENV`, `MCP_SERVERS`.

| Kind | Tools | Bash prefixes (each also as `rtk <prefix>`) | MCP |
|---|---|---|---|
| review | Read, Grep, Glob, TodoWrite | git read (status, log, diff, show, branch, rev-parse, ls-files, blame, merge-base, remote -v), shell read (ls, cat, head, tail, wc, grep, rg, sort, uniq, cut, jq, pwd, echo, date, diff), git fetch, gh pr view/diff/checks, glab mr view/diff, logics-manager | none |
| build | review's file tools + Edit, Write, NotebookEdit | git read, shell read, git add/commit/switch/checkout/restore/stash/rebase/mv/rm, mkdir, touch, cp, mv, pytest, go test/build/vet, gofmt, make, npm test/run, logics-manager, `node scripts/`, `node tools/nest/scripts/`, `python3 scripts/`, `bin/crow-compare`, git config user.email | none |
| retro | Read, Grep, Glob, Edit, Write, TodoWrite, Skill | shell read, bin/crow-log, bin/crow-note, bin/crow-state, bin/crow-digest, git status/diff/add/check-ignore | none |
| oneshot | Read, Grep, Glob, Edit, Write, TodoWrite, Skill | shell read, git read, git fetch, bin/crow-log, bin/crow-note, bin/crow-state (brief, daily, weekly skills add their own `allowed-tools`) | none |
| ritual | Read, Grep, Glob, TodoWrite, Skill | shell read, git read, git fetch, logics-manager status, forge read, the hub's read scripts (`hub_read`) | none |

`rtk` twins use the name the RTK hook rewrites to: `cat` and `head` become `rtk read`, `rg` becomes `rtk grep` on rtk 0.x and `rtk rg` on 1.x; both are allowed (`_RTK_ALIAS`). The hook never auto-allows a command (`rtk rewrite` exits 3, "ask", or 1, passthrough), so the allowlist decides.

- **Command form:** the footer (`RUN_FOOTER`) tells every run to use cwd-relative commands. Absolute paths, `cd ... &&`, `git -C`, `npm --prefix` and `VAR=x cmd` miss the prefixes and get refused (run 4c252364, 27/11).

Denied for every kind (a deny beats any allow, hook or bypass mode): the `deny_prefixes` and `deny_tools` of `share/risky-actions.json`.

**Web (item_492):** WebSearch and WebFetch (`web_tools` in the same file) are denied for every kind except one with `network: web`; only `research` has it. Such a kind loads with no MCP server and no `RUN_KEEP_ENV` entry (`kinds.resolve_run`, `contract.ResolveRun`, `crow_lib.check_web`), and `--notes` opens only the vault `Research` folder. Do not use cdx `--scrub-env` for it: `run_env` already drops credentials (runbooks/afk-runs.md). `GH_CONFIG_DIR` and `GLAB_CONFIG_DIR` stay, for the read-only forge commands.
- WebFetch may show up as the built-in `web-fetch` agent, on Haiku. The WebFetch deny rule also hides that agent.
- A run that fetched a page mixes two models. cdx (seen 2026-12-23) cannot price it: it ends `budget_unverifiable`, exit 125, shown as state `budget`, and the USD cap is not enforced. The time cap holds. core still reads the report and finishes the mission. The real cost is `total_cost_usd` in the attempt's `.stdout.log`.

- **Probe a settings file (item_448):** `bin/crow-risky-probe <settings.json> --cwd <dir>` applies the file's deny rules and runs its guard hook on usual work (go build, npm test, git worktree add, commit) and on the risky list, plain and chained (`cd . && git push`), the way bypass mode does. Exit 1 on any mismatch. Get a run's file with `crow dispatch ... --dry-run` (`--settings <state>/run-sandbox/<kind>-free-*.json`); the supervisor's is `<state>/supervisor/settings-*.json` (`--supervisor`). It runs none of the commands. Test: `tests/test_crow_risky_probe.py`.

- **Env (live):** `crow dispatch`, `crow-retro` and `crow oneshot` start cdx without any variable matching `CREDENTIAL_ENV` (tokens, secrets, passwords, API keys, `AWS_*`, `SSH_AUTH_SOCK`). cdx hands its own env to the run, so the run never sees them. gh and glab keep working through their config dirs (`GH_CONFIG_DIR`, `GLAB_CONFIG_DIR`), which are not env tokens. Probe 2026-11-07: injected `GH_TOKEN`, `AWS_SECRET_ACCESS_KEY` and a fake token were absent from the run's `env`.
- **Denials (live):** cdx returns `permission_denials` as a run warning; `crow runs` prints `denied <tool>: <input>` under the finished run and the deck adds `N denied` to its row.
- **Allowlists and strict MCP (live, cdx 0.26):** Claude runs start with `--permission default` and `--extra-args "--strict-mcp-config --settings <state>/run-sandbox/<kind>.json"`. `sandbox_args(kind)` rewrites that file (`permissions.allow` = the kind's list, `permissions.deny` = `RUN_DENY`) on every dispatch. The settings file exists because cdx caps `--extra-args` at 512 characters (`CDX_EXTRA_ARGS_MAX`); inline `--allowedTools` lists do not fit. Probes 2026-11-09 (haiku, scratch repo with its own `.mcp.json`): review read and ran git status, every write denied, no `mcp__` tool; task edited and committed, push, curl and `$VAR` expansion denied, no WebFetch; retro wrote files and ran the hub scripts, rm and commit denied.
- **Continued runs (review apply):** cdx refuses `--settings` with `--continue-run`, so an apply run keeps `--permission auto` with `--strict-mcp-config` and the credential-free env, but no allowlist. Upstream ask pending owner OK: allow `--settings` on `--continue-run` when it pins no model.

### Widen an allowlist
1. A run shows `denied Bash: <command>` in `crow runs`. Decide that the kind really needs it.
2. Add the prefix to `run.bash` in the kind file (or the tool to `run.tools`) and to `tests/fixtures/kind_runs.json`, never to every kind at once. Keep risky-list items out. A free kind needs no allowlist change: a denial there comes from the risky list, which stays as it is unless the owner says otherwise.
3. An MCP server: add its `.mcp.json` entry to `MCP_SERVERS` and its name to the kind's `run.mcp`.
4. A credential a kind needs: add the variable name to `RUN_KEEP_ENV[kind]` only after the owner approves it.
5. Run `python3 -m pytest tests/test_crow_run_sandbox.py tests/test_kinds.py`, then rerun the probe for that kind from a scratch folder.

## Isolated runs: OS boundary (`--isolate`, item_100)
`crow dispatch <project> <label> --isolate --cwd <path>.wt/<name> --prompt-file F` starts `cdx run --isolate-workspace`. The run sits in bwrap: volatile home, read-only toolchains, the worktree read-write (read-only for kind review), read-only private git with no config, remotes or hooks, an env allowlist, and pasta + nftables egress (public internet, no private, CGNAT or loopback range).

- **Kinds:** `run.isolate` in the kind file: build `rw`, review `ro` (dispatch forces `--permission review`). retro and oneshot read host data and are refused.
- **Refusals, never a fallback:** `--continue-run` of an unisolated run, no `--cwd` or a cwd that is not a linked worktree, a missing bwrap/pasta/nft/python3 (`sudo pacman -S passt nftables`), a Claude profile with no setup token.
- **Continuation:** since cdx 0.26.10 `--continue-run` of an isolated run resumes inside the parent's boundary (same worktree, network and permission). `crow-runs dispatch --continue-run` of an isolated parent isolates itself and pins the parent's account and permission; a review continuation stays read-only.
- **Host env:** cdx allowlists toolchains under `Path.home()`, so dispatch hands cdx the real HOME (and `CDX_HOME`). In a crow session HOME is the cdx profile home, which holds no claude binary ("Executable is outside the permitted toolchains"). The kind's settings file goes to `<worktree>/.crow-run/run-sandbox/` (`crow_lib.isolated_state_dir`, in `info/exclude`): the sandbox mounts only the worktree.
- **Account:** Claude needs a cdx setup token (`CLAUDE_CODE_OAUTH_TOKEN`). A full-login profile qualifies when it stores one at `<profile>/claude-home/credentials/default.json` (cdx 0.26.10+: only that token enters the sandbox); otherwise it is refused. Without `--account`, dispatch uses `<account>-runs` when cdx lists it. Create it once: `cdx add <account>-runs`, then `cdx login <account>-runs`.
- **Permissions:** cdx runs isolated Claude with `bypassPermissions`. The OS sandbox is the boundary; the item_077 allowlists do not apply. `--failover` is dropped (it could land on a full-login account); the limit requeue moves the run instead.
- **Commit:** the run cannot write git. When it ends, `crow-runs notify` commits the worktree diff from the host (`crow_lib.commit_run_diff`): `new|chg[SCOPE]: <label> (run <id8>)`, SCOPE from extensions or shebangs, checked by `crow-commit-msg-check` before the commit. Events `run.committed` / `run.commit_skipped`. Lives in bin/ until the core (item_119) owns mission commits.
- **Resume:** always a fresh isolated run from the brief plus the RESUME NOTE, also after a reset on the same account. Needs `--prompt-file`.
- **Probe:** `bin/crow-isolation-probe [--json]` runs a check script through cdx's own `sandbox_command` against a fixture worktree under `local/state/probe/`: credential files and env, commit and push, writes outside the tree, the host's LAN gateway, loopback and tailnet listeners (each checked open from the host first), public HTTPS, the host-side commit and the no-pasta refusal. Rerun it after a cdx upgrade.
- **Why pasta and not Claude Code `settings.sandbox`:** that sandbox (bwrap + a socat proxy with a domain list) is enforced by Claude itself, and a bypass run skips its domain list. pasta + nftables sit outside the agent and hold in any permission mode.

## Worktrees with a Node app
A new worktree has no `node_modules`, and a background run cannot get approval to install or link it, so it stops before its gate. Before dispatching into a worktree that builds a Node app, link the main checkout's copy (`ln -sfn <repo>/<app>/node_modules <worktree>/<app>/node_modules`) and keep the path in the repo's `info/exclude` so the link is never committed.
