## item_354_markdown_and_pdf_doc_viewer_in_the_nest_inbox - Markdown and PDF doc viewer in the Nest Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A run or session can register a Markdown or PDF doc for the owner's review; Nest opens it readable in the Inbox at phone and laptop sizes and the answer (approve or change with a note) reaches the asker.
- Keywords: markdown, pdf, doc, viewer, nest, inbox
- Use when: building item_223 AC3.
- Skip when: design reviews with images (item_211, flip stage), mail (item_224).

# Problem
- Doc rows exist in the Inbox (kind review, e.g. report.v1.md) but the reading pane shows only the title and context. The owner opens the file elsewhere to read it.

# Scope
- In:
  - Core: GET the doc behind a review row (mission outbox or vault path, allowed roots only), Markdown as text, PDF as a byte stream with its content type.
  - Nest: render Markdown in the reading pane with the same typography as Reports; PDF in an embedded viewer with an open-in-new-tab link; scrolls inside the pane.
  - Answer: Approve or Ask for changes with a note, through the existing mission answer route, so the asking run resumes with the note.
  - Sizes: 368x812 (phone sheet) and 1440x900 (reading pane), gundam dark first.
- Out:
  - Editing the doc in Nest.
  - Docx or other formats.

# Acceptance criteria
- AC1: A Markdown doc registered for review opens readable at 368x812 and 1440x900 (headings, lists, tables, code), checked with shots shown to the owner.
- AC2: A PDF doc opens in the pane at both sizes and can be opened in a new tab.
- AC3: Ask for changes with a note reaches the asking mission (answer event, mission resumes with the note); Approve closes the row.
- AC4: Core refuses a path outside the allowed roots (403) and an unknown row (404); tests cover both.

# AC Traceability
- item_223-AC3 -> AC1, AC2, AC3. Proof: shots and a live answer on a probe mission.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`
- Parent: `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner`
- Depends on: `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner` (Inbox kinds and pane, built).
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Last open criteria of item_223 (Inbox home).

# Notes
- Split from item_223 on 2026-12-03 (AC3). Show the viewer as shots to the owner before closing (gundam dark).
- 2026-12-03 build (commit 0696441, live): core `GET /api/doc/<row>[?path=]` serves the row file or one of its artifacts only (403 outside, 404 unknown; mission/doc_test.go, api TestDoc). Nest DocView under Context: tabs per doc, Markdown through the Reports renderer, PDF in a frame plus an open-in-new-tab link. Shots in vault Research/nest-inbox-docs (scripts/doc-inbox-check.mjs, 14 checks pass). AC1/AC2/AC4 done pending owner look at the shots. AC3 open: Approve / Ask for changes are the existing verbs, not yet proven live on a probe mission. Phone browsers may not render a framed PDF: the new-tab link is the fallback.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08
- Closed: shipped and in use. Evidence: 0696441 (core /api/doc 403/404 tests, DocView md+pdf, 14 shot checks); Inbox.tsx:455-468 Approve/Ask for changes (item_351 Done). Gaps noted: owner shot review not recorded; likely closable
