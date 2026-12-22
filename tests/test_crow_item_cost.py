"""bin/crow-item-cost: item rows (runs, driver share, subagents), landing dates and dollars per quota point."""
import datetime as dt
import json
import subprocess

import pytest
from conftest import run, write_jsonl

NOW = dt.datetime.now(dt.UTC).replace(microsecond=0)
MODEL = "claude-opus-5-5"
DAY = 1440  # minutes
# Stands in for the module crow-usage takes its prices from: the stub on PATH hides the real one.
PRICES = """
def token_prices(env=None):
    return {"claude-opus-5-5": {"input": 4.0, "output": 20.0}}, "test"


def estimate_cost(usage, model, prices=None):
    rate = (prices or token_prices()[0]).get(model)
    return rate and (usage["input_tokens"] * rate["input"] + usage["output_tokens"] * rate["output"]) / 1_000_000
"""


def at(minutes):
    """ISO time `minutes` before now."""
    return (NOW - dt.timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")


def user(minutes, text, cwd):
    return {"type": "user", "cwd": cwd, "timestamp": at(minutes), "message": {"role": "user", "content": text}}


def turn(minutes, mid, text="", out=1000, tool=None, model=MODEL):
    content = [{"type": "text", "text": text}] + ([{"type": "tool_use", "name": "Bash", "input": {"command": tool}}] if tool else [])
    return {"type": "assistant", "timestamp": at(minutes), "requestId": "r" + mid,
            "message": {"id": mid, "role": "assistant", "model": model, "content": content,
                        "usage": {"input_tokens": 0, "output_tokens": out}}}


def git(repo, *args, when=None):
    env = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t",
           "GIT_COMMITTER_EMAIL": "t@example.com", "PATH": "/usr/bin:/bin", "GIT_CONFIG_GLOBAL": "/dev/null"}
    if when:
        env.update(GIT_AUTHOR_DATE=when, GIT_COMMITTER_DATE=when)
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, env=env)


def doc(repo, name, status, when):
    f = repo / "logics" / "backlog" / f"{name}.md"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(f"## {name}\n> Status: {status}\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", f"{name} {status}", when=when)


class World:
    def __init__(self, hub, tmp_path):
        self.hub, (self.home, self.profiles) = hub, hub
        self.repo, self.tmp = tmp_path / "app", tmp_path
        self.repo.mkdir()
        git(self.repo, "init", "-qb", "main")
        (self.home / "local" / "projects.yaml").write_text(
            f"projects:\n  - {{name: app, path: {self.repo}, scope: personal}}\n")
        self.runs = []

    def session(self, sid, events, account="main"):
        d = self.profiles / account / "claude-home" / ".claude" / "projects" / "-app"
        write_jsonl(d / f"{sid}.jsonl", events)
        return d / sid

    def add_run(self, rid, start, end, cost=None, status="succeeded", account="main", **ledger):
        self.runs.append({"run_id": rid, "started_at": at(start), "ended_at": at(end), "cost_usd": cost, "session": account,
                          "status": status, "conversation_id": "conv-" + rid, "cwd": str(self.repo), "model": MODEL})
        with open(self.home / "local" / "state" / "runs.jsonl", "a") as fh:
            fh.write(json.dumps({"run_id": rid, "project": "app", **ledger}) + "\n")

    def call(self, *args, cdx_ok=True, prices=True):
        stub = self.tmp / "stub"
        stub.mkdir(exist_ok=True)
        (self.tmp / "runs.json").write_text(json.dumps({"runs": self.runs}))
        (stub / "cdx").write_text(f'#!/bin/sh\n[ "$1" = runs ] && cat {self.tmp / "runs.json"} || exit 1\n' if cdx_ok
                                  else "#!/bin/sh\necho 'registry is locked' >&2\nexit 1\n")
        (stub / "cdx").chmod(0o755)
        lib = self.tmp / "lib" / "cdx_manager"
        lib.mkdir(parents=True, exist_ok=True)
        (lib / "__init__.py").touch()
        (lib / "run_usage.py").write_text(PRICES if prices else "raise ImportError\n")
        return run(self.hub, "crow-item-cost", *args, env={"PATH": f"{stub}:/usr/bin:/bin", "PYTHONPATH": str(lib.parent)})

    def json(self, *args):
        r = self.call(*args, "--json")
        assert r.returncode == 0, r.stderr
        return json.loads(r.stdout)

    def logged(self, kind=None):
        """Rows of the item log: the item rows, or those of a kind."""
        rows = [json.loads(l) for l in (self.home / "local" / "state" / "item-costs.jsonl").read_text().splitlines()]
        return [r for r in rows if r.get("kind") == kind]


@pytest.fixture
def world(hub, tmp_path):
    return World(hub, tmp_path)


@pytest.fixture
def usd():
    """Dollars of one 1000-output-token turn in PRICES."""
    return 0.02


