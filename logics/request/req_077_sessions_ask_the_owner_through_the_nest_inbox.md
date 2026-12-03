## req_077_sessions_ask_the_owner_through_the_nest_inbox - Sessions ask the owner through the Nest Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 75
> Complexity: High
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Interactive sessions put questions, design boards and reports in the Nest Inbox and get the owner's answer back.
- Keywords: inbox, ask, nest, choice, design review, report, answer route
- Use when: Building crow ask, Nest choice cards, or moving a skill's review step into Nest.
- Skip when: Mission questions (already in the Inbox) or quick AskUserQuestion prompts.

# Needs
- Owner 2026-12-02: reports, design artifacts and choices are handled outside Nest today (vault files, crow-compare, terminal questions). Everything should be handled inside Nest, with better choice handling and better answers to crow's questions.
- Any session (hub, repo session, background run) posts an ask to the Inbox: a question, options, images, a doc. The owner answers in Nest and the answer reaches the session that asked.
- Options carry a description, a recommended badge, multi pick, "other" with free text, and a note per option.
- Design boards show side by side with flip and zoom, as crow-compare does today.
- Docs and reports read in Nest with a comment per paragraph and approve or change.
- AskUserQuestion stays in the terminal and stays mirrored in Nest (item_193). Owner decision 2026-12-02: either place can answer. crow ask is for asks too rich for the terminal.
- Owner 2026-12-03: the Inbox is for bigger things, anything worth an artifact (design boards, docs, reports, plans to approve), and big questions that need a long answer. Small questions stay AskUserQuestion: answerable from the terminal, from Desk in place, and from the Inbox in place (item_358).

# Context
- Inbox rows today come from missions only (crow-core `mission/inbox.go`, `crow inbox list|show|answer`). An interactive session has no way in.
- item_193 (Done) mirrors AskUserQuestion with option buttons. item_211 (Done) shows design concepts to pick. item_223 (Ready) plans the Inbox kinds, the doc viewer and report decisions: items 350 and 351 reuse its viewer scope.
- item_333 (Done): agent messages carry no approval. Answers given in Nest by the owner are the owner's own words and must not carry a `--from` label (item_334).
- Owner decision 2026-12-02: build the ask pipe and rich choices first.

# Acceptance criteria
- AC1: A session runs `crow ask` with options and gets the owner's Nest answer back in the same session, without the owner typing in the terminal.
- AC2: Choice cards support a description, a recommended badge, multi pick, "other" with text and a note per option, on 368x812 and 1440x900.
- AC3: An ask with 2 to 6 images shows them side by side with flip and zoom, and the pick returns to the asker.
- AC4: An ask with a Markdown, HTML or PDF doc reads in Nest. Paragraph comments and approve or change return to the asker.
- AC5: The hub runbooks and the skills that review visuals or docs (design picks, weekly slides, reports) use crow ask when Nest is reachable.
- AC6: Owner approved the mockups before each Nest screen was built.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-core/internal/mission/inbox.go`
- `tools/nest/src` (Inbox.tsx, answer.ts, review.ts)
- `bin/crow-compare`
- `logics/backlog/item_193_nest_answers_askuserquestion_with_option_buttons.md`
- `logics/backlog/item_223_nest_inbox_home_for_everything_that_waits_on_the_owner.md`

# Backlog
- `item_348_crow_ask_any_session_posts_a_question_to_the_inbox_and_gets_the_answer_back`
- `item_349_nest_choice_cards_notes_multi_pick_recommended_and_other`
- `item_350_design_boards_in_an_ask_side_by_side_flip_and_zoom_in_nest`
- `item_351_docs_and_reports_in_an_ask_read_and_comment_in_nest`
- `item_352_sessions_and_skills_send_rich_asks_through_crow_ask`
- `item_356_images_in_desk_chat_as_thumbnails_with_zoom` (shares the item_350 zoom viewer)
- `item_358_inbox_answers_session_prompts_in_place` (first of the chain)
- `` (first of the chain)
- Order (owner 2026-12-03): 358, then 348, then 350 with 356 and 351 (either order), then 352. 349 done.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

