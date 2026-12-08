"""crow-confluence: paging, incremental fetch, deleted pages, storage to text, search, errors kept (item_389)."""
import io
import json
import sys
import urllib.parse

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_confluence  # noqa: E402

CONF = """site: https://x.example.net
cloud_id: c1
user: me@x
spaces: [AAA]
"""


def _home(tmp_path, conf=CONF):
    (tmp_path / "local").mkdir()
    if conf is not None:
        (tmp_path / "local" / "confluence.yaml").write_text(conf)
    return str(tmp_path)


def _page(pid, title, version=1, parent=None, when="2026-12-01T10:00:00.000Z"):
    return {"id": pid, "title": title, "status": "current", "parentId": parent, "spaceId": "S1",
            "version": {"number": version, "createdAt": when, "authorId": "u1"},
            "_links": {"webui": f"/spaces/AAA/pages/{pid}"}}


class Fake:
    """Answers the v2 endpoints from a page list split in pages of `per`; records every URL."""

    def __init__(self, pages, bodies, per=2):
        self.pages, self.bodies, self.per, self.urls = pages, bodies, per, []

    def __call__(self, req, timeout):
        self.urls.append(req.full_url)
        u = urllib.parse.urlsplit(req.full_url)
        q = dict(urllib.parse.parse_qsl(u.query))
        assert "/ex/confluence/c1/wiki/api/v2/" in u.path and req.get_header("Authorization").startswith("Basic ")
        path = u.path.split("/wiki/api/v2", 1)[1]
        if path == "/spaces":
            return self._json({"results": [{"id": "S1", "key": q["keys"]}] if q["keys"] == "AAA" else []})
        if path == "/spaces/S1/pages":
            start = int(q.get("cursor", "0"))
            body = {"results": self.pages[start:start + self.per], "_links": {"base": "https://x.example.net/wiki"}}
            if start + self.per < len(self.pages):
                body["_links"]["next"] = f"/wiki/api/v2/spaces/S1/pages?limit=250&cursor={start + self.per}"
            return self._json(body)
        if path.startswith("/pages/"):
            pid = path.rsplit("/", 1)[1]
            assert q["body-format"] == "storage"
            return self._json({"id": pid, "body": {"storage": {"value": self.bodies[pid]}}})
        raise AssertionError(path)

    @staticmethod
    def _json(d):
        return io.BytesIO(json.dumps(d).encode())

    def body_calls(self):
        return [u for u in self.urls if "/pages/" in u and "/spaces/" not in u]


def _sync(home, fake, now=1000.0, **kw):
    return crow_confluence.sync(home, now=now, lookup=lambda s, u: "tok", opener=fake, **kw)


PAGES = [_page("1", "Home"), _page("2", "Architecture", parent="1"),
         _page("3", "Deploy guide", parent="2", when="2026-11-01T00:00:00.000Z")]
BODIES = {"1": "<p>Welcome</p>", "2": "<p>Services and queues</p>",
          "3": "<h2>Steps</h2><ul><li>build</li><li>deploy to staging</li></ul>"}


def test_storage_to_text_keeps_blocks_tables_code_and_drops_macro_params():
    s = ('<h1>Title</h1><p>One&nbsp;<strong>bold</strong> &amp; more</p>'
         '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>'
         '<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">py</ac:parameter>'
         '<ac:plain-text-body><![CDATA[print("hi")]]></ac:plain-text-body></ac:structured-macro>'
         '<p><ac:link><ri:page ri:content-title="Other page"/></ac:link></p><ul><li>x</li></ul>')
    t = crow_confluence.storage_to_text(s)
    assert "# Title" in t and "One bold & more" in t
    assert "A | B" in t and "1 | 2" in t
    assert 'print("hi")' in t and "language" not in t and "py\n" not in t
    assert "Other page" in t and "- x" in t
    assert "\n\n\n" not in t


def test_sync_pages_through_cursor_and_writes_index_and_text(tmp_path):
    home, fake = _home(tmp_path), Fake(PAGES, BODIES)
    out = _sync(home, fake)
    assert out["fetched"] == 3 and out["dropped"] == 0 and "error" not in out
    listing = [u for u in fake.urls if "/spaces/S1/pages" in u]
    assert len(listing) == 2 and "cursor=2" in listing[1] and "limit=250" in listing[0]
    idx = crow_confluence.load_index(home)
    e = idx["pages"]["3"]
    assert e["path"] == ["Home", "Architecture"] and e["version"] == 1 and e["space"] == "AAA"
    assert e["url"] == "https://x.example.net/wiki/spaces/AAA/pages/3" and e["author_id"] == "u1"
    assert e["last_modified"].startswith("2026-11-01")
    text = (crow_confluence.mirror_dir(home) / "pages" / "3.txt").read_text()
    assert "- deploy to staging" in text


def test_second_sync_fetches_no_body_when_versions_match(tmp_path):
    home = _home(tmp_path)
    _sync(home, Fake(PAGES, BODIES))
    fake = Fake(PAGES, BODIES)
    out = _sync(home, fake, now=2000.0)
    assert fake.body_calls() == [] and out["fetched"] == 0 and out["kept"] == 3
    changed = [PAGES[0], _page("2", "Architecture", version=2, parent="1"), PAGES[2]]
    fake = Fake(changed, {**BODIES, "2": "<p>New text</p>"})
    _sync(home, fake, now=3000.0)
    assert [u.split("?")[0].rsplit("/", 1)[1] for u in fake.body_calls()] == ["2"]
    assert "New text" in (crow_confluence.mirror_dir(home) / "pages" / "2.txt").read_text()
    fake = Fake(changed, BODIES)
    _sync(home, fake, now=4000.0, full=True)
    assert len(fake.body_calls()) == 3


