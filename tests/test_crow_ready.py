"""crow-ready: Ready backlog items across registered repos, in roadmap order."""
import importlib.machinery
import importlib.util
import json
import os

from conftest import BIN


def _mod():
    loader = importlib.machinery.SourceFileLoader("crow_ready", str(BIN / "crow-ready"))
    spec = importlib.util.spec_from_loader("crow_ready", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def _repo(tmp_path, name, docs):
    root = tmp_path / name
    (root / "logics" / "backlog").mkdir(parents=True)
    for i, (ref, mtime) in enumerate(docs):
        f = root / "logics" / "backlog" / f"{ref}.md"
        f.write_text("x")
        os.utime(f, (mtime, mtime))
    return str(root)


def test_ready_items_newest_first_and_skips(tmp_path):
    cr = _mod()
    a = _repo(tmp_path, "a", [("item_1", 100), ("item_2", 300)])
    b = _repo(tmp_path, "b", [("item_9", 200)])
    entries = {
        a: [{"ref": "item_1", "path": "logics/backlog/item_1.md", "status": "Ready", "title": "One"},
            {"ref": "item_2", "path": "logics/backlog/item_2.md", "status": "Ready", "title": "Two"},
            {"ref": "item_3", "path": "logics/backlog/item_3.md", "status": "Done"}],
        b: [{"ref": "item_9", "path": "logics/backlog/item_9.md", "status": "Ready", "title": "Nine"}],
    }

    def lister(root):
        if root.endswith("/c"):
            raise RuntimeError("boom")
        return entries[root]
    c = _repo(tmp_path, "c", [])
    projects = [{"name": "a", "path": a}, {"name": "b", "path": b}, {"name": "c", "path": c},
                {"name": "old", "path": a, "status": "archived"}, {"name": "none", "path": str(tmp_path / "nope")}]
    items, skipped = cr.ready(projects, lister)
    assert [i["ref"] for i in items] == ["item_2", "item_9", "item_1"]
    assert items[0]["project"] == "a" and items[0]["title"] == "Two"
    assert skipped == {"c": "boom"}


def test_capped_keeps_two_per_project_in_order():
    items = [{"project": p, "ref": r} for p, r in [("a", "1"), ("a", "2"), ("b", "3"), ("a", "4"), ("b", "5"), ("b", "6")]]
    assert [i["ref"] for i in _mod().capped(items, 2)] == ["1", "2", "3", "5"]


def test_sprint_tickets_replace_work_logics_items():
    m = _mod()
    projects = [{"name": "api", "scope": "work"}, {"name": "home", "scope": "personal"}]
    items = [{"project": "api", "ref": "item_1"}, {"project": "home", "ref": "item_2"}]
    sprint = {"configured": True, "fetched_at": "t", "error": "HTTP 401",
              "tickets": [{"key": "CD-1", "summary": "s", "status": "To Do", "project": "api", "url": "u"}]}
    skipped = {}
    out = m.with_sprint(items, skipped, projects, sprint)
    assert [(i.get("kind"), i["ref"]) for i in out] == [("ticket", "CD-1"), (None, "item_2")]
    assert skipped == {"jira": "HTTP 401"}
    assert m.with_sprint(items, {}, projects, {"configured": False}) == items


def test_prints_the_autopilot_order(tmp_path, monkeypatch, capsys):  # item_521 AC2
    m = _mod()
    root = tmp_path / "p"
    for d in ("backlog", "roadmap"):
        (root / "logics" / d).mkdir(parents=True)
    # the registry still pins the superseded doc: the Active one wins
    (root / "logics" / "roadmap" / "road_002_old.md").write_text(
        "> Status: Superseded\n# Milestones\n## 1 - Now\n- `item_004_d`\n")
    (root / "logics" / "roadmap" / "road_003_live.md").write_text(
        "> Status: Active\n# Milestones\n## 1 - Now\n- `item_002_b` → `item_001_a`\n## 9 - Later (parked)\n- `item_003_c`\n")
    entries = []
    # newest first would give 005, 004, 003, 002, 001
    for n, ref in enumerate(("item_001_a", "item_002_b", "item_003_c", "item_004_d", "item_005_e")):
        f = root / "logics" / "backlog" / f"{ref}.md"
        f.write_text(f"## {ref}\n> Status: Ready\n")
        os.utime(f, (100 + n, 100 + n))
        entries.append({"ref": ref, "path": f"logics/backlog/{ref}.md", "status": "Ready"})
    reg = {"projects": [{"name": "p", "scope": "work", "path": str(root), "release": {"roadmap": "logics/roadmap/road_002_old.md"}}]}
    monkeypatch.setattr(m.crow_lib, "registry", lambda home=None: reg)
    monkeypatch.setattr(m.crow_sprint, "tickets", lambda: {"configured": False})
    monkeypatch.setattr(m.ready, "__defaults__", (lambda _root: entries,))

    def printed(*flags):
        monkeypatch.setattr("sys.argv", ["crow-ready", "json", "--per-project", "9", *flags])
        m.main()
        return json.loads(capsys.readouterr().out)["items"]
    plain, plan = printed(), printed("--gate")
    assert [i["ref"][:8] for i in plain] == ["item_002", "item_001", "item_005", "item_004", "item_003"]
    assert [(i["ref"], i["order"]) for i in plan] == [(i["ref"], i["order"]) for i in plain]
    assert "held" in plan[0] and "held" not in plain[0]
    assert plan[0]["scope"] == "work" and "scope" not in plain[0]  # autopilot weighs by it (item_527)


def test_missing_pinned_roadmap_falls_back_and_is_named(tmp_path, monkeypatch):  # item_521 review
    m = _mod()
    root = _repo(tmp_path, "p", [("item_001_a", 100)])
    (tmp_path / "p" / "logics" / "roadmap").mkdir()
    live = tmp_path / "p" / "logics" / "roadmap" / "road_003_live.md"
    live.write_text("> Status: Active\n# Milestones\n## 1 - Now\n- `item_001_a`\n")
    projects = [{"name": "p", "path": root, "release": {"roadmap": "logics/roadmap/road_009_gone.md"}}]
    monkeypatch.setattr(m.crow_lib, "registry", lambda home=None: {"projects": projects})
    entry = {"ref": "item_001_a", "path": "logics/backlog/item_001_a.md", "status": "Ready"}
    items, skipped = m.ready(projects, lambda _root: [entry])
    assert m.crow_lib.roadmap_doc(root) == live
    assert m.crow_gate.order(items, {"p": root})[0]["order"] == "roadmap 1"
    assert list(skipped) == ["p"] and skipped["p"].endswith("logics/roadmap/road_009_gone.md")
