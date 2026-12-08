"""Local mirror of the configured Confluence spaces: page index and plain text, searchable offline.

Config: local/confluence.yaml (docs/confluence.example.yaml): site, cloud_id, user, spaces, keyring
(default crow-confluence). Token: keyring service `keyring` and the config user.
Mirror: local/state/confluence/index.json (one entry per page), pages/<id>.txt (page text),
sync.json (last attempt, last good sync, error). A failed sync keeps the previous mirror.
"""
import base64
import html.parser
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import UTC, datetime

import crow_lib

GATEWAY = "https://api.atlassian.com/ex/confluence/{cloud_id}/wiki/api/v2"
DEFAULT_KEYRING = "crow-confluence"
STALE_DAYS = 2


def conf(home=None):
    """local/confluence.yaml as a dict, None when missing."""
    import yaml
    try:
        with open(os.path.join(home or crow_lib.data_home(), "local", "confluence.yaml")) as f:
            return yaml.safe_load(f) or {}
    except FileNotFoundError:
        return None


def configured(c):
    """True when the config names a cloud id, a user and at least one space."""
    return bool(c and c.get("cloud_id") and c.get("user") and c.get("spaces"))


def mirror_dir(home=None):
    return crow_lib.machine_dir(home) / "confluence"


def _iso(epoch):
    return datetime.fromtimestamp(epoch, UTC).isoformat(timespec="seconds")


def _read_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def _write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False))
    tmp.replace(path)


def load_index(home=None):
    return _read_json(mirror_dir(home) / "index.json")


def load_sync(home=None):
    return _read_json(mirror_dir(home) / "sync.json")


# ---------- storage format to text ----------

BLOCK = {"p", "div", "br", "h1", "h2", "h3", "h4", "h5", "h6", "li", "tr", "table", "ul", "ol",
         "blockquote", "pre", "hr", "ac:task", "ac:layout-section", "ac:layout-cell"}
SKIP = {"ac:parameter", "style", "script"}


class _Text(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip, self.cell = [], 0, False

    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.skip += 1
        elif tag in BLOCK:
            self.out.append("\n")
            if tag == "li":
                self.out.append("- ")
            elif re.fullmatch(r"h[1-6]", tag):
                self.out.append("#" * int(tag[1]) + " ")
        elif tag in ("td", "th"):
            self.out.append(" | " if self.cell else "")
            self.cell = True
        elif tag == "ri:page":
            title = dict(attrs).get("ri:content-title")
            if title:
                self.out.append(title)

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
        elif tag in BLOCK:
            self.out.append("\n")
            if tag == "tr":
                self.cell = False

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag in BLOCK:
            self.handle_endtag(tag)

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)

    def unknown_decl(self, data):
        if data.startswith("CDATA[") and not self.skip:
            self.out.append(data[6:])


def storage_to_text(storage):
    """Confluence storage format (XHTML with ac: macros) as plain text: one block per line."""
    p = _Text()
    p.feed(storage or "")
    p.close()
    lines = [re.sub(r"[ \t ]+", " ", ln).strip() for ln in "".join(p.out).splitlines()]
    text = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"


# ---------- REST v2 ----------

class Client:
    def __init__(self, c, token, opener=urllib.request.urlopen):
        self.base = GATEWAY.format(cloud_id=c["cloud_id"])
        self.auth = "Basic " + base64.b64encode(f"{c['user']}:{token}".encode()).decode()
        self.opener = opener
        self.links_base = ""

    def get(self, path, params=None):
        url = self.base + path + ("?" + urllib.parse.urlencode(params) if params else "")
        req = urllib.request.Request(url, headers={"Authorization": self.auth, "Accept": "application/json"})
        with self.opener(req, timeout=30) as r:
            return json.load(r)

    def space_id(self, key):
        res = self.get("/spaces", {"keys": key}).get("results") or []
        if not res:
            raise RuntimeError(f"space {key} not found or not readable with this token")
        return res[0]["id"]

    def pages(self, space_id):
        """Every current page of a space, following the cursor of _links.next."""
        params, out = {"limit": 250}, []
        while True:
            body = self.get(f"/spaces/{space_id}/pages", params)
            out += body.get("results") or []
            links = body.get("_links") or {}
            self.links_base = links.get("base") or self.links_base
            nxt = links.get("next")
            if not nxt:
                return out
            cursor = urllib.parse.parse_qs(urllib.parse.urlsplit(nxt).query).get("cursor")
            if not cursor:
                return out
            params = {"limit": 250, "cursor": cursor[0]}

    def body(self, page_id):
        page = self.get(f"/pages/{page_id}", {"body-format": "storage"})
        return ((page.get("body") or {}).get("storage") or {}).get("value") or ""


def _entry(p, key, c, links_base):
    v = p.get("version") or {}
    webui = (p.get("_links") or {}).get("webui") or ""
    site = (c.get("site") or "").rstrip("/")
    base = f"{site}/wiki" if site else (links_base or "").rstrip("/")
    return {"id": str(p["id"]), "space": key, "title": p.get("title") or "", "parent_id":
            str(p["parentId"]) if p.get("parentId") else None, "version": v.get("number"),
            "last_modified": v.get("createdAt") or p.get("createdAt"), "author_id": v.get("authorId") or p.get("authorId"),
            "url": base + webui if webui else "", "status": p.get("status") or "current"}


