"""crow-sprint: open sprint tickets from Jira, cached, mapped to projects (item_247)."""
import io
import json
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_sprint  # noqa: E402

CONF = """cloud_id: c1
site: https://x.atlassian.net/
user: me@x
ttl: 3600
skip_status: [Shipped]
projects:
  - {match: [Backend, BACK], project: api}
  - {match: [Driver], project: mobile}
default_project: notes
"""


def _issue(key, summary, status="To Do", labels=()):
    return {"key": key, "fields": {"summary": summary, "labels": list(labels),
                                   "status": {"name": status, "statusCategory": {"key": "new"}}}}


def _home(tmp_path, conf=CONF):
    (tmp_path / "local").mkdir()
    if conf is not None:
        (tmp_path / "local" / "jira.yaml").write_text(conf)
    return str(tmp_path)


def test_project_from_label_or_summary_tag_first_rule_wins():
    rules = [{"match": ["Backend", "BACK"], "project": "api"}, {"match": ["Driver"], "project": "mobile"}]
    assert crow_sprint.project_of({"summary": "[back] x", "labels": []}, rules, "d") == "api"
    assert crow_sprint.project_of({"summary": "x", "labels": ["Driver", "Backend"]}, rules, "d") == "api"
    assert crow_sprint.project_of({"summary": "[OPS] x", "labels": ["driver"]}, rules, "d") == "mobile"
    assert crow_sprint.project_of({"summary": "[OPS] x", "labels": []}, rules, "d") == "d"


def test_fetch_pages_maps_and_skips_statuses():
    pages = [{"issues": [_issue("CD-1", "[BACK] a")], "nextPageToken": "t2"},
             {"issues": [_issue("CD-2", "b", "Shipped"), _issue("CD-3", "c", labels=["Driver"])], "isLast": True}]
    seen = []

    def opener(req, timeout):
        seen.append(req)
        return io.BytesIO(json.dumps(pages[len(seen) - 1]).encode())
    import yaml
    out = crow_sprint.fetch(yaml.safe_load(CONF), "tok", opener=opener)
    assert [(t["key"], t["project"]) for t in out] == [("CD-1", "api"), ("CD-3", "mobile")]
    assert out[0]["url"] == "https://x.atlassian.net/browse/CD-1"
    assert "nextPageToken=t2" in seen[1].full_url and "/ex/jira/c1/" in seen[0].full_url
    assert seen[0].get_header("Authorization").startswith("Basic ")


def test_not_configured_has_no_tickets_and_no_error(tmp_path):
    assert crow_sprint.tickets(_home(tmp_path, None)) == {"configured": False, "tickets": []}


def test_cache_is_reused_within_ttl_then_refreshed(tmp_path):
    home, calls = _home(tmp_path), []

    def fetcher(c, token):
        calls.append(token)
        return [{"key": f"CD-{len(calls)}"}]
    kw = {"lookup": lambda s, u: "tok", "fetcher": fetcher}
    a = crow_sprint.tickets(home, now=1000, **kw)
    b = crow_sprint.tickets(home, now=2000, **kw)
    c = crow_sprint.tickets(home, now=5000, **kw)
    assert a["tickets"] == b["tickets"] == [{"key": "CD-1"}]
    assert c["tickets"] == [{"key": "CD-2"}] and len(calls) == 2
    assert "fetched_epoch" not in a


def test_failure_keeps_last_tickets_and_names_the_error(tmp_path):
    home = _home(tmp_path)
    crow_sprint.tickets(home, now=1000, lookup=lambda s, u: "tok", fetcher=lambda c, t: [{"key": "CD-1"}])

    def boom(c, t):
        raise OSError("HTTP 401")
    out = crow_sprint.tickets(home, now=9000, lookup=lambda s, u: "tok", fetcher=boom)
    assert out["tickets"] == [{"key": "CD-1"}] and "401" in out["error"]
    again = crow_sprint.tickets(home, now=9001, lookup=lambda s, u: "", fetcher=boom)
    assert "no token" in again["error"] and again["tickets"] == [{"key": "CD-1"}]


def test_search_reads_any_jql_with_the_assignee_and_says_why_it_failed(tmp_path):
    home = tmp_path
    (home / "local").mkdir()
    (home / "local" / "jira.yaml").write_text("cloud_id: c1\nuser: me@x\n")
    seen = {}

    def fetcher(c, token, jql=None, fields=None, limit=None):
        seen.update(jql=jql, fields=fields, token=token)
        return [crow_sprint.row({"key": "CD-9", "fields": {"summary": "s", "assignee": {"displayName": "Ana"},
                                                             "resolutiondate": "2026-12-10T09:00:00.000+0100"}}, c)]

    out = crow_sprint.search("project = CD", str(home), lookup=lambda s, u: "tok", fetcher=fetcher)
    assert out["tickets"][0]["assignee"] == "Ana" and out["tickets"][0]["resolutiondate"] == "2026-12-10"
    assert seen["jql"] == "project = CD" and "assignee" in seen["fields"] and seen["token"] == "tok"
    assert "no token" in crow_sprint.search("x", str(home), lookup=lambda s, u: "", fetcher=fetcher)["error"]

    def boom(*a, **k):
        raise OSError("401")
    assert crow_sprint.search("x", str(home), lookup=lambda s, u: "tok", fetcher=boom) == {"error": "401"}
    assert "not configured" in crow_sprint.search("x", str(tmp_path / "none"))["error"]
