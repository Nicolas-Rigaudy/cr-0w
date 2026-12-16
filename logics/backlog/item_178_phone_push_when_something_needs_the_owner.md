## item_178_phone_push_when_something_needs_the_owner - Phone push when something needs the owner
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 80%
> Confidence: 70%
> Progress: 70%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: web push from core to the installed Nest PWA when an inbox item, permission prompt or approval waits, or a mission ends; tap opens the item.
- Keywords: web push, vapid, service worker, notification, inbox, approval, pwa
- Use when: building notifications to the phone.
- Skip when: in-app live updates (item_146).

# Problem
- Without push, the owner has to keep Nest open to see that a mission waits. req_031 researched web push; nothing sends it.

# Scope
- In:
  - VAPID keys in local state (0600); `POST /api/push/subscribe`; subscriptions stored per device.
  - Core sends on: new inbox item (ask, approval), session permission prompt (item_174), mission done or failed. Payload under 4096 bytes: kind, title, item id, no work text.
  - Service worker shows it and opens Nest on the item. Action buttons only for safe answers (open, snooze); never approve from the notification.
  - Quiet hours and a per-kind mute in Nest settings.
  - ntfy as a second channel (owner 2026-12-08): same events and payload rules, topic and server in local config, one sender for both so quiet hours and mutes apply to each.
- Out:
  - Native app. SMS or mail fallback.

# Acceptance criteria
- AC1: A mission asking a question buzzes the phone within 15 s; the tap opens its answer sheet.
- AC2: An approval notification has no approve button and no work text in the payload.
- AC3: Quiet hours hold back non-urgent pushes and send one digest after.

# AC Traceability
- request-AC2 -> AC1. Proof: the phone gets a push when a run needs the owner.

# Decision framing
- Product framing: Not needed
- Architecture framing: Consider. Push library (webpush-go) and key storage, decide during the build.

# Links
- Request: `req_055_a_work_day_from_nest_without_a_terminal`, `req_031_spike_nest_stack_and_app_shape`
- Depends on: `item_175_work_approvals_given_from_nest_on_the_exact_text`, `item_174_nest_answers_a_session_s_permission_prompt_with_buttons`
- Primary task(s): `task_021_orchestrate_a_work_day_from_nest`

# Priority
- Priority: High
- Rationale: missions only run unattended if the owner hears when they stop.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T02:35:21.574154+00:00 | cdx | c34faf3482b3468d930c4d1dacec1d87 | item-178-phone-push | running |  |  |

# Notes
- Branch `item-178-phone-push` (not on main yet). Commits: `fd77b615` core push, `70b45f68` Nest service worker and client.
- Done: VAPID keys in `local/state/push/vapid.json` (0600, created on first start), Web Push (RFC 8291 aes128gcm, RFC 8292 VAPID) on the Go stdlib, devices in `subscriptions.json`, gone devices (404/410) dropped. Routes `GET /api/push`, `POST /api/push/subscribe|unsubscribe|settings|test` (contract README). Core watches every 5 s: open asks and approvals, permission prompts, missions done or failed. Signals and fyi rows never notify; the first pass seeds without sending. Payload `{kind, title, tag, url}`, title capped at 80 runes, no work text, no approve action (AC2). Quiet hours hold non-urgent notices in `held.json` and send one digest after (AC3); per-kind mutes. ntfy is the second channel through the same sender. The service worker shows the notice and opens Nest on the item (`/inbox?item=<id>`, `/desk/<pid>`, `/desk/m/<id>`). Nest client in `src/data/push.ts` (`enablePush`, `disablePush`, settings, test).
- Tests: `go test ./...` in tools/crow-core and `vitest run` in tools/nest (731) all pass. The RFC 8291 appendix vector is checked.
- Remains: the Nest settings section (enable on this device, quiet hours, mutes, send test) is not built; UI choices go to the owner first. Snooze action skipped. AC1 needs a live phone check once core runs this build.
- Owner setup, once merged: restart core so it creates the VAPID key. On iPhone, add Nest to the Home Screen first (web push only works from the installed app), then tap enable in Nest settings once that section exists. Optional ntfy: add to `local/core.yaml`:
  ```yaml
  push:
    ntfy_server: https://ntfy.sh
    ntfy_topic: <private random topic>
    nest_url: <tailnet Nest URL>
    contact: mailto:<owner address>
  ```
  Then subscribe the ntfy phone app to that topic and restart core. `push: {off: true}` turns the feature off.

# R1 landing 2026-12-16
- Merged to main by ba0ca685 (owner OK 2026-12-16). modules/nest.yaml carries the /api/push routes. Left: Nest settings section (UI pick first) and the phone setup, AC1 live check.
- 2026-12-16 roadmap driver (road_003 R1): stays open: continues in road_003 R2a.
