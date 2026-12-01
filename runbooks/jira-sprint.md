# Jira sprint tickets

`bin/crow-sprint` reads the owner's open sprint tickets from Jira and caches them for an hour.
`bin/crow-ready` shows them in place of the Logics items of work-scope projects.

## Set up
1. Copy `docs/jira.example.yaml` to `local/jira.yaml` and fill `cloud_id`, `site`, `user`.
   The cloud id is in `https://<site>/_edge/tenant_info`.
2. Store a scoped API token (read:jira-work, read:jira-user) in the keyring from your own terminal:
   `secret-tool store --label "crow jira" service crow-jira user <user>`.
3. Check: `bin/crow-sprint list --refresh`.

## Use
- `crow-sprint json` returns `{configured, fetched_at, tickets, error?}`. Each ticket has
  key, summary, status, category, labels, type, priority, project and url.
- `--refresh` skips the cache (`local/state/sprint/mine.json`, `ttl` seconds).
- A failed fetch keeps the last tickets and names the error. crow-ready reports it as `skipped.jira`.

## Project mapping
`projects` rules run in order. The first rule whose `match` names a ticket label or a `[TAG]`
of its summary sets the project. Otherwise `default_project`. Statuses in `skip_status` are left out
(work that waits on someone else).

## In flight
`bin/crow-registry` joins the same cache to each project's checkouts (`in_flight`, see bin/crow_inflight.py).
The branch's ticket key (`ticket_pattern`, default `[A-Z][A-Z0-9]+-\d+`) links a checkout to its ticket.
