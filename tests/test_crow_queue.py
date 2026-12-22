"""The one queue file (item_525): order, adding, the drain, and the migration from the three old files."""
import json
import pathlib
import subprocess
import sys
from datetime import datetime

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "bin"))
import crow_children as cc
import crow_queue as q

NOW = datetime.fromisoformat("2026-12-22T18:00:00+01:00")
LAUNCH = {"id": "q-1", "kind": "run", "project": "demo", "account": "main", "argv": ["crow-runs", "dispatch", "demo", "x"],
          "cwd": "/tmp", "why": "main already runs 2 live children (max 2)", "queued_at": "2026-12-22T17:00:00+00:00"}
TONIGHT = {"id": "sched-1", "project": "demo", "ref": "item_1", "title": "item_1", "when": "tonight",
           "next": "2026-12-22T23:00:00+01:00", "created": "2026-12-22T18:00:00+01:00"}
DAILY = {"id": "sched-2", "project": "demo", "prompt": "checks", "title": "checks", "when": "daily", "at": "09:00",
         "next": "2026-12-23T09:00:00+01:00", "created": "2026-12-22T18:00:00+01:00", "last_run": "r0"}


@pytest.fixture
def st(tmp_path):
    """A state dir with an entry in each old file."""
    st = tmp_path / "local" / "state"
    (st / "schedule").mkdir(parents=True)
    (st / "afk" / "queued").mkdir(parents=True)
    (st / "launch-queue.json").write_text(json.dumps([LAUNCH]))
    (st / "schedule" / "starts.json").write_text(json.dumps({"starts": [TONIGHT, DAILY]}))
    (st / "afk" / "queue.md").write_text("# Night\n| # | job | state |\n|---|---|---|\n| 1 | job-a.md | done 1234 |\n"
                                         "| 2 | job-b.md | |\n| 3 | job-gone.md | |\n")
    for j in ("job-a.md", "job-b.md", "queued/job-c.md"):
        (st / "afk" / j).write_text("x")
    return st


def old_files(st):
    return [p for p in ("launch-queue.json", "schedule/starts.json", "afk/queue.md") if (st / p).exists()]


# AC1: each old entry is in the queue with what starts it, and the old files are gone.
def test_migrate_moves_every_entry(st):
    dry = q.migrate(st, dry_run=True)
    assert len(dry["added"]) == 5 and len(old_files(st)) == 3 and not q.path(st).exists()
    out = q.migrate(st)
    assert old_files(st) == []
    items = {e["id"]: e for e in q.load(q.path(st))}
    assert items["q-1"] == {**LAUNCH, "type": "launch", "by": "manual", "when": "next"}
    assert items["sched-1"]["not_before"] == TONIGHT["next"] and items["sched-1"]["type"] == "start"
    assert (items["sched-2"]["when"], items["sched-2"]["at"], items["sched-2"]["last_run"]) == ("daily", "09:00", "r0")
    assert [e["job"] for e in q.entries("job", st)] == ["job-b.md", "queued/job-c.md"]
    kept = pathlib.Path(out["backup"])
    assert json.loads((kept / "launch-queue.json").read_text()) == [LAUNCH] and (kept / "queue.md").exists()
    again = q.migrate(st)
    assert again["added"] == [] and len(q.entries(state=st)) == 5


# AC1: the migrated launch starts as before: the drain runs its argv in its folder.
def test_a_migrated_launch_drains_as_before(st):
    q.migrate(st)
    calls = []

    def run(argv, **kw):
        calls.append((argv, kw["cwd"], kw["env"]["CROW_LAUNCH_QUEUED"]))
        return subprocess.CompletedProcess(argv, 0, "", "")

    assert cc.drain(st, run) == [{"id": "q-1", "rc": 0}]
    assert calls == [(LAUNCH["argv"], "/tmp", "q-1")]
    assert cc.queued(st) == [] and len(q.entries(state=st)) == 4  # starts and jobs are not the drain's


def test_migrate_leaves_a_prose_queue_md_and_adds_no_job_from_it(st):
    (st / "afk" / "queue.md").write_text("## Lane A\n539, 540\n")
    out = q.migrate(st)
    assert old_files(st) == ["afk/queue.md"] and out["notes"]
    assert [e["job"] for e in q.entries("job", st)] == ["queued/job-c.md"]


def test_without_a_queue_md_only_the_first_migration_reads_the_job_files(st):
    (st / "afk" / "queue.md").unlink()
    q.migrate(st)
    assert [e["job"] for e in q.entries("job", st)] == ["job-a.md", "job-b.md", "queued/job-c.md"]
    q.drop("job:job-a.md", st)
    assert q.migrate(st)["added"] == []


