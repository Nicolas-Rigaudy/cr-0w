"""crow-portfolio (item_326): health, milestone progress, lanes, ready ranking and owner pins."""
import datetime as dt
import json

import pytest
from conftest import BIN, run
from test_script_contract import env, module, out_of, registered  # noqa: F401

NOW = dt.datetime(2026, 1, 10, 9, tzinfo=dt.UTC)

ROADMAP = """# Roadmap
> Date: 2026-01-01

# Milestones

## 1 - First (Now)
- Exit signal: req_001 done.
- Target: 2026-03-01
- Requests: `req_001_first`, then `item_009_loose`.

## 2 - Second (Next)
- Exit signal: req_002 done.
- Requests: `req_002_second`.

## 3 - Third (Later)
- Exit signal: none.
- Requests: `req_003_third`.
"""


def doc(root, kind, slug, body=""):
    f = root / "logics" / kind / f"{slug}.md"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(f"## {slug}\n{body}")
    return f


@pytest.fixture
def pf():
    return module("crow_portfolio", BIN / "crow-portfolio")


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "proj"
    doc(root, "roadmap", "road_001_x", ROADMAP.split("\n", 1)[1])
    (root / "logics" / "roadmap" / "road_001_x.md").write_text(ROADMAP)
    doc(root, "request", "req_001_first", "# Execution order\n1. `item_003_c`\n2. `item_001_a`\n\n# Backlog\n- `item_002_b`\n")
    doc(root, "request", "req_002_second", "# Backlog\n- `item_004_d`\n")
    doc(root, "request", "req_003_third", "# Backlog\n- `item_005_e`\n")
    for s in ("item_001_a", "item_002_b", "item_003_c", "item_004_d", "item_005_e", "item_006_f", "item_009_loose"):
        doc(root, "backlog", s)
    return root


def entries(**status):
    return [{"ref": r, "title": r, "status": s, "path": f"logics/backlog/{r}.md", "progress": "0%"} for r, s in status.items()]


def lister(items, tasks=()):
    def f(root, kind):
        if kind == "backlog":
            return items
        if kind == "task":
            return list(tasks)
        return [{"ref": r, "title": r.split("_", 2)[2]} for r in ("req_001_first", "req_002_second", "req_003_third")]
    return f


def project(root, **kw):
    return {"name": "proj", "short": "proj", "path": str(root), "status": "active", "release": {},
            "road": {"done": 1, "total": 3, "start": "2026-01-01", "target": "2026-03-01",
                     "doc": str(root / "logics" / "roadmap" / "road_001_x.md")},
            "git": {}, "work": {"2026-01-09": 2}, "in_flight": [], **kw}


def build(pf, root, items, tasks=(), **kw):
    return pf.build(NOW, reg={"state_dir": "s", "projects": [project(root, **kw)]}, lister=lister(items, tasks), mrs=[])


def test_items_list_every_open_backlog_item_and_task_ready_first(pf, repo):
    doc(repo, "tasks", "task_001_t", "# Links\n- Request: `req_002_second`\n")
    doc(repo, "tasks", "task_002_u")
    tasks = [{"ref": "task_001_t", "title": "t", "status": "In progress", "path": "logics/tasks/task_001_t.md",
              "progress": "40%"},
             {"ref": "task_002_u", "title": "u", "status": "Ready", "path": "logics/tasks/task_002_u.md", "progress": "0%"}]
    items = entries(item_006_f="Draft", item_002_b="Ready", item_004_d="Blocked", item_001_a="Ready",
                    item_005_e="Done", item_003_c="In progress")
    c = build(pf, repo, items, tasks)["projects"][0]
    refs = [r["ref"] for r in c["items"]]
    # the Ready prefix equals ready[], then Ready tasks, then the rest by roadmap rank
    assert refs[:2] == [r["ref"] for r in c["ready"]] == ["item_001_a", "item_002_b"]
    assert refs == ["item_001_a", "item_002_b", "task_002_u", "item_003_c", "item_004_d", "task_001_t", "item_006_f"]
    assert [r["rank"] for r in c["items"]] == list(range(1, 8))
    t = next(r for r in c["items"] if r["ref"] == "task_001_t")
    assert (t["kind"], t["status"], t["progress"], t["request"], t["lane"]) == ("task", "In progress", "40%", "req_002", "next")
    a = c["items"][0]
    assert (a["kind"], a["request"], a["lane"], a["title"]) == ("backlog", "req_001", "now", "item_001_a")
    assert a["updated"].startswith("20") and a["path"].endswith("logics/backlog/item_001_a.md")
    assert next(r for r in c["items"] if r["ref"] == "task_002_u")["lane"] == ""