def test_row_splits_build_repair_review_and_driver(world, usd):
    doc(world.repo, "item_101_one", "Ready", at(300))
    doc(world.repo, "item_101_one", "Done", at(10))
    world.add_run("a", 200, 190, 0.5, status="failed", logics_ref="item_101")
    world.add_run("b", 180, 170, 2.0, logics_ref="item_101_one")
    world.add_run("c", 160, 150, 1.0, branch="mission/item-101-one")
    world.add_run("d", 140, 130, 0.25, kind="review", logics_ref="item_101")
    world.session("conv-b", [user(180, "build item_101", str(world.repo)), turn(175, "run")])
    world.session("drv", [user(210, "go on", str(world.repo)), turn(209, "m0", "looking around"),
                          turn(208, "m1", tool="crow dispatch app x --logics item_101"), turn(207, "m2", "waiting"),
                          user(100, "something else", str(world.repo)), turn(99, "m3", "sure"),
                          turn(5, "m4", "item_101 is closed")])
    d = world.json("items")
    row, = d["items"]
    assert (row["build_usd"], row["repair_usd"], row["review_usd"]) == (2.5, 1.0, 0.25)
    assert row["driver_turns"] == 2 and row["driver_usd"] == pytest.approx(2 * usd, abs=1e-4)
    assert row["total_usd"] == pytest.approx(3.75 + 2 * usd, abs=1e-4)
    assert row["driver_pct"] == pytest.approx(100 * row["driver_usd"] / row["total_usd"], abs=0.1)
    assert not row["inline"] and [r["role"] for r in row["runs"]] == ["build", "build", "repair", "review"]
    assert d["unassigned_usd"] == pytest.approx(2 * usd, abs=0.01)  # m0 and m3


def test_shared_turns_split_and_surveys_count_for_none(world, usd):
    for n in range(101, 105):
        doc(world.repo, f"item_{n}_x", "Done", at(10))
    world.session("drv", [user(60, "go", str(world.repo)), turn(59, "m1", "item_101 and item_102"),
                          turn(58, "m2", "item_101 item_102 item_103 item_104"), turn(57, "m3", "next")])
    rows = {r["item"]: r["driver_usd"] for r in world.json("items")["items"]}
    assert rows["item_101"] == rows["item_102"] == pytest.approx(usd / 2, abs=1e-4)
    assert rows["item_103"] == rows["item_104"] == 0


def test_reviewer_subagent_counts_as_review(world, usd):
    doc(world.repo, "item_101_one", "Done", at(10))
    base = world.session("drv", [user(60, "item_101", str(world.repo)), turn(59, "m1")])
    write_jsonl(base / "subagents" / "agent-1.jsonl", [turn(58, "s1", "reading")])
    (base / "subagents" / "agent-1.meta.json").write_text('{"agentType": "x-reviewer", "description": "Review it"}')
    row, = world.json("items")["items"]
    assert row["review_usd"] == row["driver_usd"] == pytest.approx(usd, abs=1e-4)
    assert row["inline"]


def test_copied_history_counts_once_and_a_run_without_cost_is_priced(world, usd):
    doc(world.repo, "item_101_one", "Done", at(10))
    events = [user(60, "item_101", str(world.repo)), turn(59, "m1")]
    world.session("one", events)
    world.session("two", events, account="spare")
    world.add_run("a", 50, 40, None, status="failed", logics_ref="item_101")
    world.session("conv-a", [turn(45, "r1")])
    row, = world.json("items")["items"]
    assert row["driver_usd"] == row["build_usd"] == pytest.approx(usd, abs=1e-4)
    assert row["unpriced"] == 0


def test_log_appends_each_landing_once(world):
    doc(world.repo, "item_101_one", "Done", at(100))
    assert world.call("log").returncode == 0
    assert "0 new item rows, 1 already logged" in world.call("log").stdout
    row, = world.logged()
    assert row["item"] == "item_101" and len(row["commit"]) == 40
    doc(world.repo, "item_101_one", "Ready", at(50))
    doc(world.repo, "item_101_one", "Done", at(20))
    world.call("log")
    assert len(world.logged()) == 2
    assert json.loads((world.home / "local" / "state" / "quota-points.json").read_text())["accounts"] == {}


def test_an_item_counts_from_its_merge_not_its_commit(world):
    doc(world.repo, "item_100_base", "Ready", at(20 * DAY))
    git(world.repo, "checkout", "-qb", "work")
    doc(world.repo, "item_101_one", "Done", at(6 * DAY))
    git(world.repo, "checkout", "-q", "main")
    assert world.json("items", "--days", "3")["items"] == []
    git(world.repo, "merge", "-q", "--no-ff", "-m", "merge work", "work", when=at(30))
    row, = world.json("items", "--days", "3")["items"]
    assert dt.datetime.fromisoformat(row["landed_at"]) == NOW - dt.timedelta(minutes=30)


def test_a_reopened_item_is_not_landed(world):
    doc(world.repo, "item_101_one", "Done", at(100))
    doc(world.repo, "item_101_one", "In progress", at(50))
    assert world.json("items")["items"] == []


