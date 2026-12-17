## item_458_hub_merges_when_the_owner_says_so - Hub merges when the owner says so
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The Nest hub (butler) may merge a personal-repo branch when the owner's own message asks for it.
- Keywords: butler, merge, deny, hub guard, approval matrix, persona
- Use when: changing what the butler hub may run on the owner's message.
- Skip when: work-repo merges (stay refused, CLAUDE.md autonomy).

# Problem
- Follows item_421 (Done), which left "does a typed order replace the tap" for push and merge as an owner decision. Owner decided for merge on 2026-12-16.
- 2026-12-16 the owner said "merge and ship everything" in Nest. The butler could not merge and had to open a repo session (h-20261216-000652-1894) for it. Owner: "yes you can if i tell you to" / "i don't want that".
- tools/crow-core/butler_cmd.go butlerSettings hard-denies `git merge`, `glab mr merge`, `gh pr merge` for every repo, whoever asks.
- tools/crow-core/internal/butler/persona.md lines 11 and 25 tell the butler merges are refused and it cannot merge.

# Scope
- In:
  - Drop the blanket merge deny in butlerSettings; let crow-hub-guard and crow_approval.py decide, as in a normal cr-0w session (personal-scope merge free on the owner's own message).
  - Work-scope merges stay refused (CLAUDE.md: never merge on work repos).
  - Agent messages and [core · ...] turns never merge: an agent message carries no approval.
  - Merge into main from the hub uses a worktree on main under <repo>.wt/, never the main checkout when it holds another branch.
  - Update persona.md so the butler says it can merge a personal repo when the owner asks.
- Out:
  - Push and MR rules (unchanged).

# Acceptance criteria
- AC1: On the owner's own message, the butler runs `git merge` in a personal-scope registered repo without a refusal.
- AC2: A work-scope merge is still refused, with the reason.
- AC3: A merge on a [core · ...] turn or after an agent message waits on the owner or is refused.
- AC4: persona.md no longer says merges are refused for personal repos.

# AC Traceability
- AC1 -> butlerSettings deny list. Proof: butler_cmd test on settings, guard test with a personal repo.
- AC2 -> crow_approval personal-scope check. Proof: test with a work repo.
- AC3 -> crow_approval agent-origin check. Proof: test with an agent message as latest instruction.
- AC4 -> persona.md. Proof: grep test.
