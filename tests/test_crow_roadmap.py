"""crow-roadmap (item_324): place, move, sync, lint, the PostToolUse hook and its install."""
import json

import pytest
from conftest import BIN, run
from test_script_contract import module

ROADMAP = """# Roadmap
> Status: Active

# Milestones

## 1 - First (Now)
- Goal: first.
- Scope:
  - `req_001_one`: One
  - `req_002_two`: Two
- Exit signal: `req_002_two` closed.

## 2 - Second (Next)
- Goal: second.
- Scope:
  - `req_003_three`: Three
- Exit signal: all closed.

## 3 - Later
- Goal: later.
- Scope:
  - `req_004_four`: Four
- Exit signal: none.
"""


def doc(root, kind, slug, status="Ready", body=""):
    f = root / "logics" / kind / f"{slug}.md"
    f.parent.mkdir(parents=True, exist_ok=True)
    sid = "_".join(slug.split("_")[:2])
    f.write_text(f"## {sid} - {slug.split('_', 2)[2].capitalize()}\n> Status: {status}\n{body}")
    return f


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    for i, name in enumerate(["one", "two", "three", "four", "five"], 1):
        doc(root, "request", f"req_00{i}_{name}")
    doc(root, "backlog", "item_010_ten", body="- Request: `req_005_five`\n")
    doc(root, "backlog", "item_011_eleven", body="- Request: `req_001_one`\n")
    doc(root, "backlog", "item_012_twelve", status="Done")
    road = root / "logics" / "roadmap" / "road_001_plan.md"
    road.parent.mkdir(parents=True)
    road.write_text(ROADMAP)
    return root


@pytest.fixture
def rmod():
    return module("crow_roadmap", BIN / "crow-roadmap")


def cli(hub, root, *args):
    return run(hub, "crow-roadmap", *args, "--repo-root", str(root))


def section(root, n):
    text = (root / "logics" / "roadmap" / "road_001_plan.md").read_text()
    return text.split(f"\n## {n} - ")[1].split("\n## ")[0]


def test_place_new_goes_to_later_then_moves_lane(hub, repo):
    r = cli(hub, repo, "place", "req_005")
    assert r.returncode == 0, r.stderr
    assert "placed in 3 - Later" in r.stdout
    assert "`req_005_five`: Five" in section(repo, 3)
    assert "unchanged" in cli(hub, repo, "place", "req_005").stdout
    r = cli(hub, repo, "place", "req_005", "--lane", "now")
    assert "moved in 1 - First (Now)" in r.stdout
    assert "req_005" in section(repo, 1) and "req_005" not in section(repo, 3)
    # Appended inside the Scope block, before the exit signal.
    s = section(repo, 1)
    assert s.index("req_005") < s.index("- Exit signal:")


def test_place_after_and_move_before(hub, repo):
    assert cli(hub, repo, "place", "req_005", "--after", "req_001").returncode == 0
    s = section(repo, 1)
    assert s.index("req_001") < s.index("req_005") < s.index("req_002")
    r = cli(hub, repo, "move", "req_004", "--before", "req_001")
    assert r.returncode == 0 and "moved in 1 - First (Now)" in r.stdout
    s = section(repo, 1)
    assert s.index("req_004") < s.index("req_001")
    assert "req_004" not in section(repo, 3)
    assert cli(hub, repo, "move", "req_004", "--before", "req_099").returncode == 1


def test_sync_progress_and_delivery(hub, repo):
    r = cli(hub, repo, "sync")
    assert "1 - First (Now): 0/2" in r.stdout
    assert "- Progress: 0/2 closed" in section(repo, 1)
    doc(repo, "request", "req_002_two", status="Done")
    r = cli(hub, repo, "sync")
    assert "delivered" in r.stdout
    text = (repo / "logics" / "roadmap" / "road_001_plan.md").read_text()
    assert "## 1 - First (Now) (delivered)" in text
    assert "- Exit signal: Met " in section(repo, 1)
    assert "- Progress: 1/2 closed" in section(repo, 1)
    # A delivered milestone is left alone; new work goes to the next open Now milestone or is refused.
    assert cli(hub, repo, "place", "req_005", "--lane", "now").returncode == 1


def test_lint_lists_unplaced_ready_items_and_empty_milestones(hub, repo):
    r = run(hub, "crow-roadmap", "lint", "--format", "json", "--repo-root", str(repo))
    assert r.returncode == 1
    res = json.loads(r.stdout)
    assert [u["ref"] for u in res["unplaced"]] == ["item_010_ten"]
    assert res["empty"] == []
    cli(hub, repo, "place", "req_005")
    assert cli(hub, repo, "lint").returncode == 0


def test_hook_actions(rmod):
    lm = "logics-manager"
    assert rmod.hook_actions(f"{lm} flow start item_010_ten --owner crow", "") == [("now", "item_010_ten")]
    assert rmod.hook_actions(f"{lm} --repo-root x flow closeout task_001 --lint", "") == [("sync", "")]
    assert rmod.hook_actions(f"{lm} flow new request --title X", "created logics/request/req_005_five.md") == \
        [("later", "req_005_five")]
    assert rmod.hook_actions("git status", "req_001") == []
    assert rmod.hook_actions(f"bin/crow-roadmap sync && {lm} flow start item_1", "") == []


def test_hook_moves_started_items_request_to_now(hub, repo):
    payload = {"tool_name": "Bash", "cwd": str(repo),
               "tool_input": {"command": "logics-manager flow start item_010_ten --owner crow"},
               "tool_response": {"stdout": "started"}}
    r = run(hub, "crow-roadmap", "hook", input=json.dumps(payload))
    assert r.returncode == 0
    ctx = json.loads(r.stdout)["hookSpecificOutput"]["additionalContext"]
    assert "req_005 placed in 1 - First (Now)" in ctx
    assert "req_005" in section(repo, 1)
    payload["tool_input"]["command"] = "ls"
    assert run(hub, "crow-roadmap", "hook", input=json.dumps(payload)).stdout == ""


def test_install_is_idempotent(hub, rmod, tmp_path):
    s = tmp_path / "p" / "acc" / "claude-home" / ".claude" / "settings.json"
    s.parent.mkdir(parents=True)
    s.write_text(json.dumps({"hooks": {"PostToolUse": [{"matcher": "Bash", "hooks": []}]}}))
    assert rmod.install([], profiles=tmp_path / "p") == [("acc", "added")]
    assert rmod.install(["acc"], profiles=tmp_path / "p") == [("acc", "present")]
    hooks = json.loads(s.read_text())["hooks"]["PostToolUse"]
    assert len(hooks) == 2 and "crow-roadmap hook" in json.dumps(hooks[1])
    assert s.with_name("settings.json.bak-roadmap").exists()


def test_portfolio_reads_trailing_lane_word(tmp_path):
    pf = module("crow_portfolio", BIN / "crow-portfolio")
    f = tmp_path / "road.md"
    f.write_text(ROADMAP)
    assert [m["lane"] for m in pf.milestones(f)] == ["now", "next", "later"]