def test_ready_follows_the_roadmap_then_the_execution_order(pf, repo):
    items = entries(item_006_f="Ready", item_002_b="Ready", item_001_a="Ready", item_009_loose="Ready",
                    item_003_c="Ready", item_004_d="Ready")
    c = build(pf, repo, items)["projects"][0]
    assert [r["ref"] for r in c["ready"]] == ["item_003_c", "item_001_a", "item_002_b", "item_009_loose",
                                             "item_004_d", "item_006_f"]
    assert c["ready"][0]["request"] == "req_001"


def test_milestone_counts_closed_items_and_lanes_follow_the_headings(pf, repo):
    # item_001 and item_003 are closed: on disk, out of the open listing
    c = build(pf, repo, entries(item_002_b="Ready", item_009_loose="In progress", item_004_d="Ready"))["projects"][0]
    m = c["milestone"]
    assert (m["name"], m["done"], m["of"], m["target"], m["lane"]) == ("1 - First (Now)", 2, 4, "2026-03-01", "now")
    assert [(x["ref"], x["items"]) for x in c["lanes"]["now"]] == [("req_001", 1)]
    assert [x["ref"] for x in c["lanes"]["next"]] == ["req_002"]
    assert [x["ref"] for x in c["lanes"]["later"]] == ["req_003"]
    assert c["lanes"]["now"][0]["title"] == "first"


def test_health(pf, repo):
    assert build(pf, repo, [])["projects"][0]["health"]["value"] == "on time"
    late = project(repo)
    late["road"]["target"] = "2026-01-05"
    assert pf.health(NOW, late, 0, [])[0] == "late"
    behind = project(repo)
    assert pf.health(NOW + dt.timedelta(days=40), behind, 0, [])[0] == "at risk"
    quiet = {"road": None, "release": {}, "work": {"2025-12-01": 1}, "in_flight": []}
    assert pf.health(NOW, quiet, 0, [])[0] == "idle"
    assert pf.health(NOW, quiet, 1, [])[0] == "no date"


def test_strip_counts(pf, repo):
    d = build(pf, repo, entries(item_002_b="Ready", item_004_d="Blocked"))
    assert d["strip"]["ready"] == 1 and d["strip"]["blocked"] == 1
    assert d["strip"]["nearest"] == {"project": "proj", "date": "2026-03-01"}
    assert d["strip"]["health"]["on time"] == 1


def test_pin_overrides_health_for_seven_days(hub, tmp_path, env):  # noqa: F811 - pytest fixture imported by name
    registered(hub, tmp_path)
    a = out_of(run(hub, "crow-portfolio", "pin", "proj", "late", "--reason", "vendor slipped",
                   "--now", "2026-01-05T09:00:00+00:00", env=env))
    assert a["ok"]
    h = out_of(run(hub, "crow-portfolio", "json", "--now", "2026-01-11T09:00:00+00:00", env=env))["projects"][0]["health"]
    assert h == {"value": "late", "reason": "vendor slipped", "pinned_until": "2026-01-12T09:00:00+00:00"}
    h = out_of(run(hub, "crow-portfolio", "json", "--now", "2026-01-12T09:00:00+00:00", env=env))["projects"][0]["health"]
    assert h["value"] != "late" and h["pinned_until"] == ""
    assert out_of(run(hub, "crow-portfolio", "unpin", "proj", env=env))["ok"]
    assert json.loads((hub[0] / "local" / "state" / "portfolio-pins.json").read_text()) == {}


def test_pin_refuses_unknown_values(hub, tmp_path, env):  # noqa: F811 - pytest fixture imported by name
    registered(hub, tmp_path)
    r = run(hub, "crow-portfolio", "pin", "proj", "doomed", "--reason", "x", env=env)
    assert r.returncode == 1 and not json.loads(r.stdout)["ok"]
    r = run(hub, "crow-portfolio", "pin", "nope", "late", "--reason", "x", env=env)
    assert r.returncode == 1
