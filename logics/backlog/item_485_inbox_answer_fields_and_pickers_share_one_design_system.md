## item_485_inbox_answer_fields_and_pickers_share_one_design_system - Inbox answer fields and pickers share one design system
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 10:45:21

# AI Context
- Summary: Some Inbox text fields render very thin (owner screenshot 2026-12-18 11:03, "General note (optional)" field), and the answer pickers and comment boxes use different looks per ask kind. Make every answer field, picker and comment box one set of components with one style.
- Keywords: nest, inbox, inote, text input, textarea, picker, comment box, design system, gundam
- Use when: changing how the owner answers an ask in Inbox, Desk, butler or phone.
- Skip when: what an ask contains (the ask standard, item_469).

# Problem
- Owner, 2026-12-18: "in inbox some of the text inputs are sometimes very small" and "make sure all the inbox answer pickers and comment boxes use the same design system cause for now it seems not". Screenshot: owner screenshots folder, 20261218_110328.png (the general note under an option ask, a thin one-line field).
- `tools/nest/src/screens/Inbox.tsx` and `InboxBoards.tsx` hold about 15 hand-written `<input className="inote">` and `<textarea className="inote">` fields (general note, note on pick, other answer, page comment, comment on board, change request, mail reply). Their size comes from per-context rules: in gundam only `.ib-g .acard > .inote` gets `height: 36px` (`themes/gundam.css:705`), the others fall back to the base style. `InboxBoards.css` sets its own flex widths.
- Pickers differ too: option asks, board asks, doc asks, session prompts (`ui/PromptAnswer.tsx`), the docked AskUserQuestion (`ui/AskDock.tsx`) and the butler question card (item from 2026-12-18) each draw options and notes their own way.

# Scope
- In:
  - S1 Audit: every answer field, picker and comment box in Inbox, Desk detail, butler rail and phone. Screenshot each in gundam-dark (the owner's theme) to `CR-0W/Research/inbox-fields/` in the vault, with the problems named per crop (size, padding, font, focus, border, placeholder contrast).
  - S2 Components: one `NoteField` (single line that grows to a textarea, one min height, same font and padding everywhere), one `OptionPicker` (option row with label, reason, RECOMMENDED, selected state, per-option note) and one `CommentBox`. Every ask kind, `PromptAnswer`, `AskDock` and the butler card use them. Theme files style the components, not per-screen selectors.
  - S3 Mockup gate: 2 or 3 options of the unified field and picker rendered in gundam-dark, posted with `crow ask post` (one image per option). Build only after the owner picks. Do not skip this gate.
  - S4 Remove the per-context `.inote` size rules that the components replace.
- Out:
  - Changing ask content or the ask standard (item_469).
  - The Reports page and MR pipeline view (separate asks of 2026-12-18).

# Acceptance criteria
- AC1: no answer field in Inbox, Desk, butler or phone renders under the shared min height (checked by a Nest test on computed style or a screenshot walk of every ask kind).
- AC2: option asks, board asks, doc asks, session prompts, the docked AskUserQuestion and the butler question card all render through the shared components (grep shows no raw `className="inote"` input left outside them).
- AC3: the owner picked the design in an Inbox ask before the build started.
- AC4: before/after screenshots of every ask kind in gundam-dark sit in `CR-0W/Research/inbox-fields/`.

# Notes
- The drafts of these fields come with `item_562_every_nest_text_box_uses_the_shared_drafts`. If this item lands first, the drafts go into its components. If not, this item takes over the draft keys.
- Read local/owner-prefs.md and local/prefs/design.md first. Check the theme before any mockup (gundam-dark). Shots go to the vault from the first run.
- Related: item_469 (Inbox ask presentation standard), item_193 (answer AskUserQuestion with option buttons), item_393 (ask viewer rethink), item_309 (Nest design system).
- Request: (none, owner order from the butler on 2026-12-18)
