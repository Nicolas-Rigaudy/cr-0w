## item_450_automatic_handoff_only_arms_the_hub_launch - Automatic handoff only arms the hub launch
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 80
> Confidence: 70
> Progress: 80%
> Complexity: small
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-18 10:20:00

# AI Context
- Summary: `crow hub` turns cdx automatic handoff on per account (profile), at a threshold computed from the hub's context window. Any later repo session on that account inherits it, with a threshold far below its own baseline, and restarts itself after every turn.
- Keywords: cdx, automatic handoff, handoff_threshold, crow-accounts handoff, item_339, restart loop, repo session
- Use when: changing how crow launches sessions through cdx or how the hub handoff is armed.
- Skip when: the hub's own 120k restart works and no repo session is involved.

# Problem
- 2026-12-15 09:54: the owner started a work repo session on the hub account from Nest ("look at my remaining tickets in this sprint"). cdx asked it for a handoff at 09:56, 09:58 and 09:59, each time right after a turn, and restarted it from the note. The original ask was lost across the restarts and the owner stopped it.
- Cause 1: `crow-accounts handoff` runs `cdx config <account> handoff on`, a profile setting. It stays on after the hub ends. cdx arms the handoff for the first launch on the profile that takes the note lock, so a repo session on an account with no live hub gets it.
- Cause 2: the threshold is `CROW_HANDOFF_TOKENS` as a percent of the window in the profile's `.cdx-context.json` (1M from the hub: 12%). The repo session runs with a 200k window and starts at about 42-45%, so it is always past 12%.
- Workaround in place: handoff turned off on that account (2026-12-15 10:00). Two other accounts still have handoff on at 12%.

# Scope
- In:
  - Only a hub launch (`crow hub`, the cdx restart of the hub) arms the automatic handoff. Repo sessions from `crow open`, `crow term`, `crow handoff`, core `session_new` and Nest start never get it, whatever the profile setting.
  - The threshold matches the window of the launch it arms (120k of that session's window), never a window recorded by another launch.
  - Restore handoff on that account for its hub launches once the fix lands.
- Out:
  - Changes inside cdx-manager. Prefer a per-launch switch crow controls; if cdx offers none, file the cdx change separately and keep crow's part here.
  - Children registry for Nest-started sessions (item_449).

# Acceptance criteria
- AC1: With handoff on for an account and no hub live, a repo session started on it through any crow path runs past 60% context without a cdx handoff request.
- AC2: The hub on the same account still restarts itself near 120k (item_339 behaviour kept).
- AC3: A hub with a 1M window and a repo session with a 200k window on the same account each use their own threshold, or the repo session none.
- AC4: `runbooks/long-sessions.md` states which launches hand off and why.

# cdx change needed (not filed here)
- cdx has no per-launch switch: `handoff_enabled` reads only the profile `launch.handoff`, the threshold only the profile `handoff_threshold`. `cdx <name>` takes no handoff flag or env, and the restart (`cdx start <name> --dir ... --prompt-file ...`) re-reads the profile.
- Wanted: a per-launch switch and threshold, e.g. `cdx <name> --handoff on|off --handoff-threshold N` or an env read by `handoff_enabled`, kept by the restart command. Then `crow hub` passes it, the profile stays off, and `bin/crow-handoff-guard` goes away.

# Progress
- Branch `item-450-handoff-hub-only` (not merged, not pushed). Stays In progress until it lands on main.
- AC1: `bin/crow-handoff-guard` holds the profile handoff lock while cdx starts every non-hub crow launch (`launch()` in `bin/crow`; `crow hub` alone sets `hub_launch`). cdx's nonblocking lock fails and it starts without a handoff. Tests: `tests/test_crow_handoff_guard.py` (open, term, guard release on channel file, timeout, live hub).
- AC2: `crow hub` still arms the handoff and runs without the guard (test `test_hub_arms_the_handoff_and_leaves_the_lock_to_cdx`). Live check of a real 120k restart still to do after landing.
- AC3: the threshold comes from `.crow-handoff-window.json`, written by `crow-statusline` only in the launch that holds the handoff (`CDX_HANDOFF_CONTEXT_PATH` set). The profile-wide `.cdx-context.json` is ignored. Repo sessions get no handoff at all.
- AC4: `runbooks/long-sessions.md` section "Only the hub hands off".
- Gaps: plain `cdx <name>` outside crow is unguarded; a hub restart inside a guarded launch's lock window (seconds) comes back without a handoff.
- After landing: the account can get handoff back (next `crow hub` turns it on). The other two keep 12% until their next `crow hub` resets it from the window record (60% default).

# Links
- Related: `item_339_hub_restarts_itself_through_cdx_automatic_handoff`, `item_449_sessions_started_from_nest_are_registered_as_children`

# Decision framing
- 2026-12-15 AFK: landed on main (03dc051). Ready to close after a check of the next hub handoff.

# Progress (lane f, 2026-12-15)
- Checked: 03dc051 is on main; branch `item-450-handoff-hub-only` holds the same patch (ca18d2d). Left: live check of the next hub handoff at 120k. Stays In progress.

# R1 landing 2026-12-16
- Branch item-450-handoff-hub-only deleted: same patch as 03dc0517 on main. Left: live check of the next hub handoff at 120k.
- 2026-12-16 roadmap driver (road_003 R1): stays open: code on main; AC2 is proven at the next hub restart near 120k.

# Notes
- 2026-12-18 (req_089, Tool updates reports): cdx 0.30.0 adds `cdx restart <name> --wait --status --json`. It is a per-launch handoff that crow controls, which fits arming more than the hub launch.
