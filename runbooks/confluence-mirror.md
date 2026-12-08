# Confluence mirror

`bin/crow-confluence` keeps a local copy of the configured Confluence spaces: page index and plain text.
Sessions and background runs search it with no network and no MCP. Editing pages stays with the Atlassian MCP.

## Set up
1. Copy `docs/confluence.example.yaml` to `local/confluence.yaml`; fill `site`, `cloud_id`, `user`, `spaces`.
2. Store the scoped token: [service-tokens](service-tokens.md#confluence-crow-confluence).
3. First sync: `bin/crow-confluence sync`. Check: `bin/crow-confluence status`.
4. Daily timer: `bin/crow-confluence install-timer` (crow-routine `confluence`, 07:30, retries 30m and 60m). Check with `crow schedule list`.

## Use
- `crow-confluence search <words> [--space KEY] [--since YYYY-MM-DD] [--json]`: pages whose title holds every word first, then pages whose text does (most hits first). Each hit: id, space, title, path, last modified, URL, snippet.
- `crow-confluence status [--json]`: last good sync, age, pages per space, error.
- `crow-confluence sync --full`: refetch every body (after a change to the text conversion).
- Runs read the files directly: `local/state/confluence/index.json` (`pages` keyed by id: space, title, parent_id, path, version, last_modified, author_id, url, status) and `pages/<id>.txt`.

## How a sync works
- REST v2 on the API gateway, Basic auth `user:token`. Per space: `/spaces?keys=KEY` for the id, then `/spaces/<id>/pages?limit=250`, following the cursor of `_links.next`.
- A page body (`/pages/<id>?body-format=storage`) is fetched only when the page is new, its `version.number` changed, or its text file is missing. Storage XHTML is turned into text: one block per line, `#` headings, `- ` list items, `|` table cells, code blocks kept, macro parameters dropped.
- Pages gone from the listing are removed from the index and their text deleted.
- Any error (no token, 401, unknown space, network) keeps the previous index and texts and records it in `sync.json`; the command exits 1, so crow-routine retries.

## In the brief
`crow-checks` adds a row "Confluence mirror" when the last sync failed, never ran, or is older than 2 days. The brief lists it under "Needs you"; dismiss or snooze it like any check row. No row while `local/confluence.yaml` has no spaces.
