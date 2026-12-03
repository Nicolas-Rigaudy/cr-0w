## prod_011_daily_learnings_review - Daily learnings review
> Date: 2026-12-03
> Status: Proposed
> Related request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
> Related backlog: `item_359_learnings_store_crow_learn_cli_and_daily_vault_note`, `item_360_retro_feeds_the_learnings_store_with_a_deeper_redesign_pass`, `item_361_nexus_and_review_ledger_sources_for_the_learnings_store`, `item_362_daily_review_step_that_approves_dispatches_and_plans`, `item_363_learnings_feed_in_nest_and_deck`
> Related task: `task_037_orchestrate_the_daily_learnings_review`
> Related architecture: (none yet)
> Reminder: Update status, linked refs, scope, decisions, success signals, and open questions when you edit this doc.
> Indicators reviewed: 2026-12-03 15:11:47

# Overview
One daily list of what crow learned, auto-applied when small, approved by the owner when big, then planned and launched.

# Goals
- Visibility on every self-applied change
- Bigger, bolder retro proposals behind an owner gate
- Approved work starts without a second ask

# Non-goals
- Replacing the req_028 inbox
- Auto-posting to Teams or mail (nexus posts go out after the deny-list check)
- Auto-approving work-repo pushes or merges

# Scope and guardrails
- In: scaffolded request, product, backlog, orchestration task, validation, and handoff context.
- Out: unrelated workflow docs and implementation of generated tasks.

# Key product decisions
- Use structured input as the source of truth for generated docs.
- Keep generated write paths local and repo-bounded.

# Success signals
- Generated docs pass lint and audit without broad manual rewrites.
- Context-pack output can be handed to an implementation agent directly.

# References
- Product back-reference: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Task back-reference: `task_037_orchestrate_the_daily_learnings_review`
