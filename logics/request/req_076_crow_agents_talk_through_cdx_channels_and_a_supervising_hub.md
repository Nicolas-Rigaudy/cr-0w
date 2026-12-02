## req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub - Crow agents talk through cdx channels and a supervising hub
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85%
> Confidence: 80%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-02 11:25:54

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: crow, agents, talk, through, cdx, channels, supervising, hub
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Needs
- Owner, 2026-12-02: cdx 0.29 added a session channel (send), agent state, run signals, a supervisor role (Vision) and automatic handoff. A colleague reports a large gain from one decision-making session that talks to other agents in their sessions. Bring the same pattern to crow.
- Send messages to live sessions through the cdx channel instead of typing keystrokes into terminals.
- Read agent state (working, waiting, done, failed, limit) from cdx instead of /proc and transcript heuristics.
- Background runs raise blockers and questions while they run, and stalls show up.
- The hub session acts as the supervisor: events are pushed to it and it decides and dispatches.
- Hub and repo sessions talk both ways.
- The hub session stays alive across long days through automatic handoff.
- Owner, 2026-12-02: one chat (or several hub chats, or Butler) that supervises everything under it. It exchanges with the repo sessions it opened, and sends easy work that needs no back-and-forth to background runs. Seen working by hand in the game art direction session: the hub read the repo session's pane, fixed its git setup and told it how to continue.

# Context
- cdx 0.29.0 is installed. Reference docs in the cdx-manager checkout: docs/cli.md (Claude remote control: the cdx channel, Send files to a session, Restart with a handoff, Automatic Claude handoff, Agent signals) and docs/sessions-and-notifications.md (Agent state, Vision, Read an interactive conversation).
- `cdx send <name> [--pid PID] [--from LABEL] [--file PATH ...] (text|-|--stdin) | --interrupt | --status` delivers into a live session launched with `cdx set <name> --remote-control on`. Claude shows it as a channel message and answers it like a typed one. Remote control is off on every account today.
- Each remote-control launch shows a development-channel warning; cdx accepts it in tmux, elsewhere the owner presses Enter once. Settings apply at each account's next launch.
- `cdx agents --json` lists per-session state from hooks (`cdx set <name> --agent-state on`): working, waiting, done, failed, limit (with reset_at), ended. Agent state is off on every account today.
- Headless runs get `$CDX_SIGNAL_FILE`; an agent appends `{level: blocked|question|warning, text}`. `cdx run-signals <run> --since N --json` reads them; `cdx runs --json` and `run-status` report `stalled`, `stall_reason`, `last_activity_at`.
- `cdx vision --set/--fallback/--resolve` stores a supervisor session and resolves the live target by quota and endpoint availability.
- `cdx config <name> handoff on` and `handoff-threshold N` (default 60%) make Claude write a handoff note at the threshold and restart fresh in the same tmux pane. tmux only. The note lands in `$CDX_HOME/state/handoff/supervisor.md`.
- Crow today: `crow-focus send` types text into the tmux or kitty pane (refused while a dialog is open); Nest POST /api/sessions/<pid>/send calls it. Agent rows come from /proc and transcripts (`agent_procs` in crow-runs). Missions park and resume headless runs with --continue-run. `crow-ctx` caps auto-compact at 150k and long sessions are split by hand with /wrap. Hub and repo sessions do not talk after `crow handoff`.
- Owner autonomy rules (CLAUDE.md): push needs an explicit owner OK each time, merge never on work repos, mail and Teams need approval, int and prod infra need approval.

# Acceptance criteria
- AC1: Crow and Nest send text and files to a live session through `cdx send --from crow`, also while the session has a dialog open; no keystroke typing remains for send.
- AC2: Deck, Nest and `crow rescue` take session state from `cdx agents`, including limit with its reset time.
- AC3: A dispatched run that writes a blocked or question signal shows in the crow inbox while it still runs; stalled runs are flagged in `crow runs` and Nest.
- AC4: A message from another agent never counts as owner approval: push, merge, mail, Teams and int or prod actions still need the owner directly, checked by a test where a labelled agent message asks for a push.
- AC5: The hub session holds the Vision role with account fallbacks; crow-core pushes run finished, signal, stall, limit and new review comment events into it with a source label, and the hub can act on them.
- AC6: A repo session opened by `crow handoff` reports back to the hub with a labelled message, and the hub reads the repo session with `cdx conversation`.
- AC8: The hub routes each ask inline, to a supervised repo session or to a background run, and says which in one line.
- AC9: The hub unblocks its child sessions itself and passes only owner decisions to the owner.
- AC10: Several hub chats and Butler see and reach every child; one supervisor handles each event once.
- AC7: The hub session restarts itself through cdx automatic handoff; its handoff note also updates Open Threads, and the crow-ctx cap and manual split are retired or kept only as fallback.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)

# References
- bin/crow-focus
- bin/crow-runs
- bin/crow-accounts
- bin/crow-ctx
- bin/crow-hub-guard
- bin/crow_lib.py
- tools/crow-core/internal/api
- tools/crow-core/internal/mission
- runbooks/core-service.md
- runbooks/dispatch-background-runs.md
- runbooks/long-sessions.md
- runbooks/sub-project-work.md

# Backlog
- `item_333_agent_messages_never_stand_in_for_owner_approval`
- `item_334_send_to_sessions_through_the_cdx_channel`
- `item_335_agent_state_from_cdx_agents`
- `item_336_run_signals_and_stalls_in_the_inbox`
- `item_337_hub_session_as_the_supervisor_that_receives_events`
- `item_338_hub_and_repo_sessions_talk_both_ways`
- `item_339_hub_restarts_itself_through_cdx_automatic_handoff`
- `item_342_account_picks_trust_only_fresh_quota`
- `item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run`
- `item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions`
- `item_346_several_hub_chats_and_butler_share_one_supervisor`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
