## req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it - Daily learnings review: approve what crow learns, then plan and launch it
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: learning loop
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-03 15:11:47

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: daily, learnings, review, approve, crow, learns, plan, launch
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Needs
- The owner sees in one place, once a day, everything crow learned on its own: retro lessons, nexus reuse candidates, new review patterns.
- Small local lessons keep applying without the owner, but each one shows in the daily list with a revert.
- Big redesigns or changes wait for the owner's OK. With that gate, retro can look for deeper changes than one-line lessons.
- An approved small change is dispatched straight away. A bigger one becomes a Logics item and lands in the day's plan.

# Context
- Today retro applies local lessons silently and writes tracked-file proposals to local/state/retros/proposals.md, which the owner never reads (one open since 2026-11-05).
- Retro batch reports live in the vault (Retros/<date>-batch.md) but nothing asks the owner to act on them.
- nexus (nexus-crew/nexus) shares peer agent cards (Jarvis, Ultron) and issue answers; reuse candidates are found by hand today.
- req_028 plans one inbox for approvals and proposals in deck and Nest; it is not built yet. This request ships a vault-first version on a store the inbox can read later.
- Owner decisions 2026-12-03: vault note first, Nest view later on the same data; small changes auto-applied, big redesigns need the owner; approved small items auto-dispatch, bigger ones become Logics items.

# Acceptance criteria
- AC1: One store (local/state/learnings/*.jsonl) holds every learning with source, tier (auto or approve), size (small or big), status and a link to its evidence; `crow learn list|show|approve|reject|revert` works on it.
- AC2: A daily vault note (Learnings/<date>.md in the crow folder) lists auto-applied changes with a revert and approve-tier items with a check box. The owner can work from the note alone.
- AC3: Retro writes to the store instead of proposals.md. It auto-applies small local lessons, files big changes as approve items, and runs a deeper pass across recent batches for structural changes (skill, workflow or CLAUDE.md redesigns).
- AC4: A nexus scan files new peer cards, card changes and issue answers since the last read as approve-tier reuse candidates. CR-0W's card updates, questions to peers and answers to to:cr-0w issues post on their own after the deny-list check (owner decision 2026-12-03) and show as FYI in the daily note.
- AC5: A daily review step (in /brief and as /learn) walks the open approve items with AskUserQuestion. Approved small items start as crow dispatch runs (max 2, allowed account, deny-by-default whitelist), approved big items become Logics backlog items, and the step ends with a short plan.
- AC6: Open items in proposals.md are migrated and the file is retired.
- AC7: Nest and deck show the same feed once the req_028 inbox core exists (separate later item).

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)

# References
- .claude/skills/retro/SKILL.md
- local/state/retros/proposals.md
- logics/request/req_028_jarvis_layer_missions_inbox_butler_chat_model_router.md
- runbooks/dispatch-background-runs.md
- the peer-agent commons repo (cards/)

# Backlog
- `item_359_learnings_store_crow_learn_cli_and_daily_vault_note`
- `item_360_retro_feeds_the_learnings_store_with_a_deeper_redesign_pass`
- `item_361_nexus_and_review_ledger_sources_for_the_learnings_store`
- `item_362_daily_review_step_that_approves_dispatches_and_plans`
- `item_363_learnings_feed_in_nest_and_deck`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
