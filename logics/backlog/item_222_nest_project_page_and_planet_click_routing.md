## item_222_nest_project_page_and_planet_click_routing - Nest project page and planet click routing
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-03 17:21:14

# AI Context
- Summary: Clicking a planet opens the one thing that waits (question or running session) when there is exactly one, else a new Project page. On a group planet (Circle) a moon opens its member project, a second click on the planet opens the group page.
- Keywords: nest, hero, planet click, project page, group planet, circle, moons, routing
- Use when: building the Project page or changing what a planet, moon or card click opens.
- Skip when: the Missions board (item_190), Inbox viewers.

# Problem
- Planet clicks open `/missions?project=<first member>` (`hero/Hero.tsx:72`, `:361`, `:428`). Missions is not built, so every click lands on an empty page.
- Group planets (`namesOf`, item_200) open `members[0]`, not the most urgent member, and give no way to pick a member.
- Owner decisions 2026-11-17: direct if one, else project page. Circle: click a member moon to go straight to that project; click the planet again for the group page.

# Scope
- In:
  - Routing rule in one function (`planetTarget`), unit tested:
    - exactly one item waits on the owner for that project: open it (question → its Inbox row open with the answer form, approval → its approval, running session with nothing waiting → Desk on that session);
    - otherwise → `/p/<project>`.
  - Group planet: first click focuses (as today), a member moon is clickable and opens that member with the same rule, a second click on the planet opens `/p/<group>`.
  - Project page `/p/<name>`: header (planet glyph, state, scope), What needs you (rows answerable inline, same components as Inbox), In flight (item_307: Jira tickets in progress, branches with uncommitted or unpushed work, the last ended session; actions resume, start a session on the ticket, open MR or branch), Live (sessions, runs with open-chat), MRs (with CI state), Missions, recent activity; actions: new session, dispatch, open repo session (crow handoff).
  - Added 2026-11-26 (req_073): the owner's unfinished ticket work, started on 2026-11-25 and not finished, showed nowhere in Nest.
  - Group page: one row per member (state, counts), sorted by urgency, plus the merged What needs you list.
  - Hero card `open →`, keyboard Enter and the hero list use the same rule.
  - Added 2026-12-01 (req_075): the page also shows the project roadmap (milestones with progress, Now / Next / Later lanes of requests) and the ranked Ready items, each with Start (item_330). Work projects show Jira sprint and epics, the team roadmap link and Logics slices (item_327). Data from the `portfolio` section (item_326).
  - Added 2026-12-03 (req_080): roadmap lanes and milestone items open the item_370 detail; the header `Open project` link on the Projects board routes here (today it lands on Not found).
  - Mockups come from item_328 (project page layout); build after the overview (item_329).
- Out:
  - New core routes beyond filtering `/api/state/work` by project (add a `project` filter only if the client filter is too slow).
  - Missions board itself (item_190).

# Acceptance criteria
- AC1: Owner approved the Project page and group page boards before the build.
- AC2: With one waiting question on lambda, clicking the lambda planet opens that question; with two, it opens `/p/lambda`.
- AC3: On Circle, clicking a member moon opens that member; the second planet click opens `/p/circle` with one row per member.
- AC4: Every row on the page has an action (open, answer, chat, stop); counts match `/api/state/work`.
- AC5: tsc clean, vitest green, phone and laptop shots on the compare page.

# AC Traceability
- req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits-AC -> This backlog slice. Proof: Owner approved the Project page and group page boards before the build.

# Delivery (2026-12-07)
- `src/data/projectPage.ts`: `planetTarget`, `liveFor`, `mrNeeds`, `pageOf`, `byUrgency`, `readouts`; tests in `projectPage.test.ts`.
- `src/screens/Project.tsx`: `/p/<name>` project page (board S1 Stacked) and group page; Hero planet, moon and card clicks route through `planetTarget`.
- AC1: built from the approved S1 Stacked board (item_328).
- AC2: `planetTarget` tests "opens the one question waiting" and "opens the project page when two wait".
- AC3: moon hit in `Hero.tsx` opens the member by the same rule; a group planet opens `/p/<group>`; live `/p/circle` lists its 4 members, each with Open or Answer.
- AC4: every row carries an action (Answer, Review, Open, Start, MR). Live and needs come from `/api/state/work` rows: on 2026-12-07 lambda showed 2 MRs waiting and cr-0w 1 live session and 1 question, as in the feed.
- AC5: tsc clean, vitest 618 green, scroll audit clean. Compare page: vault `Research/nest-projects/item222/compare.html`.
- Deviations from the board:
  - Needs rows link to the Inbox row instead of answering inline.
  - No sprint data exists, so the MRs-open cell takes the sprint cell.
  - Jira and team roadmap links left out: the portfolio section carries no URL.
  - Recent activity is the 30-day commit sparkline.
  - Desk takes `?new=run|session&project=` to open the form prefilled.
- Live matching goes through the work feed: dispatch reports the hub session as "crow (hub)", the feed files it under cr-0w.

# Fold into the Projects board (2026-12-07, owner pick: option B Now block)
- The project page lives in the Projects board at `/projects?p=<name>`; `/p/<name>` and `/projects/<name>` redirect there and keep their query.
- `src/screens/ProjectNow.tsx` replaces `Project.tsx`: What needs you and Live side by side above Work items, chips In flight / MRs / Missions that expand in place, group page via `GroupDetail`.
- Header actions New session, Dispatch and Repo session replace Open project.
- Planet clicks and `/projects?p=circle` land in the board. Readouts, gantt and the Start list were dropped: the board already shows them.
- Earlier `/p/` mentions above describe the first delivery.

# Dependencies
- item_204 work feed (done). Moon hit-testing from item_221 placement.
- item_307 in-flight data for the In flight section.
- item_326 portfolio data, item_328 approved board, item_330 start sheet.

# Links
- Request: req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits.
- Request: req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included.
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start.
- Request: req_080_manage_the_work_queue_from_the_nest_projects_board.

# Priority
- Priority: High
- Rationale: Every planet click today lands on an empty page.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