def test_a_broken_old_file_stops_the_migration_before_any_change(st):
    (st / "launch-queue.json").write_text("[{")
    with pytest.raises(ValueError):
        q.migrate(st)
    assert len(old_files(st)) == 3 and not q.path(st).exists()


# The way back: old entries return as they were, with what was queued since.
def test_rollback_restores_the_old_files(st):
    q.migrate(st)
    new = cc.enqueue("run", "demo", "main", ["true"], "full", state=st)
    now = q.add("demo", ref="item_7", when="now", state=st, now=NOW)
    out = q.rollback(st)
    launches = json.loads((st / "launch-queue.json").read_text())
    assert launches[0] == LAUNCH and [e["id"] for e in launches] == ["q-1", new["id"]]
    starts = json.loads((st / "schedule" / "starts.json").read_text())["starts"]
    by_id = {s["id"]: s for s in starts}
    assert by_id["sched-1"] == TONIGHT and by_id["sched-2"] == DAILY
    assert by_id[now["id"]]["when"] == "tonight" and by_id[now["id"]]["next"] and out["notes"]
    assert "| 2 | job-b.md | |" in (st / "afk" / "queue.md").read_text()
    assert not q.path(st).exists() and (pathlib.Path(out["backup"]) / "queue.json").exists()
    q.migrate(st)
    assert len(q.entries(state=st)) == 7


# AC3: a manual launch runs before the auto ones queued earlier; now goes first.
def test_drain_runs_manual_before_auto(tmp_path):
    for name, kw in (("auto", {"by": "auto"}), ("manual", {}), ("now", {"when": "now"})):
        cc.enqueue("run", "demo", "main", [name], "full", state=tmp_path, **kw)
    ran = []
    cc.drain(tmp_path, lambda argv, **kw: ran.append(argv[0]) or subprocess.CompletedProcess(argv, 0, "", ""))
    assert ran == ["now", "manual", "auto"]


# AC3: an auto launch does not take a free place a manual one is queued for.
def test_auto_waits_behind_a_manual_launch_for_the_same_account(tmp_path):
    cc.enqueue("run", "demo", "main", ["x"], "full", state=tmp_path, by="auto")
    assert cc.manual_waiting("main", tmp_path) is None
    e = cc.enqueue("run", "demo", "main", ["x"], "main already runs 2 live children (max 2)", state=tmp_path)
    assert e["id"] in cc.manual_waiting("main", tmp_path) and cc.manual_waiting("spare", tmp_path) is None
    # Refused again for its folder only: it no longer holds the account.
    cc.drain(tmp_path, lambda argv, **kw: subprocess.CompletedProcess(
        argv, cc.QUEUED_EXIT, "", "crow: still queued: child a already works in /x: use a worktree or wait\n"))
    assert cc.manual_waiting("main", tmp_path) is None


def test_add_checks_and_times(tmp_path):
    st = tmp_path / "local" / "state"
    assert "not_before" not in q.add("demo", ref="item_1", state=st, now=NOW)
    assert q.add("demo", ref="item_2", when="tonight", state=st, now=NOW)["not_before"] == "2026-12-22T23:00:00+01:00"
    late = NOW.replace(hour=2)
    assert q.add("demo", ref="item_3", when="tonight", state=st, now=late)["not_before"] == late.isoformat()
    assert q.add("demo", prompt="p", when="daily", at="09:00", state=st, now=NOW)["not_before"] == "2026-12-23T09:00:00+01:00"
    for bad in ({"ref": "item_1"}, {"ref": "x"}, {}, {"ref": "item_9", "when": "daily"}, {"ref": "item_9", "at": "09:00"},
                {"ref": "item_9", "by": "agent"}, {"job": "job-none.md"}, {"job": "../x.md"}):
        with pytest.raises(ValueError):
            q.add("demo", state=st, now=NOW, **bad)
    q.path(st).write_text("{")
    with pytest.raises(ValueError):
        q.add("demo", ref="item_5", state=st, now=NOW)
    assert q.path(st).read_text() == "{"  # a broken queue is never written over


# AC2: only the migration knows the three old files.
def test_no_reader_or_writer_of_the_old_files_is_left():
    names = ("launch-queue", "starts.json", "queue.md", "launch_queue")
    files = [p for p in (ROOT / "bin").iterdir() if p.is_file()]
    for d, pats in (("tools/crow-core", ("*.go", "*.md")), ("tools/nest/src", ("*.ts", "*.tsx")), ("skills", ("*.md",)),
                    ("runbooks", ("*.md",)), ("modules", ("*.yaml",))):
        files += [p for pat in pats for p in (ROOT / d).rglob(pat)]
    hits = [str(p.relative_to(ROOT)) for p in files
            if any(n in p.read_text(errors="ignore") for n in names)]
    assert sorted(hits) == ["bin/crow_queue.py", "runbooks/core-service.md"]  # the runbook says how to migrate and undo
