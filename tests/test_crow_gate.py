"""crow_gate (item_498): dependencies on main, owner gate, unlanded branches and roadmap order."""
import subprocess
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_gate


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
    assert [i["ref"][:8] for i in out] == ["item_004", "item_006", "item_003", "item_005", "item_001", "item_002"]
    assert out[0]["order"] == "roadmap 1"
    assert out[2]["order"] == "roadmap 3 via req_001, req_001 backlog 1"
    assert out[3]["order"] == "no roadmap or request order"  # before parked work
    assert all(i["held"] == [] for i in out)


def test_gate_leaves_tickets_and_unknown_projects():
    items = [{"kind": "ticket", "project": "w", "ref": "ABC-1", "path": ""}, {"project": "x", "ref": "item_1", "path": "/p"}]
    out = crow_gate.gate(items, {}, unlanded=lambda _r: [])
    assert [i["ref"] for i in out] == ["ABC-1", "item_1"] and "held" not in out[0]


def _planned(tmp_path, name, roadmap, items):
    """A repo with an Active roadmap (str or bytes) and Ready items: {ref: request}. Returns crow-ready rows."""
    root = tmp_path / name
    for d in ("backlog", "roadmap"):
        (root / "logics" / d).mkdir(parents=True)
    doc = roadmap if isinstance(roadmap, bytes) else roadmap.encode()
    (root / "logics" / "roadmap" / "road_001_now.md").write_bytes(b"> Status: Active\n# Milestones\n" + doc)
    rows = []
    for ref, req in items.items():
        p = root / "logics" / "backlog" / f"{ref}.md"
        p.write_text(f"## {ref}\n> Status: Ready\n# Links\n- Request: `{req}`\n")
        rows.append({"project": name, "ref": ref, "path": str(p)})
    return str(root), rows


def test_projects_rank_in_registry_order_before_roadmap_position(tmp_path):  # item_521 review
    side, side_rows = _planned(tmp_path, "side", "## 1 - Now\n- `item_001_a`\n", {"item_001_a": "req_001"})
    main, main_rows = _planned(tmp_path, "main", "## 1 - Now\n- `item_008_x` `item_002_b` `item_001_a`\n",
                               {"item_003_c": "req_009", "item_001_a": "req_001", "item_002_b": "req_001"})
    ticket = {"kind": "ticket", "project": "side", "ref": "ABC-1", "path": ""}
    stray = {"project": "gone", "ref": "item_001_a", "path": "/p"}
    out = crow_gate.gate([stray, *side_rows, *main_rows, ticket], {"main": main, "side": side}, unlanded=lambda _r: [])
    assert [(i["project"], i["ref"]) for i in out] == [
        ("side", "ABC-1"), ("main", "item_002_b"), ("main", "item_001_a"), ("main", "item_003_c"),
        ("side", "item_001_a"), ("gone", "item_001_a")]


def test_item_parked_by_name_stays_parked_when_its_request_is_open(tmp_path):  # item_521 review
    root, rows = _planned(tmp_path, "p", "## 1 - Now\n- `req_014_r`\n- `req_015_r`\n## 9 - Later\n- `item_064_x`\n",
                          {"item_064_x": "req_014_r", "item_065_y": "req_014_r", "item_066_z": "req_015_r"})
    out = crow_gate.gate(rows, {"p": root}, unlanded=lambda _r: [])
    assert [(i["ref"], i["order"]) for i in out] == [
        ("item_065_y", "roadmap 1 via req_014"), ("item_066_z", "roadmap 2 via req_015"), ("item_064_x", "roadmap 3 parked")]


def test_roadmap_that_is_not_utf8_orders_nothing(tmp_path, monkeypatch):  # item_521 review
    root, rows = _planned(tmp_path, "p", b"\xff\xfe `item_001_a`\n", {"item_001_a": "req_001"})
    reg = {"projects": []}
    monkeypatch.setattr(crow_gate.crow_lib, "registry", lambda home=None: reg)
    assert crow_gate.crow_lib.roadmap_doc(root) is None
    assert crow_gate.order(rows, {"p": root})[0]["order"] == "no roadmap or request order"
    reg["projects"] = [{"name": "p", "path": root, "release": {"roadmap": "logics/roadmap/road_001_now.md"}}]
    assert crow_gate.order(rows, {"p": root})[0]["order"] == "no roadmap or request order"


def test_gate_kind_and_source_fields():  # item_524
    f = crow_gate.fields
    assert f(_item("item_001")) == {"gate": "unattended"}
    for g in ("unattended", "prep", "live", "owner"):
        assert f(_item("item_001", gate=f"> Gate: {g} (why)"))["gate"] == g
    assert f(_item("item_001", gate="> Gate: Prep\n> Kind: mech\n> Source: github#12")) == {
        "gate": "prep", "kind": "mech", "source": "github#12"}
    assert f(_item("item_001", gate="> Gate:\n> Kind: mech")) == {"gate": "invalid", "kind": "mech"}
    assert f(_item("item_001") + "> Kind: quoted\n> Gate: prep\n") == {"gate": "unattended"}  # header only


def test_only_owner_and_unknown_gates_hold(tmp_path):  # item_524
    held = {}
    for n, g in enumerate(("unattended", "prep", "live", "owner", "perp"), 1):
        p = tmp_path / f"item_00{n}.md"
        p.write_text(_item(f"item_00{n}", gate=f"> Gate: {g}"))
        it = {"project": "p", "ref": f"item_00{n}", "path": str(p)}
        crow_gate.gate([it], {"p": str(tmp_path)}, unlanded=lambda root: [])
        held[it["gate"]] = it["held"]
    assert held == {"unattended": [], "prep": [], "live": [], "owner": ["owner gate"], "perp": ["unknown gate: perp"]}


def test_malformed_and_duplicate_gate_lines_hold():  # item_524
    repo = crow_gate.Repo("/nonexistent", unlanded=lambda _r: [])
    for gate, why in {
        "> Gate:": "malformed Gate line: > Gate:",
        "Gate: prep": "malformed Gate line: Gate: prep",
        "> Gate prep": "malformed Gate line: > Gate prep",
        "> **Gate**: live": "malformed Gate line: > **Gate**: live",
        "> Gate: prep\n> Gate: live": "2 Gate lines, keep one",
        "> Gate: prep\n> Gate: owner": "owner gate",
    }.items():
        text = _item("item_1", gate=gate)
        assert crow_gate.gate_item(repo, "item_1", text) == [why]
        assert crow_gate.fields(text)["gate"] == ("owner" if why == "owner gate" else "invalid")
    assert crow_gate.gate_item(repo, "item_1", _item("item_1", gate="> Gate: prep") + "Gate opens later\n") == []


def test_touches_names_the_files_of_an_item():  # item_527
    assert crow_gate.fields(_item("item_001", gate="> Touches: `bin/`, ./tools/core,"))["touches"] == ["bin", "tools/core"]
    assert crow_gate.fields(_item("item_001", gate="> Touches: ."))["touches"] == [""]
    o = crow_gate.overlap
    assert not o(["bin"], ["tools/core"]) and not o(["bin"], ["bin2"])
    assert o(["bin"], ["bin/crow"]) and o(["tools/core", "docs"], ["tools"]) and o([""], ["bin"])
    assert o([], ["bin"]) and o(None, ["bin"])  # no area: any file
