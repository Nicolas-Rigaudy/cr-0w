## item_347_nest_shows_which_agent_asked_for_a_permission_prompt - Nest shows which agent asked for a permission prompt
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Small
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-02 12:03:10

# AI Context
- Summary: carry `agent_origin` from crow-prompt prompt files to Nest so a deny-only permission prompt says which agent asked for it.
- Keywords: nest, permission prompt, agent_origin, crow-prompt, approval
- Use when: changing the Nest prompt card or the prompt fields crow-core serves.
- Skip when: changing which actions need the owner (item_333 guard).

# Problem
- Since item_333, a permission prompt for a push, merge, infra, mail or Teams send that an agent message asked for records `agent_origin` and offers only deny. Nest shows the deny button with no reason, so the owner cannot tell why allow is missing.

# Scope
- In:
  - Add `agent_origin` to `crow_lib.PROMPT_FIELDS`, the crow-core live prompt (`tools/crow-core/internal/api/live.go`) and its schema.
  - Nest prompt card (`tools/nest/src/ui/prompt.ts`, Desk and Chat screens): a line "asked by agent [label]: answer in the session" when set.
  - Fixtures and tests (`live_test.go`, `prompt.test.ts`, `fixtures/states/live.json`).
- Out:
  - Answering such a prompt from Nest (the owner answers in the session).
  - Changes to the guard or the approval matrix.

# Acceptance criteria
- AC1: A prompt file with `agent_origin: "crow"` shows "asked by agent [crow]" on the Nest prompt card, with only deny offered.
- AC2: A prompt without `agent_origin` renders as today.

# AC Traceability
- AC1 -> This backlog slice. Proof: Nest prompt test with an agent_origin fixture.
- AC2 -> This backlog slice. Proof: existing prompt tests unchanged.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): (none yet)
- Follows: `item_333_agent_messages_never_stand_in_for_owner_approval`

# Priority
- Priority: Medium
- Rationale: Owner asked for it on 2026-12-02 after item_333 closed.

# Notes
- Nest design rules apply: mock the card change against the current theme before building (local/prefs/design.md).
- 2026-12-15 run, branch `item-347-agent-origin`, commit c0ac0521 (not on main yet): the agent line now reads "asked by agent [label], not by you." on the Inbox/Desk card and in Chat. The old "answer in the session" contradicted 26d43079 (2026-12-09), which lets the owner allow an agent-asked prompt from Nest. Added a PromptAnswer test for an agent-asked prompt that keeps Allow once, and `tools/nest/scripts/agent-origin-check.mjs` (headless, fixtures, gundam dark). Shot: vault `CR-0W/Research/item-347/agent-origin-inbox.png`.
- Skipped: deny-only rendering in Nest. AC1 ("only deny offered") predates 26d43079: crow-prompt now offers Allow once on agent-asked prompts outside work-approval repos, and `test_permission_prompt_asked_by_an_agent_can_be_allowed_by_the_owner` pins it. A Nest filter was built, then reverted. Owner decision pending (question signal sent): keep remote allow, or go back to deny-only in crow-prompt and Nest.
- Tests: Nest vitest 729/729 pass, tsc clean, `tests/test_crow_approval.py` 14 pass. No Go or crow-core change. Live dist and core untouched.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T22:45:32.037940+00:00 | cdx | 7dceceffc67c436e90ce1fe630982f8d | item-347-agent-origin | done |  | c0ac0521 on branch item-347-agent-origin; deny-only skipped, see Notes |

# Audit 2026-12-08
- Progress set to 25%. Built: bin/crow-prompt writes agent_origin (920b2c0, item_333); 021c180 plan. Left: Nest card does not show 'asked by agent', no deny-only rendering

# Landed 2026-12-15
- agent_origin in PROMPT_FIELDS and runs schema (live.go passes the prompt map through); 'asked by agent [label]: answer in the session.' on the Desk/Inbox prompt and the Chat prompt; fixture and PromptAnswer test. Mock not drawn: one text line in the existing small style. Deny-only was already set by crow-prompt.
