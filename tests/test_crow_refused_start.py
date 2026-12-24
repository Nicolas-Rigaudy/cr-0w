"""item_555: a start refused for a busy checkout waits its turn; one that fails for good stays as a failed row."""
import json
import os
import subprocess
import sys

import pytest
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_children as cc
import crow_queue as q
from test_crow_dispatch_cwd_model import _args, cr  # noqa: F401  cr is a fixture


@pytest.fixture
def disp(cr, tmp_path, monkeypatch):  # noqa: F811
    """dispatch() with room on the account; .runs is what works now, .started what cdx got."""
    st = tmp_path / "state"
    monkeypatch.setattr(cr, "STATE", st)
    monkeypatch.setattr(cr, "PROMPTS", st / "prompts")
    monkeypatch.setattr(cr, "LEDGER", st / "dispatch.jsonl")
    monkeypatch.setattr(cr, "admit_or_queue", lambda a, acct: [])
    monkeypatch.setattr(cr, "running_runs", lambda: cr.runs)
    monkeypatch.setattr(cr.sys, "argv", ["crow-runs", "dispatch", "repo", "t"])
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 0, "", ""))
    monkeypatch.delenv("CROW_LAUNCH_QUEUED", raising=False)
    cr.runs, cr.repo, cr.st = [], str(tmp_path / "repo"), st
    return cr


def start(disp, label, **kw):
    disp.sys.argv[3] = label
    with pytest.raises(SystemExit) as e:
        disp.start_run(_args(**{"label": label, "dry_run": False, "json": True, "over_cap": False, "no_queue": False,
                                "by": "manual", "when": "next", "profile": None, "scope": None, "worktree": None,
                                "notes": False, "mission_kind": None, "shared_checkout": False, **kw}))
    return e.value.code


def test_a_busy_checkout_queues_the_start_and_names_the_run(disp, capsys):
    disp.runs = [{"run_id": "r1", "cwd": disp.repo, "label": "first"}]
    assert start(disp, "second") == 0
    assert json.loads(capsys.readouterr().out)["queued"] is True
    (e,) = cc.queued(disp.st)
    assert e["why"] == f"waits for first to leave {disp.repo}"


def test_a_caller_that_tracks_its_run_still_gets_the_refusal(disp, capsys):
    disp.runs = [{"run_id": "r1", "cwd": disp.repo, "label": "first"}]
    for kw in ({"no_queue": True}, {"mission": "m1"}):
        assert start(disp, "x", **kw) == 1
        assert json.loads(capsys.readouterr().out)["error"]["code"] == "cwd_busy"
    assert cc.queued(disp.st) == []


def test_a_new_start_does_not_pass_one_that_waits(disp):
    disp.runs = [{"run_id": "r1", "cwd": disp.repo, "label": "first"}]
    start(disp, "second")
    disp.runs = []
    assert start(disp, "third") == 0
    second, third = cc.queued(disp.st)
    assert third["why"] == f"waits for second to leave {disp.repo}"
    assert cc.checkout_ahead(disp.repo, second["id"], state=disp.st) == []
    assert cc.checkout_ahead(disp.repo, third["id"], state=disp.st) == ["second"]
    assert cc.checkout_ahead(disp.repo, None, when="now", state=disp.st) == []
    assert cc.checkout_ahead("/other", None, state=disp.st) == []


def test_a_drain_re_run_stays_queued(disp, monkeypatch, capsys):
    monkeypatch.setenv("CROW_LAUNCH_QUEUED", "q-1")
    disp.runs = [{"run_id": "r1", "cwd": disp.repo, "label": "first"}]
    assert start(disp, "second") == cc.QUEUED_EXIT
    assert "still queued: waits for first" in capsys.readouterr().err


def test_a_start_that_waits_for_its_checkout_holds_no_other_project(tmp_path):
    e = cc.enqueue("run", "demo", "main", ["x"], cc.checkout_wait(["first"], "/src/demo"), state=tmp_path)
    assert cc.manual_waiting("main", tmp_path) is None
    with q.locked(tmp_path) as items:
        items[0]["why"] = "main has 2 of 2 run slots busy"
    assert e["id"] in cc.manual_waiting("main", tmp_path)


def test_two_starts_behind_one_run_go_in_order_across_restarts(tmp_path):
    for n in "12":
        cc.enqueue("run", "demo", "main", ["dispatch", "demo", n], "x", state=tmp_path)
    busy, started = ["0"], []

    def fake(argv, env=None, **_):
        if busy or cc.checkout_ahead("/src", env["CROW_LAUNCH_QUEUED"], state=tmp_path):
            err = "crow: still queued: " + cc.checkout_wait(busy or ["earlier"], "/src")
            return subprocess.CompletedProcess(argv, cc.QUEUED_EXIT, "", err)
        started.append(argv[2])
        busy.append(argv[2])
        return subprocess.CompletedProcess(argv, 0, "", "")
    for _ in range(3):  # each drain is its own process: the file is all it knows
        cc.drain(tmp_path, run=fake)
        busy.clear()
    cc.drain(tmp_path, run=fake)
    assert started == ["1", "2"] and q.entries(state=tmp_path) == []


def test_a_final_failure_is_a_failed_row_and_retry_queues_it_again(tmp_path):
    st = tmp_path / "local" / "state"
    e = cc.enqueue("run", "demo", "main", ["dispatch", "demo", "wire-it"], "x", state=st)
    calls = []

    def fake(argv, **_):
        calls.append(argv)
        out = json.dumps({"ok": False, "error": {"code": "unlanded_work", "message": "work on a branch"}})
        return subprocess.CompletedProcess(argv, 1 if len(calls) == 1 else 0, out, "")
    cc.drain(st, run=fake)
    cc.drain(st, run=fake)
    (row,) = q.entries(state=st)
    assert len(calls) == 1 and row["failed"] and row["last_error"] == "work on a branch"

    def cli(*args):
        return subprocess.run([sys.executable, str(BIN / "crow-queue"), *args], capture_output=True, text=True,
                              env={**os.environ, "CROW_HOME": str(tmp_path)}, check=False)
    assert "wire-it: FAILED: work on a branch" in cli("list").stdout
    assert cli("retry", e["id"]).returncode == 0
    assert cli("retry", e["id"]).returncode == 1  # queued again: nothing to retry
    cc.drain(st, run=fake)
    assert len(calls) == 2 and q.entries(state=st) == [] and e["id"] not in cc.read(st)["children"]
