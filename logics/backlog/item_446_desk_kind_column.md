## item_446_desk_kind_column - Desk kind column with an icon and kind word
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 95%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-15 12:41:05

# AI Context
- Summary: Desk kind column with an icon and kind word.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Desk does not tell missions, runs and sessions apart (req_087 Case 7).

# Scope
- In:
  - A narrow kind column on Desk rows (pick B) with one icon per kind instead of a letter, plus the coloured kind word from option A in the sub line.
  - A short legend at the top of the Desk; the icons follow the gundam theme tokens.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Each Desk row shows the kind icon and word for mission, run and session.
- AC2: Readable on laptop and phone; contrast checked.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC6 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 2026-12-15 AFK: kind column landed (6662f4d), Pipeline kind added per owner ask (4166a66), Nest built. Left: owner picks kind box gundam-only vs every theme; Pipeline icon OK?

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_087_see_core_decisions_quota_blockers_and_a_fuller_queue
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner picks 2026-12-11 on the Desk and Ops design.

# Notes
- Dependencies: None.
- Branch: `afk-kind-column` (not on main yet; close once landed).
- Built: kind box (`.kc`) before the state tag, coloured kind word (`.kw`) opening the sub line, legend under the first pane head (laptop) or the shown pane (phone). Session lavender, Run blue, Mission yellow; a parked session counts as a session; MR rows show a dot.
- The kind box shows in every theme since 2026-12-24 (owner pick 2026-12-15); it was gundam only before.
- Tests: `src/screens/Desk.test.tsx` (item_446 case). Shots: `local/state/afk/shots/kind-column/` (gundam dark, laptop and phone). Kind colours above 7:1, legend grey about 5.3:1 on the pane.
- Pipeline kind (owner ask, 2026-12-15): MR rows (REVW and PIPE) are the fourth kind. Stage-chevron icon in the kind box, orange word "Pipeline" opening the sub line, Pipeline entry in the legend. Colour `--c-o` (gundam dark #e8a06a, about 8:1 on the pane; light #b4520f, about 4.6:1), cyber falls back to `--c-d`. The MR dot is gone. `KIND_LABEL.mr` stays 'MR' for other screens; the Desk label comes from `TAG_LABEL.pipeline`.
- Pipeline branch: `afk-pipeline` (not on main yet). Shots: `local/state/afk/shots/pipeline/` (gundam dark, laptop and phone, taken after a 6 s wait with `shots.mjs --wait=6000`).

# Progress
- 2026-12-15 lane f: kind column and Pipeline kind are on main (6662f4d, 4166a66). AC3 screenshots were taken earlier (`local/state/afk/shots/kind-column/`). Left: owner pick, kind box gundam-only vs every theme, and the Pipeline icon.
- Owner picks 2026-12-15 (decision session, Inbox boards in vault `CR-0W/Research/desk-ops-visibility/kind-picks/`):
  - Kind box in every theme. Each theme draws the box and icons in its own style (owner: "make sure the icons are adapted to each theme"). The state cell becomes a plain dot in cyber and modern, as in board `box-B-every-theme-cyber.png`.
  - Pipeline icon: the merge-branch glyph (same shape as the MR kind icon), board `pipe-C-merge.png`.
  - Ready for a run: show `.kc` in every theme, give cyber and modern their own box and icon treatment, swap the pipeline path in `src/ui/WorkList.tsx`, zoom-checked shots in all three themes before closing.
- 2026-12-24, branch `mission/item-446-autopilot` (not on main yet, close once landed): the owner picks of 2026-12-15 are built.
  - Kind box on every Desk row in every theme. Cyber: square tinted cell, hard-cornered strokes. Modern: rounded filled chip, thin edge. Gundam: outlined box, unchanged. The state cell is a plain dot in cyber and modern, a text tag in gundam.
  - Pipeline uses the merge-branch glyph.
  - Light mode colours: cyber light had no `--c-t` and `--c-o` and took the dark ones (about 1.2:1). Both are now set, and `--k-*` darkens the kind colours in cyber light and modern light.
  - Evidence: `tools/nest/scripts/desk-kind-check.mjs <out_dir>` passes in 3 themes, dark and light, at 1440x900 and 390x844: box, state cell and word on every row, no overflow, words and legend at 4.5:1 or more, icons at 3:1 or more. Desk scroll audit clean in the 3 dark themes.
  - Shots, zoom-checked: `local/state/shots/kind-column-themes/`.
  - Left: land on main. The gundam phone legend wraps to two lines at 390 px, as before.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T14:00:10.854402+00:00 | cdx | 2d0613c41502454a841a3008698ff3a4 | autopilot-item_446_desk_kind_column | succeeded |  |  |