def test_deleted_page_leaves_index_and_text(tmp_path):
    home = _home(tmp_path)
    _sync(home, Fake(PAGES, BODIES))
    out = _sync(home, Fake(PAGES[:2], BODIES), now=2000.0)
    assert out["dropped"] == 1
    assert "3" not in crow_confluence.load_index(home)["pages"]
    assert not (crow_confluence.mirror_dir(home) / "pages" / "3.txt").exists()


def test_error_keeps_previous_mirror_and_status_names_it(tmp_path):
    home = _home(tmp_path)
    _sync(home, Fake(PAGES, BODIES))
    before = crow_confluence.load_index(home)

    def boom(req, timeout):
        raise OSError("HTTP Error 401: Unauthorized")
    out = crow_confluence.sync(home, now=2000.0, lookup=lambda s, u: "tok", opener=boom)
    assert "401" in out["error"]
    assert crow_confluence.load_index(home) == before
    st = crow_confluence.status(home, now=2000.0)
    assert "401" in st["error"] and st["stale"] and st["pages"] == {"AAA": 3}
    out = crow_confluence.sync(home, now=2001.0, lookup=lambda s, u: "", opener=boom)
    assert "no token" in out["error"] and crow_confluence.load_index(home) == before
    _sync(home, Fake(PAGES, BODIES), now=3000.0)
    st = crow_confluence.status(home, now=3000.0)
    assert st["error"] is None and not st["stale"]


def test_unknown_space_is_an_error(tmp_path):
    home = _home(tmp_path, CONF.replace("[AAA]", "[ZZZ]"))
    out = _sync(home, Fake(PAGES, BODIES))
    assert "ZZZ not found" in out["error"]


def test_stale_after_two_days(tmp_path):
    home = _home(tmp_path)
    _sync(home, Fake(PAGES, BODIES), now=1000.0)
    assert not crow_confluence.status(home, now=1000.0 + 86400)["stale"]
    st = crow_confluence.status(home, now=1000.0 + 3 * 86400)
    assert st["stale"] and st["age_days"] == 3.0


def test_not_configured_says_so(tmp_path):
    assert crow_confluence.sync(_home(tmp_path, None)) == {"configured": False}
    assert crow_confluence.status(str(tmp_path)) == {"configured": False}
    empty = tmp_path / "e"
    empty.mkdir()
    assert crow_confluence.status(_home(empty, "site: ''\ncloud_id: ''\nuser: ''\nspaces: []\n")) == {"configured": False}


def test_search_title_first_then_text_with_filters(tmp_path):
    home = _home(tmp_path)
    _sync(home, Fake(PAGES, BODIES))
    hits = crow_confluence.search("deploy", home)
    assert [h["id"] for h in hits] == ["3"] and "deploy" in hits[0]["snippet"]
    pages = PAGES + [_page("4", "Runbook", parent="1")]
    _sync(home, Fake(pages, {**BODIES, "4": "<p>deploy deploy deploy guide</p>"}), now=2000.0)
    hits = crow_confluence.search("deploy guide", home)
    assert [h["id"] for h in hits] == ["3", "4"]
    assert hits[1]["path"] == ["Home"] and hits[1]["url"].endswith("/pages/4")
    assert [h["id"] for h in crow_confluence.search("DEPLOY", home, since="2026-11-15")] == ["4"]
    assert crow_confluence.search("deploy", home, space="BBB") == []
    assert crow_confluence.search("nothing-here", home) == []


def test_checks_row_when_sync_failed_or_old(tmp_path):
    import datetime as dt

    import crow_checks
    home = _home(tmp_path)
    t0 = dt.datetime(2026, 12, 8, 9, 0)
    snap = {"today": t0.date(), "confluence": crow_checks.confluence_of(home, t0)}
    assert crow_checks.rule_confluence(snap, {})[0]["why"] == "never synced"
    _sync(home, Fake(PAGES, BODIES), now=t0.timestamp())
    snap["confluence"] = crow_checks.confluence_of(home, t0 + dt.timedelta(days=1))
    assert crow_checks.rule_confluence(snap, {}) == []
    snap["confluence"] = crow_checks.confluence_of(home, t0 + dt.timedelta(days=3))
    assert crow_checks.rule_confluence(snap, {})[0]["why"] == "last sync 3d ago"
    crow_confluence.sync(home, now=t0.timestamp() + 60, lookup=lambda s, u: "", opener=None)
    snap["confluence"] = crow_checks.confluence_of(home, t0)
    row = crow_checks.rule_confluence(snap, {})[0]
    assert row["why"].startswith("last sync failed: no token") and row["action"] == "run bin/crow-confluence sync"
    bare = tmp_path / "bare"
    bare.mkdir()
    assert crow_checks.confluence_of(_home(bare, None), t0) is None
    assert crow_checks.rule_confluence({"today": t0.date()}, {}) == []


def test_cli_hint_search_and_status(hub):
    from conftest import run
    home = str(hub[0])
    out = run(hub, "crow-confluence", "status")
    assert out.returncode == 0 and "not configured" in out.stdout
    (hub[0] / "local" / "confluence.yaml").write_text(CONF)
    _sync(home, Fake(PAGES, BODIES))
    out = run(hub, "crow-confluence", "search", "deploy")
    assert out.returncode == 0 and "3  [AAA] Deploy guide" in out.stdout
    assert "Home / Architecture | 2026-11-01" in out.stdout
    out = run(hub, "crow-confluence", "search", "deploy", "--json")
    assert json.loads(out.stdout)[0]["title"] == "Deploy guide"
    out = run(hub, "crow-confluence", "status")
    assert out.returncode == 0 and "AAA: 3 pages" in out.stdout
