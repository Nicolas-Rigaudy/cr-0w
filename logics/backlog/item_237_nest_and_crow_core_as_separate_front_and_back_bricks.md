## item_237_nest_and_crow_core_as_separate_front_and_back_bricks - Nest and crow-core as separate front and back bricks
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-11-19 15:28:24

# AI Context
- Summary: Package crow-core (API) and Nest (web front) as their own bricks: own install step, config for the core URL and auth, Nest reads enabled modules from core, works on a setup without MR or mail modules.
- Keywords: nest, crow-core, front, back, packaging, install, api contract
- Use when: packaging Nest or core separately.
- Skip when: Nest features.

# Problem
- Nest and core ship inside the hub repo and assume the owner's modules and machine.

# Scope
- In:
  - `/api/modules` in core (shape in adr_002); Nest builds its navigation from it and hides sections of off modules; a page shows when one of its sections is on.
  - Off modules: core does not serve their sections, their routes answer 404 `module off`.
  - Nest sections come from module manifests: built-in views plus a generic list view over section JSON; no runtime code loading.
  - Section actions: a manifest section declares actions (label, bin/ script, args, confirm yes/no); core runs them through a generic `POST /api/modules/<brick>/actions/<id>` under the script contract; the list view shows them as buttons. No Go change per module.
  - Deck reads `crow modules json` and hides pages and boxes of off modules.
  - Nest config: core URL, token; build once, serve anywhere (static dist).
  - Install docs per brick; contract versioned and checked in CI.
  - Try it on the second user's setup (WSL, no forge) as the acceptance run.
- Out:
  - Hosting outside the tailnet.

# Owner decisions (2026-11-23)
- Auth without Tailscale: token cookie. Core makes a token at install; `crow core url` prints `http://127.0.0.1:8787/?token=...`; opening it once sets an HttpOnly cookie and Nest works, live events included. The Tailscale setup is unchanged.
- Generic sections go on the page they name (home, desk, ops, reports), after that page's built-in panels. No new tab.
- Reload: core checks crow.yaml mtime on each modules read and sends a `modules` event; Nest updates its tabs without a reload.

# Acceptance criteria
- AC1: Nest built with no MR/mail modules shows no empty tabs.
- AC2: Paul runs Nest against his core from the install docs only.
- AC3: Contract check passes in crow-check.

# AC Traceability
- req_064_paul_s_feedback_and_a_modular_public_crow-AC -> This backlog slice. Proof: Nest built with no MR/mail modules shows no empty tabs.

# Dependencies
- `adr_002_crow_bricks_module_manifest_and_project_kinds` accepted; `item_236_first_module_split_forge_mrs_optional_and_folder_projects` done.

# Links
- Request: req_064_paul_s_feedback_and_a_modular_public_crow.
- Architecture decision(s): `adr_002_crow_bricks_module_manifest_and_project_kinds` (migration step 4).
- Next: `item_262_mail_team_and_vault_bricks_optional`

# Priority
- Priority: Medium
- Rationale: Turns Nest into something another user can run.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Outcome (2026-11-23)
- Built in 49730b1: `/api/modules`, off gating, token login (`crow core url`), Nest pages from modules, generic list sections with actions, deck hides off boxes, `docs/install-bricks.md`, brick section contract in `docs/writing-a-brick.md`.
- AC1 and AC3 pass (Nest tests, crow-check contract). AC2 waits for Paul's run of `docs/install-bricks.md` on WSL.
- Reload is polling: core re-reads crow.yaml within a second, Nest polls `/api/modules`. No SSE.
- Agenda stays visible with mail off: it is a core page.

# Note 2026-12-08
- Owner: the WSL install test is for the Windows tower and comes later. Parked in road_002 Later with req_056_crow_on_the_windows_tower; no action until the tower work starts.
- 2026-12-16 roadmap driver (road_003 R1): closed. AC2 (second user's WSL install run) moves to item_183_crow_runs_on_the_windows_tower_in_wsl_arch, parked with the tower work.