def test_a_project_planned_in_another_repo_uses_that_repos_items(world, usd):
    ui, other = world.tmp / "ui", world.tmp / "other"
    for repo in (ui, other):
        repo.mkdir()
        git(repo, "init", "-qb", "main")
    doc(other, "item_101_two", "Ready", at(100))  # the number alone fits two repos
    doc(world.repo, "item_101_one", "Done", at(10))
    (world.home / "local" / "projects.yaml").write_text(
        f"projects:\n  - {{name: app, path: {world.repo}}}\n  - {{name: other, path: {other}}}\n"
        f"  - {{name: ui, path: {ui}, planning: app}}\n")
    world.add_run("a", 50, 40, 2.0, project="ui", logics_ref="item_101")
    world.session("drv", [user(60, "item_101", str(ui)), turn(59, "m1")])
    row, = world.json("items")["items"]
    assert (row["project"], row["build_usd"]) == ("app", 2.0) and row["driver_usd"] == pytest.approx(usd, abs=1e-4)


def test_no_run_list_writes_nothing(world):
    doc(world.repo, "item_101_one", "Done", at(100))
    r = world.call("log", cdx_ok=False)
    assert r.returncode != 0 and "cdx runs" in r.stderr and "registry is locked" in r.stderr
    assert not (world.home / "local" / "state" / "item-costs.jsonl").exists()


def test_log_reaches_back_past_a_long_gap(world):
    doc(world.repo, "item_101_one", "Done", at(38 * DAY))
    write_jsonl(world.home / "local" / "state" / "item-costs.jsonl",
                [{"logged_at": at(40 * DAY), "project": "app", "item": "item_100", "commit": "x"}])
    assert world.call("log").returncode == 0
    assert [r["item"] for r in world.logged()] == ["item_100", "item_101"]


def test_runs_that_name_no_single_item_are_summed_once(world):
    doc(world.repo, "item_101_one", "Done", at(10))
    world.add_run("a", 50, 40, 2.0, logics_ref="item_101")
    world.add_run("b", 50, 40, 0.5, label="tidy")
    world.add_run("c", 50, 40, None, label="no transcript")
    assert world.json("items")["unmatched_runs"] == {"runs": 2, "usd": 0.5, "unpriced": 1}
    assert "Runs that name no single item: 2, $0.50 (1 unpriced)" in world.call("log").stdout
    world.call("log")
    assert [(r["runs"], r["usd"]) for r in world.logged("unmatched_runs")] == [(2, 0.5), (0, 0)]


def test_no_price_table_writes_nothing(world):
    doc(world.repo, "item_101_one", "Done", at(100))
    state = world.home / "local" / "state"
    (state / "quota-points.json").write_text("kept")
    r = world.call("log", prices=False)
    assert r.returncode != 0 and "no price table" in r.stderr
    assert (state / "quota-points.json").read_text() == "kept" and not (state / "item-costs.jsonl").exists()


def sample(minutes, h5, wk, account="main"):
    return {"t": (NOW - dt.timedelta(minutes=minutes)).timestamp(), "a": account, "h5": h5, "wk": wk}


def test_quota_rate_uses_all_account_spend_and_skips_resets(world, usd):
    world.add_run("a", 95, 72, 1.0)
    world.add_run("b", 85, 65, 1.0)  # overlaps a: one window
    world.add_run("c", 30, 25, 1.0)
    world.add_run("z", 30, 25, 1.0, account="spare")  # no samples: no figure
    write_jsonl(world.home / "local" / "state" / "limit-samples.jsonl", [
        sample(100, 10, 50), sample(80, 6, 49), sample(70, 100, 49), sample(60, 98, 48),
        sample(35, 90, 48), sample(20, 90, 48)])
    world.session("s", [turn(110, "before", out=9000), turn(90, "m1", out=8000), turn(75, "reset", out=5000),
                        turn(65, "m2", out=4000), turn(50, "between", out=7000), turn(27, "m3", out=3000)])
    acc = world.json("quota")["accounts"]
    assert set(acc) == {"main"} and acc["main"]["runs"] == 3
    h5, wk = acc["main"]["h5"], acc["main"]["wk"]
    assert (h5["points"], h5["samples"]) == (6, 2)  # 4 + 2; the reset step is out
    assert h5["usd_per_point"] == pytest.approx(15 * usd / 6, abs=2e-3)  # m1 + m2 + m3
    assert (wk["points"], wk["samples"]) == (2, 2)
    assert wk["usd_per_point"] == pytest.approx(20 * usd / 2, abs=2e-3)  # the 5h reset step counts here


def test_unpriced_turns_are_counted_and_their_step_left_out(world, usd):
    world.add_run("a", 90, 65, 1.0)
    write_jsonl(world.home / "local" / "state" / "limit-samples.jsonl", [
        sample(100, 10, 50), sample(80, 8, 49), sample(60, 4, 48)])
    world.session("s", [turn(90, "m1", out=2000), turn(70, "m2", model="claude-unknown-9")])
    acc = world.json("quota")["accounts"]["main"]
    assert acc["unpriced_turns"] == 1
    assert (acc["h5"]["points"], acc["h5"]["usd_per_point"]) == (2, pytest.approx(usd, abs=1e-3))
    assert "1 unpriced turns" in world.call("quota").stdout
