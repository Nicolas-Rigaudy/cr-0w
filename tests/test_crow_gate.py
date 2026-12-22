"""crow_gate (item_498): dependencies on main, owner gate, unlanded branches and roadmap order."""
import subprocess
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_gate  # noqa: E402


def _git(root, *args):
    subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True,
                   env={"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t",
                        "GIT_COMMITTER_EMAIL": "t@t", "PATH": "/usr/bin:/bin"})


def _item(ref, status="Ready", deps="", links="", gate=""):
    return (f"## {ref} - x\n> Status: {status}\n{gate}\n# Problem\n- p\n"
            f"# Links\n- Request: `req_001_r`\n{links}\n# Dependencies\n{deps}\n# Notes\n- blocked word is harmless\n")


def _repo(tmp_path):
    """main: item_010 Done, item_011 Ready. Branch item-012-work holds unlanded commits for item_012."""
    root = tmp_path / "r"
    b = root / "logics" / "backlog"
    b.mkdir(parents=True)
    (b / "item_010_done.md").write_text(_item("item_010", "Done"))
    (b / "item_011_open.md").write_text(_item("item_011"))
    (b / "item_012_landed_on_main_but_branch.md").write_text(_item("item_012", "Done"))
    _git(root, "init", "-q", "-b", "main")
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "init")
    _git(root, "checkout", "-q", "-b", "item-012-work")
    (root / "f").write_text("x")
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "new: more for item_012")
    _git(root, "checkout", "-q", "main")
    return root


def test_dependencies_parse_needs_and_depends_on_only():
    text = _item("item_020", deps="- Needs item_030. Blocks item_032. Feeds item_033.\n- `item_034`\n"
                 "- Independent of item_035.", links="- Depends on `item_490_kind_files`.\n- Related: `item_036`.")
    assert crow_gate.dependencies(text, own="item_020") == ["item_030", "item_034", "item_490"]
    assert crow_gate.dependencies(_item("item_1", deps="- None. Blocks item_032.")) == []


def test_dependency_not_done_on_main_holds(tmp_path):  # AC1
    root = _repo(tmp_path)
    repo = crow_gate.Repo(str(root))
    held = crow_gate.gate_item(repo, "item_020", _item("item_020", links="- Depends on `item_011_open`."))
    assert held == ["needs item_011: Ready on main"]
    assert crow_gate.gate_item(repo, "item_021", _item("item_021", deps="- Needs item_099.")) == \
        ["needs item_099: missing on main"]
    assert crow_gate.gate_item(repo, "item_022", _item("item_022", deps="- Needs item_010.")) == []


def test_dependency_with_unlanded_branch_holds(tmp_path):  # AC1, crow_lib.unlanded
    root = _repo(tmp_path)
    repo = crow_gate.Repo(str(root))
    held = crow_gate.gate_item(repo, "item_023", _item("item_023", deps="- Needs item_012."))
    assert held == ["needs item_012: unlanded branch item-012-work"]
    assert crow_gate.gate_item(repo, "item_012", _item("item_012")) == ["own work on unlanded branch item-012-work"]


def test_owner_gate_header_holds_and_notes_words_do_not():  # AC2
    repo = crow_gate.Repo("/nonexistent", unlanded=lambda _r: [])
    assert crow_gate.gate_item(repo, "item_1", _item("item_1", gate="> Gate: owner")) == ["owner gate"]
    assert crow_gate.gate_item(repo, "item_2", _item("item_2")) == []


def test_order_roadmap_then_request_then_input(tmp_path):  # AC3
    root = tmp_path / "o"
    for d in ("backlog", "roadmap", "request"):
        (root / "logics" / d).mkdir(parents=True)
    (root / "logics" / "roadmap" / "road_001_old.md").write_text(
        "> Status: Superseded\n# Milestones\n- `item_005_e` first\n")
    (root / "logics" / "roadmap" / "road_002_now.md").write_text(
        "> Status: Active\n# Milestones\n## 1.0 - Now\n- Scope: `item_004_d` (moves to `item_005_e`) → `req_002_two` → `req_001_r`\n"
        "- Parked with a reason: `item_001_a`\n## 9.0 - Later (parked)\n- Scope: `item_002_b`\n")
    (root / "logics" / "request" / "req_001_r.md").write_text(
        "# Backlog\n1. `item_003_c`\n2. `item_002_b`\n# Executions\n- item_001\n")
    b = root / "logics" / "backlog"

    def doc(ref, req="req_001_r"):
        p = b / f"{ref}.md"
        p.write_text(f"## {ref}\n> Status: Ready\n# Links\n- Request: `{req}`\n")
        return {"project": "p", "ref": ref, "path": str(p)}
    items = [doc("item_001_a"), doc("item_002_b"), doc("item_005_e", "req_009"), doc("item_003_c"),
             doc("item_006_f", "req_002_two"), doc("item_004_d")]
    out = crow_gate.gate(items, {"p": str(root)}, unlanded=lambda _r: [])
    assert [i["ref"][:8] for i in out] == ["item_004", "item_006", "item_003", "item_002", "item_001", "item_005"]
    assert out[0]["order"] == "roadmap 1"
    assert out[2]["order"] == "roadmap 3 via req_001, req_001 backlog 1"
    assert out[-1]["order"] == "no roadmap or request order"
    assert all(i["held"] == [] for i in out)


def test_gate_leaves_tickets_and_unknown_projects():
    items = [{"kind": "ticket", "project": "w", "ref": "ABC-1", "path": ""}, {"project": "x", "ref": "item_1", "path": "/p"}]
    out = crow_gate.gate(items, {}, unlanded=lambda _r: [])
    assert [i["ref"] for i in out] == ["ABC-1", "item_1"] and "held" not in out[0]
