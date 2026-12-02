## item_351_docs_and_reports_in_an_ask_read_and_comment_in_nest - Docs and reports in an ask: read and comment in Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Docs and reports in an ask: Markdown, HTML and PDF read in Nest with paragraph comments and approve or change.
- Keywords: inbox, ask, nest, owner answer
- Use when: Review of a doc, report, draft or spec.
- Skip when: Read-only report log (Reports tab).

# Problem
- Reports and drafts are read in Obsidian or a browser and the review is typed back in the terminal.

# Scope
- In:
  - Doc attachment on an ask: Markdown and HTML rendered, PDF in an embedded viewer.
  - Comment on a paragraph (Markdown and HTML), on a page (PDF). Verbs: approve, change (with comments), reject.
  - Takes over the doc viewer scope of item_223. Link both items.
- Out:
  - Editing the doc in Nest. Sending anything outward.

# Acceptance criteria
- AC1: A 3-page Markdown report reads on 368x812 and 1440x900 without horizontal scroll.
- AC2: Two paragraph comments and "change" reach the asker with the quoted paragraph.
- AC3: A PDF ask opens and takes page comments.
- AC4: Owner approved the mockup before the build.

# AC Traceability
- request-AC4 -> AC2, AC3
- request-AC6 -> AC4

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: `req_077_sessions_ask_the_owner_through_the_nest_inbox`
- Depends on: item_348, item_349; takes the viewer scope of item_223
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner asked 2026-12-02 to move reviews and choices into Nest soon.

# Notes
- Planned in the hub session 2026-12-02.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

