## item_398_personal_page_and_domain_cloudflare_registrar_and_pages_dev_preferred - Personal page and domain (Cloudflare Registrar and Pages, .dev preferred)
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 10%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:48

# AI Context
- Summary: Personal page on one domain with tailnet-only subdomains for homelab and crow deck.
- Keywords: personal, page, domain, cloudflare, registrar, pages, dev, preferred
- Use when: When the owner wants to start the personal page.
- Skip when: Before the domain is bought.

# Problem
- No personal page or domain yet. Proposed: Cloudflare Registrar and DNS + Cloudflare Pages, one domain (.dev preferred if free), tailnet-only subdomains with a wildcard cert via DNS-01.

# Scope
- In:
  - Owner buys the domain (owner action).
  - Build the page in the Nicolas-Rigaudy repo, deploy to Cloudflare Pages.
  - DNS for tailnet-only subdomains (homelab, later crow deck) with a DNS-01 wildcard cert.
- Out:
  - Homelab server setup itself (homelab repo).

# Acceptance criteria
- AC1: Domain bought and on Cloudflare DNS.
- AC2: Page live on the domain from the repo.
- AC3: One tailnet-only subdomain resolves with a valid cert.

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
- Created 2026-12-08 from the open-threads cleanup.
- 2026-12-15 background run: the setup runbook `runbooks/personal-domain.md` (domain, Pages, tailnet-only subdomain with a DNS-01 wildcard cert, proof command per AC) is on branch `item-398-personal-domain-runbook`, commit a2375c8, not on main yet. The hub lands it.
- Skipped, owner only: AC1 (buy the domain), AC2 (Cloudflare Pages project and custom domain, needs the domain and a public repo push), AC3 (DNS record, zone API token, cert on the homelab host). Each step is in the runbook.
- Skipped: the page itself in the profile repo. It is a visual design (mockup options first) and the repo is outside this run's write roots.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:46:47.580359+00:00 | cdx | d939c72fcea84e40a18ad995ffbfccf8 | autopilot-item_398_personal_page_and_domain_cloudflare_registrar_and_pages_dev_preferred | succeeded |  |  |
- 2026-12-16 roadmap driver: back to Ready, runbook landed on main (runbooks/personal-domain.md); the domain purchase and Pages setup are the owner's. Parked.
