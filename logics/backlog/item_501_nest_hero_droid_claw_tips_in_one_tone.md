## item_501_nest_hero_droid_claw_tips_in_one_tone - Nest hero droid claw tips in one tone
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The hero droid's claw tips glow in per-state colours. The owner reads it as nail polish. Use one tone.
- Keywords: nest, hero, droid, claw, tips, tone
- Use when: changing the hero droid hands or tip glow.
- Skip when: other hero parts (table, planets).

# Problem
- The claw tips take a colour from the run state (`tools/nest/src/hero/gl/head.ts` uTip / tipC spark, `headCtl.ts` tip and hold colour from `pal.state.working` or `pal.run`). Several fingers in different colours look like nail polish (owner, 2026-12-22, item_497 design pass).

# Scope
- In:
  - claw tips and tip spark use one tone from the shell palette in every state.
- Out:
  - holo table, planets, head shape, other animations.

# Acceptance criteria
- AC1: All claw tips render in one tone in idle, working and holding states (headless render of `/` in each state).
- AC2: No other hero element changes (diff of shots outside the hands).

# AC Traceability
- AC1 -> state renders. AC2 -> shot diff.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_091_nest_screen_redesign_pass_home_desk_projects_ops`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.
- Withdrawn as Obsolete on 2026-12-22: Owner, 2026-12-22: the coloured claw tips were in one wrong design board only. The live droid uses one tone at a time. No build needed.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
