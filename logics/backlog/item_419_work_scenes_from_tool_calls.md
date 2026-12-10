## item_419_work_scenes_from_tool_calls - Work scenes from real tool-call details
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 16:01:55

# AI Context
- Summary: Nest work scenes (A8 live fold, Desk scenes) draw the real tool call: command, files, pattern, test counts, outcome, instead of fixed fake content.
- Keywords: nest, motion, scenes, actionScene, last_action, crow-runs, tool_use, tool_result
- Use when: changing what the work scenes show or what crow-runs exposes about the last tool call.
- Skip when: changing the scene look only (scenes.ts styling per theme).

# Problem
- Owner (2026-12-10): "i like the run and tests animations but they're always the same, maybe they could be more dynamic based on what's happening getting info from tool calls".
- Today the scenes draw fixed content: `read` shows invented `src/router.ts:10` hits and "RD-12", `tests` always fails at `cache.spec:42` on a 12x3 grid, a plain Bash command reuses the read scene.
- `crow-runs` reads the full transcript but keeps only `last_action` = "Tool: description line" (`summarize_tool`). The tool input and the tool result are dropped. The chat conversation feed carries no inputs or outputs either ("Call recorded").

# Scope
- In:
  - `bin/crow-runs` `read_transcript`: add `last_tool` to the agent record: `{name, command, file, pattern, description, at, result}`. `command` = `short_command` of the input, file/pattern as given. `result` = null while pending, else `{error: bool, lines: n, head: first 6 output lines (each cut to 120 chars), counts: {passed, failed, skipped} | null}` from the matching `tool_result` (tool_use_id). Counts parsed for vitest, jest, pytest, go test.
  - `logics/specs/script_contract/schemas/runs.schema.json` + fixtures (runs.json), then core fixtures regenerated (`go test ./internal/api -run TestResponseFixtures -update` in tools/crow-core).
  - nest `src/data/live.ts` type, `src/motion/actionScene.ts` takes `last_tool` (falls back to `last_action`), scenes become factories `(ctx) => Draw`:
    - tests: grid size from the real total (capped), real passed/failed once the result is in, the real failing test name in the callout, suites from the command (file filter or package).
    - run (plain Bash): new terminal scene: the real command types in, then the real first output lines stream; red frame on error.
    - read/grep: the real file or pattern as the frame title, the real hit count (result lines) for Grep, hit rows seeded from the file name so each file looks different.
    - git (owner 2026-12-10: "same for the git animation it could change based on the git command"): one beat per subcommand: commit (a node lands on the branch, real subject), push (packets travel to the remote, real branch), pull/fetch (packets come in), rebase (commits lift and replay onto the new base), merge (branches join), checkout/switch/worktree (the head jumps branch), log/status/diff (a read-style sweep over the graph), glab/gh mr or pr (the MR card and pipeline stages). Error result paints the beat red.
  - edit/build: the real file or command as label; seeded variation from it.
  - Variation (owner 2026-12-10: "some animations could be a bit randomized like the thinking node graph wave thing could be different each time"): every scene takes a seed (hash of the tool call, or a fresh one per think turn), so layout, timing and shapes differ each time: think node graph (node count, positions, wave path), read hit rows, edit target line, git branch shape, build stages.
  - Lab page (`src/screens/Lab.tsx`) shows each scene with two sample tool calls.
- Out:
  - Streaming live output while a command runs (the result only exists once the call ends).
  - Any new scene kind beyond the terminal one.

# Acceptance criteria
- AC1: `crow-runs` emits `last_tool` with input fields and the result (error, head, counts); unit tests cover vitest, pytest, go and a pending call.
- AC2: Schema, script fixture and core fixtures carry `last_tool`; crow-core api tests pass.
- AC3: In Nest, two different test commands give visibly different tests scenes (counts, suites, failure name); a plain command shows the terminal scene with its own command and output.
- AC3b: Two think turns in a row draw different node graphs; the same tool call keeps the same seed while it lasts (no reshuffle each frame).
- AC4: Without `last_tool` (old record), scenes fall back to today's look.
- AC5: Ships live on main; the owner checks live (owner 2026-12-10: no recording needed).

# AC Traceability
- AC1 -> tests/test_crow_runs_last_tool.py (vitest, pytest, go, pending).
- AC2 -> runs.schema.json + fixtures; test_script_contract.py; core fixtures regenerated (TestResponseFixtures).
- AC3/AC3b -> actionScene.test.ts (last_tool block: suites, seeds, terminal); Lab rows A2-A9 show two calls per scene.
- AC4 -> actionScene.test.ts fallback case (no last_tool keeps the last_action scenes).
- AC5 -> on main, built, live on the tailnet; owner checks live.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: item_405 follow-up (motion layer on the Desk)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner ask on live motion; after item_405 closes.

# Notes
- Output head lines are private session data: Nest is tailnet only, same as the transcript.
- Design notes: vault Research/nest-motion/design-notes.md (2026-12-10 entry).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-10T15:19:30+01:00 | cr-0w session | 459d423 | Work scenes from tool calls | succeeded | - | crow-runs last_tool, scene factories, terminal scene, git beats, seeded think |
