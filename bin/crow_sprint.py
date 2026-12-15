"""Open sprint tickets of the owner from Jira, cached for the core (item_247).

Config: local/jira.yaml (docs/jira.example.yaml). Token: keyring service `keyring` (default
crow-jira) and the config user. Cache: local/state/sprint/mine.json, refreshed when older than
`ttl` seconds (default 3600). A failed fetch keeps the last tickets and names the error.
"""
import base64
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import UTC, datetime

import crow_lib

JQL = "sprint in openSprints() AND assignee = currentUser() AND statusCategory != Done ORDER BY rank"
FIELDS = "summary,status,labels,issuetype,priority"


def conf(home=None):
    """local/jira.yaml as a dict, None when missing."""
    import yaml
    try:
        with open(os.path.join(home or crow_lib.data_home(), "local", "jira.yaml")) as f:
            return yaml.safe_load(f) or {}
    except FileNotFoundError:
        return None


def cache_path(home=None):
    return crow_lib.machine_dir(home) / "sprint" / "mine.json"


def project_of(issue, rules, default):
    """First rule whose match names one of the labels or a [TAG] of the summary."""
    tags = {t.lower() for t in re.findall(r"\[([^\]]+)\]", issue["summary"])}
    labels = {x.lower() for x in issue.get("labels") or []}
    for r in rules or []:
        names = {str(m).lower() for m in (r.get("match") or [])}
        if names & (labels | tags):
            return r.get("project") or default
    return default


def row(i, c):
    f = i["fields"]
    st = f.get("status") or {}
    it = {"key": i["key"], "summary": f.get("summary") or "", "status": st.get("name") or "",
          "category": (st.get("statusCategory") or {}).get("key") or "", "labels": f.get("labels") or [],
          "type": (f.get("issuetype") or {}).get("name") or "", "priority": (f.get("priority") or {}).get("name") or ""}
    if "assignee" in f:
        it["assignee"] = (f.get("assignee") or {}).get("displayName") or ""
    for k in ("resolutiondate", "updated"):
        if f.get(k):
            it[k] = f[k][:10]
    it["project"] = project_of(it, c.get("projects"), c.get("default_project") or "")
    if c.get("site"):
        it["url"] = f"{c['site'].rstrip('/')}/browse/{i['key']}"
    return it


def fetch(c, token, opener=urllib.request.urlopen, jql=None, fields=FIELDS, limit=None):
    """Tickets of the config JQL (or jql), in Jira order, minus the skip_status ones. Read only (GET search)."""
    auth = "Basic " + base64.b64encode(f"{c['user']}:{token}".encode()).decode()
    base = f"https://api.atlassian.com/ex/jira/{c['cloud_id']}/rest/api/3/search/jql"
    out, nxt = [], None
    while True:
        p = {"jql": jql or c.get("jql") or JQL, "maxResults": 100, "fields": fields}
        if nxt:
            p["nextPageToken"] = nxt
        req = urllib.request.Request(f"{base}?{urllib.parse.urlencode(p)}",
                                     headers={"Authorization": auth, "Accept": "application/json"})
        with opener(req, timeout=20) as r:
            body = json.load(r)
        out += body.get("issues") or []
        nxt = body.get("nextPageToken")
        if not nxt or body.get("isLast") or (limit and len(out) >= limit):
            break
    if jql:
        return [row(i, c) for i in out][:limit]
    skip = set(c.get("skip_status") or [])
    return [t for t in (row(i, c) for i in out) if t["status"] not in skip]


def search(jql, home=None, limit=100, lookup=crow_lib.secret_lookup, fetcher=fetch):
    """Tickets of any JQL with their assignee, uncached: {"tickets": [...]} or {"error": ...}.
    Lets a sandboxed run (crow-gather weekly) read the team's tickets without the token."""
    c = conf(home)
    if c is None:
        return {"error": "not configured (local/jira.yaml)"}
    token = lookup(c.get("keyring") or "crow-jira", c.get("user"))
    if not token:
        return {"error": f"no token in the keyring (service {c.get('keyring') or 'crow-jira'})"}
    try:
        return {"tickets": fetcher(c, token, jql=jql, fields=FIELDS + ",assignee,resolutiondate,updated", limit=limit)}
    except Exception as e:  # noqa: BLE001 - Jira down or refused: say why
        return {"error": str(e)[:200]}


def tickets(home=None, refresh=False, now=None, lookup=crow_lib.secret_lookup, fetcher=fetch):
    """{"configured", "fetched_at", "tickets", "error"?}. Not configured: no tickets, no error."""
    c = conf(home)
    if c is None:
        return {"configured": False, "tickets": []}
    path = cache_path(home)
    now = now or time.time()
    try:
        cached = json.loads(path.read_text())
    except (OSError, ValueError):
        cached = {}
    fresh = "fetched_epoch" in cached and cached["fetched_epoch"] + int(c.get("ttl") or 3600) > now and not cached.get("error")
    if fresh and not refresh:
        return {"configured": True, **{k: cached[k] for k in ("fetched_at", "tickets") if k in cached}}
    token = lookup(c.get("keyring") or "crow-jira", c.get("user"))
    try:
        if not token:
            raise RuntimeError(f"no token in the keyring (service {c.get('keyring') or 'crow-jira'})")
        out = {"fetched_at": datetime.fromtimestamp(now, UTC).isoformat(timespec="seconds"),
               "fetched_epoch": now, "tickets": fetcher(c, token)}
    except Exception as e:  # noqa: BLE001 - Jira down or refused: keep the last tickets, say why
        out = {**{k: cached[k] for k in ("fetched_at", "fetched_epoch", "tickets") if k in cached},
               "error": str(e)[:200]}
        out.setdefault("tickets", [])
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(out))
    tmp.replace(path)
    out.pop("fetched_epoch", None)
    return {"configured": True, **out}
