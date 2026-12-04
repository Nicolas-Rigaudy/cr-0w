## item_356_images_in_desk_chat_as_thumbnails_with_zoom - Images in Desk chat as thumbnails with zoom
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Desk chat shows images named in a message (Markdown image or bare image path) as thumbnails that open in the zoom viewer.
- Keywords: nest, desk, chat, image, thumbnail, zoom, render, vault, scratchpad
- Use when: showing an image in a chat or reply.
- Skip when: design boards with a pick (item_350).

# Problem
- Owner 2026-12-03: when a session talks about a render or a screenshot, show the image in Desk chat instead of a path.
- `ui/Reply.tsx` renders a Markdown subset with no images. crow-core has no route that serves an image file to Nest.

# Scope
- In:
  - crow-core route that serves image files (png, jpg, webp, gif, svg as image) read-only, owner token only, from allowed roots: vault crow folder, session scratchpads, repo worktrees of registered projects. Path checked after symlink resolution; anything else 404.
  - Reply renders `![alt](path)` and a bare absolute image path on its own line as a thumbnail with the file name.
  - Tap opens the zoom viewer shared with item_350 (build the viewer once, here or there, whichever ships first).
  - Works on phone and laptop; thumbnails never overflow the chat column.
- Out:
  - Uploading images from Nest. Generating or editing images. Non-image files.

# Acceptance criteria
- AC1: A message with a vault PNG path shows a thumbnail in Desk chat on 368x812 and 1440x900; tap zooms.
- AC2: A path outside the allowed roots, or a `..`/symlink escape, returns 404 (Go test).
- AC3: Without the owner token the route returns 401.
- AC4: Reply tests cover Markdown image, bare path, and a non-image path left as text.

# AC Traceability
- request-AC -> This backlog slice. Proof: AC1.
- AC1 -> Done in 6ed5b3c. Proof: scripts/chat-images-check.mjs passes at 1440x900 and 368x812 in gundam dark and light (thumbnail fits the column, tap opens the viewer, 1:1 shows 1600px, Esc closes); shots in vault Research/chat-images/build.
- AC2 -> Done in 6ed5b3c. Proof: mission TestImage and api TestImage return 404 for a path outside the roots, a symlink out, a `..` segment, /etc/passwd and an empty path.
- AC3 -> Done in 6ed5b3c. Proof: api TestImage, no identity header is refused by the owner guard. The guard answers 403 "owner only" on every route, not 401.
- AC4 -> Done in 6ed5b3c. Proof: conversation.test.ts and Reply.test.tsx cover a Markdown image, a bare path, a path in backticks, a non-image path, a relative path, a `..` path and an inline mention left as text.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: req_077_sessions_ask_the_owner_through_the_nest_inbox.
- Related: item_350 (shared zoom viewer).

# Priority
- Priority: Medium
- Rationale: Comes with the Inbox chain (after 348, next to 350).

# Notes
- Created 2026-12-03 from the owner's request in the hub session. Order (owner 2026-12-03): Inbox chain 348 → 350 (+356) → 351 → 352 right after item_343, before item_222.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
