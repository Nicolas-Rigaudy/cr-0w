## item_396_nest_app_logo_replace_the_old_icon - Nest app logo: replace the old icon
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:48

# AI Context
- Summary: Nest still shows the old app icon after the CR-0W rename; give it the new logo.
- Keywords: nest, app, logo, replace, old, icon
- Use when: Next Nest polish session.
- Skip when: Droid art passes (paused 09/11).

# Problem
- The installed Nest PWA (phone and desktop) keeps the old logo. The name CR-0W is right after reinstall.

# Scope
- In:
  - Pick a logo from existing CR-0W visuals (owner picks via an Inbox board, one board per option).
  - Replace the PWA manifest icons (all sizes, maskable) and favicon.
  - Reinstall on the phone and check the home-screen icon.
- Out:
  - New droid art or a new design pass.

# Acceptance criteria
- AC1: Owner picked one logo from boards.
- AC2: Manifest icons and favicon replaced; build live on the tailnet URL.
- AC3: Phone home-screen icon shows the new logo after reinstall.

# AC Traceability
- AC1 -> owner check. Proof: (pending)
- AC2 -> owner check. Proof: (pending)
- AC3 -> owner check. Proof: (pending)

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Set aside 2026-12-15 (day run): the owner had to pick the logo from Inbox boards first (AC1).
- Created 2026-12-08 from the open-threads cleanup.
- Owner pick 2026-12-15 (ask 20261215-153911-2288c5, AC1 done): the V mark. Gundam header chevron alone, `--mark` #b99cf2 on #0d0d0f, polygon `0 0, 50% 60%, 100% 0, 100% 20%, 50% 100%, 0 20%` (gundam.css:268). Board: vault `CR-0W/Research/app-logo/logo-B.png`. Ready for a run: render icon-192/512, maskable (safe zone) and favicon from that polygon, build live; AC3 needs the owner's phone.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
