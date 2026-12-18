## item_481_guard_skill_inline_shell_with_preskillshellcommand - Guard skill inline shell with the PreSkillShellCommand hook
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 75%
> Confidence: 70%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Skill inline shell commands run before the model and skip PreToolUse hooks. Claude Code 2.1.332 adds PreSkillShellCommand to guard them.
- Keywords: PreSkillShellCommand, hook, skills, inline shell, crow-hub-guard, security, category robustness-security
- Use when: changing hub guards or skills with inline shell.
- Skip when: Bash tool calls, already guarded by PreToolUse.

# Problem
- Hub skills run inline shell (`brief`, `daily`, `weekly` under skills/ and .claude/skills/). Those commands skip `bin/crow-hub-guard` and the raw cdx launch guard.
- Claude Code 2.1.332 adds the `PreSkillShellCommand` hook, which can refuse them. A settings file that names it opens a dialog on 2.1.331 and older.

# Scope
- In:
  - S1 Confirm every account runs Claude Code 2.1.332 or later (a `crow doctor` line).
  - S2 Wire `PreSkillShellCommand` to the same checks as crow-hub-guard (commit, push, rebase, MR in a registered repo, raw cdx launch).
  - S3 Test that the hub skills still run their read-only commands.
- Out:
  - Rewriting skills to drop inline shell.

# Acceptance criteria
- AC1: A skill inline `git push` in a registered repo is refused with the guard's message.
- AC2: brief, daily and weekly run unchanged.

# AC Traceability
- AC1 -> S2. Proof: hook test with a sample payload.
- AC2 -> S3. Proof: a headless run of each.
- request-AC3 -> this item. Proof: AC1 to AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Category: robustness-security
- Size: S
- Rationale: Closes a path around the hub guard. Risk is low today since crow owns the skills.

# Notes
- Source: vault CR-0W/Tool updates/2026-11-30 (Claude Code 2.1.332).
- Draft: check the hook payload format on 2.1.352 first.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
