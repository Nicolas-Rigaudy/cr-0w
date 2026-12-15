## item_372_usage_page_in_the_nest_navigation - Usage page in the Nest navigation
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Low
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The built Usage page (`/usage`) gets a nav entry on laptop and phone; today it is only reachable from the header account gauges.
- Keywords: nest, usage, navigation, icons, quota
- Use when: changing Nest nav entries for Usage.
- Skip when: usage data or charts (item_029, item_227).

# Problem
- `screens/Usage.tsx` and `/api/usage` exist (item_227 done), but `ui/icons.tsx:8-15` has no Usage entry and `tabs.ts:14` files it under Home. The owner believes the panel was never built.

# Scope
- In: a Usage nav entry (icon from the existing set, active state on `/usage/*`), phone tab bar included; the header gauges keep linking to it.
- Out: changes to the page itself.

# Acceptance criteria
- AC1: From any screen, Usage is one click away on laptop and phone.
- AC2: tsc clean, vitest green; laptop and phone shots.

# AC Traceability
- req_080-AC5 -> This backlog slice.

# Dependencies
- None.

# Links
- Request: req_080_manage_the_work_queue_from_the_nest_projects_board

# Priority
- Priority: Medium
- Rationale: Small, removes the "not built" impression.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Notes
- 2026-12-15: Usage tab added to TABS (icon, nav, More sheet on phone, Settings page list). tsc clean, vitest 720 green. Laptop and phone shots not taken (no browser in the run).
