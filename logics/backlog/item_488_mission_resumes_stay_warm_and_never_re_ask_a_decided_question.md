## item_488_mission_resumes_stay_warm_and_never_re_ask_a_decided_question - Mission resumes stay warm and never re-ask a decided question
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 80%
> Confidence: 75%
> Progress: 0%
> Complexity: Medium
> Theme: core
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A design mission cost the owner 7 Inbox taps for one pick. Every resume fell back to a cold run (cdx refused the hooks key on --continue-run), a stale outbox/questions.json was asked again after the owner had decided, and choice ids (a-d) clashed with option labels (B1-B3). Keep resumes warm, retire a questions file once it is asked, and make the answer letters match the labels.
- Keywords: mission, resume, continue-run, cold, settings_mismatch, hooks, crow-run-guard, questions.json, outbox, re-ask, choice id, label, inbox
- Use when: changing how a mission run resumes, how core ingests outbox/questions.json, or how choice ids are checked.
- Skip when: changing how a question renders in Nest (item_487, item_485).

# Problem
- Mission 20261218-design-pipeline-board (2026-12-18 to 2026-12-21), owner: "why did the pipeline design session made me approve it 20 times and couldnt ever use inbox properly, only polluting it". v5 answer: "i already said pick this why are you asking me 20 000 times".
- Taps for one decision: v1 answer, requeue on rk1, v2 answer, resume-cap, v3 answer, v4 pick, v5 answer, v6 approve.
- Cause 1, cold resumes: 5 `continue_refused` incidents, each `continue_run_settings_mismatch: --continue-run refused --settings keys: hooks. Only permissions is allowed.` `bin/crow_lib.py` `sandbox_settings` adds `hooks` (crow-run-guard, PreToolUse) for a free run; cdx `--continue-run` accepts only `permissions`. `tools/crow-core/internal/mission/resume.go` `coldFallback` then starts a cold run from brief.md every time, which loses the thread and re-reads the whole mission.
- Cause 2, stale question re-asked: `outbox/questions.json` from v3 stayed in the outbox after the owner answered. The cold v5 run read it and wrote it again as version 5, so core parked a question the owner had decided in v4 (`readQuestions` in `outbox.go` only skips a file whose version is older; a rewritten file passes).
- Cause 3, letters vs labels: v3 q1 choices had ids `a,b,c,d` and labels "B1. Rail", "B2. Track", "B3. Segmented", "None of these". The owner answered `pick: B`, which matches no id and reads as any B variant, so v4 asked the pick again.
- Cause 4, resume cap: budget `resumes: 2` raised a resume-cap question mid-iteration. Cold fallbacks counted as resumes.

# Scope
- In:
  - S1 Warm resume with the guard: a mission resume keeps `--continue-run` with the crow-run-guard hook. Pick one, after reading how cdx checks settings on continue (cdx-manager repo, personal): cdx accepts a `hooks` key identical to the original run's, or crow installs the guard so it is not a per-run settings key (e.g. the run profile's own settings), or the guard moves to a deny/allow rule. Record the choice in this item. A cold fallback for this cause must not happen again; add a test that a free mission run's settings pass the continue check.
  - S2 Retire asked questions: when core parks a run's questions, it moves `outbox/questions.json` to `outbox/asked/questions.v<N>.json`. The outbox never holds a question already parked. A run that writes a question whose text and choices match an answered one (same mission, any version) is dropped with an incident `re_ask` and the mission continues with the recorded answer.
  - S3 Decided picks in the brief: brief.md and resume.md list each decided question as `Decided: <question> → <label>` at the top, with "do not ask again". The mission brief tells design runs to read it before asking.
  - S4 Choice ids match labels: `checkQuestions` rejects a choice whose label starts with an option code (`B1.`, `A.`, `1)`) different from its id; the run brief says to use the option code as the id (`b1`, `b2`, `b3`, `none`). Core maps a free-text pick that matches a label code (`B2`, `b2`) to that choice.
  - S5 Resume cap: a cold fallback caused by core (S1 causes) does not count toward `resumes`. Only owner answers that start a new iteration count.
- Out:
  - Nest rendering of preview questions (item_487, done).
  - Default budgets per kind.

# Acceptance criteria
- AC1: a free mission run answered from the Inbox resumes with `--continue-run` (run_start `cold: false`); test in crow-core plus one live check on a scratch mission (runbooks/mission-e2e-scratch.md).
- AC2: after a question is parked, `outbox/questions.json` is gone and `outbox/asked/questions.v<N>.json` holds it; a run that re-writes an answered question produces a `re_ask` incident and no Inbox item (test).
- AC3: brief.md and resume.md carry the decided lines (test).
- AC4: a questions file with id `a` and label `B1. Rail` is rejected with a clear reason; `pick: B2` maps to choice `b2` (tests).
- AC5: core-caused cold fallbacks leave the resume count unchanged (test).
- AC6: crow-core and Python tests pass; merged and pushed to main.

# Notes
- Read local/owner-prefs.md first.
- Related: item_109 (outbox ingest, parked questions), item_116 (cold resume from files, cdx native resume), item_143 (run writes version files), item_487 (preview boards), item_486 (budget end).
- Evidence: local/state/missions/20261218-design-pipeline-board/events.jsonl, answers.v3.md, answers.v5.md, mockup.v3.md; run report 7466b18f.
- S1 may need a change in cdx-manager (personal repo). If so, do it there on its own branch and say so in the report.
- Request: (none, owner order from the butler on 2026-12-21)