def ancestors(pages, pid):
    """Titles from the space root down to the parent of pid, within the index."""
    out, seen = [], {pid}
    cur = pages[pid].get("parent_id")
    while cur and cur in pages and cur not in seen:
        seen.add(cur)
        out.append(pages[cur]["title"])
        cur = pages[cur].get("parent_id")
    return out[::-1]


def sync(home=None, full=False, now=None, lookup=crow_lib.secret_lookup, opener=urllib.request.urlopen):
    """Mirror the configured spaces. Returns the new sync.json content plus "configured".
    Only new or changed pages (by version number) get their body fetched, unless full."""
    c = conf(home)
    if not configured(c):
        return {"configured": False}
    now = now or time.time()
    d = mirror_dir(home)
    old = load_index(home).get("pages") or {}
    state = load_sync(home)
    state.update({"last_attempt": _iso(now), "last_attempt_epoch": now})
    keyring = c.get("keyring") or DEFAULT_KEYRING
    try:
        token = lookup(keyring, c.get("user"))
        if not token:
            raise RuntimeError(f"no token in the keyring (service {keyring})")
        cl = Client(c, token, opener)
        pages, texts, spaces = {}, {}, {}
        for key in c["spaces"]:
            sid = cl.space_id(key)
            listed = cl.pages(sid)
            spaces[key] = {"id": sid, "pages": len(listed)}
            for p in listed:
                e = _entry(p, key, c, cl.links_base)
                prev = old.get(e["id"])
                if (full or not prev or prev.get("version") != e["version"]
                        or not (d / "pages" / f"{e['id']}.txt").exists()):
                    texts[e["id"]] = storage_to_text(cl.body(e["id"]))
                pages[e["id"]] = e
        for pid, e in pages.items():
            e["path"] = ancestors(pages, pid)
    except Exception as e:  # noqa: BLE001 - token missing, HTTP error or network down: keep the mirror, say why
        state.update({"error": str(e)[:300], "error_at": _iso(now)})
        _write_json(d / "sync.json", state)
        return {"configured": True, **state}
    (d / "pages").mkdir(parents=True, exist_ok=True)
    for pid, text in texts.items():
        tmp = d / "pages" / f"{pid}.tmp"
        tmp.write_text(text)
        tmp.replace(d / "pages" / f"{pid}.txt")
    dropped = [pid for pid in old if pid not in pages]
    for pid in dropped:
        (d / "pages" / f"{pid}.txt").unlink(missing_ok=True)
    _write_json(d / "index.json", {"synced_at": _iso(now), "spaces": spaces, "pages": pages})
    state = {"last_attempt": _iso(now), "last_attempt_epoch": now, "last_ok": _iso(now), "last_ok_epoch": now,
             "fetched": len(texts), "kept": len(pages) - len(texts), "dropped": len(dropped), "spaces": spaces}
    _write_json(d / "sync.json", state)
    return {"configured": True, **state}


# ---------- search and status ----------

def _snippet(text, terms, width=160):
    low = text.lower()
    hits = [low.find(t) for t in terms if t in low]
    if not hits:
        return ""
    i = min(hits)
    start = max(0, i - width // 3)
    line = re.sub(r"\s+", " ", text[start:start + width]).strip()
    return ("..." if start else "") + line


def search(query, home=None, space=None, since=None, limit=20):
    """Pages whose title holds every term first, then pages whose text does, most hits first."""
    terms = [t for t in query.lower().split() if t]
    if not terms:
        return []
    d = mirror_dir(home)
    hits = []
    for e in (load_index(home).get("pages") or {}).values():
        if space and e.get("space") != space:
            continue
        if since and (e.get("last_modified") or "") < since:
            continue
        try:
            text = (d / "pages" / f"{e['id']}.txt").read_text()
        except OSError:
            text = ""
        title, low = e.get("title", "").lower(), text.lower()
        if all(t in title for t in terms):
            rank = 0
        elif all(t in title or t in low for t in terms):
            rank = 1
        else:
            continue
        count = sum(low.count(t) for t in terms)
        hits.append((rank, -count, e.get("title", ""), {**e, "snippet": _snippet(text, terms)}))
    hits.sort(key=lambda h: h[:3])
    return [h[3] for h in hits[:limit]]


def status(home=None, now=None):
    """Last sync, page counts per space, error, and whether the mirror needs attention."""
    c = conf(home)
    if not configured(c):
        return {"configured": False}
    now = now or time.time()
    s = load_sync(home)
    idx = load_index(home)
    counts = {}
    for e in (idx.get("pages") or {}).values():
        counts[e.get("space")] = counts.get(e.get("space"), 0) + 1
    ok = s.get("last_ok_epoch")
    age = (now - ok) / 86400 if ok else None
    failed = bool(s.get("error"))
    return {"configured": True, "last_ok": s.get("last_ok"), "last_attempt": s.get("last_attempt"),
            "age_days": round(age, 1) if age is not None else None, "pages": counts,
            "error": s.get("error") if failed else None,
            "stale": failed or age is None or age > STALE_DAYS}
