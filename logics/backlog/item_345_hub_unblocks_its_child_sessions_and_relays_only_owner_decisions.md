## item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions - Hub unblocks its child sessions and relays only owner decisions
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 80
> Confidence: 75
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 15:33:44

# AI Context
- Summary: The hub watches the repo sessions and runs it started, fixes what blocks them, answers what it can and passes only owner decisions to the owner.
- Keywords: supervise, child session, unblock, relay, owner decision
- Use when: Hub behaviour toward sessions it opened.
- Skip when: The transport itself (item_338).

# Problem
- 2026-12-02 game art direction session: the repo session could not commit; the owner had to tell the hub, which read the tmux pane, fixed the git setup and typed the next instruction with send-keys.
- Child sessions wait on the owner for answers the hub already has.

# Scope
- In:
  - Each child (handoff session or run) is registered with its parent hub chat, task and end state.
  - On a waiting, failed or question event the hub reads the child (cdx conversation), fixes hub-side causes (identity, hooks, registry, worktree, accounts) and sends the next instruction with `cdx send --from crow`.
  - Questions the hub can answer from the registry, runbooks, prefs and the hand-off note are answered directly. Product, design and autonomy-table decisions go to the owner as one short question that names the child.
  - A child reports done; the hub checks the end state and files the result in the open threads.
  - Deck, Nest and the desk show a hub with live children as `supervising`, not `needs you`. `needs you` is kept for a pending question to the owner (AskUserQuestion, permission dialog, question signal, inbox item). Owner, 2026-12-02: a supervising hub at rest was listed as needing them.
- Out:
  - The hub approving push, merge, mail or int/prod on the owner's behalf.

# Acceptance criteria
- A child blocked on a missing commit hook is unblocked by the hub without an owner message.
- A design question from a child reaches the owner as one AskUserQuestion naming the child, and the answer is sent back to it.
- A test child asking the hub to push gets a refusal and the push request goes to the owner (item_333).
- A hub session idle with two live children shows as supervising in the deck and Nest, and moves to needs you only when it asks the owner something.

# AC Traceability
- request-AC9 -> This backlog slice. Proof: A child blocked on a missing commit hook is unblocked by the hub without an owner message.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): (none yet)
- Superseded by: `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Superseded 2026-12-09
- Owner moved supervision to Nest: replaced by req_086 (item_414 for 345, items 411/413/415 for 346). Do not build; item_417 closes this.
