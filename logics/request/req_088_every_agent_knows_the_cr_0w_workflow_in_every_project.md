## req_088_every_agent_knows_the_cr_0w_workflow_in_every_project - Every agent knows the CR-0W workflow in every project
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Close the gaps the workflow audit found: rules that never reach some agents, untracked child launches, roles and models picked by hand, and no guide on which kind of work unit to use when.
- Keywords: workflow, audit, agents, roles, rules, missions, runs, sessions, contract, hooks
- Use when: Work on how the hub, Butler, repo sessions, runs and missions share rules and talk to each other.
- Skip when: Nest visual design of the Desk (req_087).

# Needs
- Every agent, wherever it starts, gets the owner's rules (prefs, commit rule, attribution ban, landing rule) and the report commands.
- Every link between hub, repos and child work is tracked; no raw cdx launch.
- Seven roles with stated rights and a default model.
- One guide says when to use a mission, a background run or a session, and Butler follows it.
- A run that only uses the cr-0w checkout as a base does not block other cr-0w work.
- Child reports to the hub (`crow talk`, Inbox answers to a child's ask aside) go to R4-VN, which acts on hub-side causes or relays to Butler. Never to whichever cr-0w session holds the vision target (2026-12-11: the elec mail session got the weekly and audit reports).
- Butler is the owner's single chat and can hand R4-VN an order; R4-VN fixes hub-side blockers itself (worktree, re-dispatch without `--isolate`, queue), see req_087 Case 8.
- A session's title names its task, not the files it touched (the elec mail session shows as "ask-the-owner.md, owner-prefs.md").

# Context
- Report: vault `CR-0W/Research/workflow-audit/Workflow audit.md` (links, rules per agent, 12 gaps, roles, which kind when).
- Built from the plan mission 20261210-plan-workflow-audit, versions 1 to 5.
- Owner decisions: q5 role split by hat; q9 model per role; q16 a contract in a user-level CLAUDE.md per cdx profile; q17 a untracked local file in web-app and mobile-app; q18 a dotfiles pushes to main allowed; 2026-12-11 keep three kinds (mission, run, session), each made clearer.
- Related: req_087 (Desk shows each unit's kind, AC6, and the guide in Nest, AC7; Cases 3, 5 and 7), req_047 (hub rules in `local/policy.yaml`).

# Acceptance criteria
- AC1: A session opened directly in any registered repo, a background run and a mission run all name the commit rule, the prefs file and the report command.
- AC2: `crow doctor` shows 13 of 13 repos at baseline (hook, identity, instruction file loaded, contract).
- AC3: The which-kind-when guide is written, shown in Nest and followed by Butler and `crow route`.
- AC4: No raw cdx launch from a crow session; every child unit has a run id.
- AC5: A weekly run starts while another run holds the cr-0w checkout.
- AC6: Role cards exist and routing passes each role's default model.
- AC7: A child's `crow talk` report reaches R4-VN, never a hub or other cr-0w session; Butler shows the owner a one-line digest.
- AC8: Butler passes an owner order to R4-VN and R4-VN acts on it; a blocked run with a hub-side cause is fixed and re-dispatched without the owner.
- AC9: Desk titles a session from its task or hand-off, not from the files it touched.

# Backlog
- `item_422_dispatch_prompts_carry_owner_prefs`: Background run prompts carry the owner-prefs path
- `item_423_nest_shows_every_plan_question`: Nest shows every question of a plan, report or mockup
- `item_424_rule_map_vault_note`: Rule map: every hub rule, where it is enforced and who receives it
- `item_425_agent_role_cards`: Role cards for the seven agent roles
- `item_426_which_kind_when_guide`: Which kind when: one guide for missions, background runs and sessions
- `item_427_shared_agent_contract`: Shared agent contract in a user-level CLAUDE.md per cdx profile
- `item_428_shared_reviewer_and_verifier_agents`: Shared reviewer and verifier agents
- `item_429_repo_baseline_check_in_doctor`: Repo baseline check in crow doctor and per-repo commit format
- `item_430_per_project_rule_fixes`: Per-project rule fixes found by the audit
- `item_431_base_only_runs_share_the_checkout`: Runs that only use the cr-0w checkout as a base do not block other cr-0w work
- `item_432_guard_against_raw_cdx_launches`: Guard against raw cdx launches from crow sessions
- `item_433_live_check_both_directions`: Live check of hub-to-repo and repo-to-hub links
- `item_434_model_per_role_in_routing`: Model per role in routing, then measured

# Notes
- Execution order: item_422, item_423, then item_424, item_425, item_426, item_427, item_428, item_429, item_430, item_431, item_432, item_433, item_434.
- Items stay Draft (preflight: none set Ready).
- The lambda CLAUDE.md change goes through une MR with the owner's OK on the diff and the push.
