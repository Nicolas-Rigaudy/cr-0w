"""Shared registry of child sessions and runs (item_411): bin/crow_children.py and bin/crow-children."""
import json
import os
import stat
import sys
from datetime import datetime, timedelta, timezone

import pytest
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_children as cc  # noqa: E402

RUNS = {"runs": []}


@pytest.fixture
def cdx(tmp_path, monkeypatch):
    """A fake `cdx runs --json` answering from the dict the test fills; PATH carries it for the CLI too."""
    d = tmp_path / "fakebin"
    d.mkdir()
    rows = tmp_path / "runs.json"
    rows.write_text(json.dumps(RUNS))
    f = d / "cdx"
    f.write_text(f"#!/bin/sh\n[ \"$1\" = runs ] && cat {rows} || echo '{{}}'\n")
    f.chmod(f.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", f"{d}:{os.environ['PATH']}")

    def set_runs(*items):
        rows.write_text(json.dumps({"runs": list(items)}))
    return set_runs


def test_parent_is_the_calling_cdx_launch_or_an_override():
    env = {"CROW_SESSION_ACCOUNT": "main", "CDX_AGENT_PID": "4242", "CLAUDE_CODE_SESSION_ID": "abc"}
    assert cc.parent_of(env) == {"parent": "main@4242", "parent_session": "abc"}
    assert cc.parent_of({**env, "CROW_PARENT": "core"})["parent"] == "core"
    assert cc.parent_of({})["parent"] == "owner"


# AC1 + AC2: a dispatched run is listed with its task and end state, then moves to done once cdx ends it.
def test_a_run_moves_from_working_to_done(tmp_path, cdx):
    st = tmp_path / "state"
    cc.add("run", "demo", "Build item_001", "item_001 closed", "main", child_id="run-1", state=st,
           env={"CROW_PARENT": "main@1"})
    cdx({"run_id": "run-1", "started_at": "2026-12-09T10:00:00Z", "ended_at": None, "exit_code": None})
    (kid,) = cc.refresh(st)["children"].values()
    assert (kid["state"], kid["live"], kid["parent"], kid["end_state"]) == ("working", True, "main@1", "item_001 closed")
    cdx({"run_id": "run-1", "started_at": "2026-12-09T10:00:00Z", "ended_at": "2026-12-09T11:00:00Z", "exit_code": 0})
    (kid,) = cc.refresh(st)["children"].values()
    assert (kid["state"], kid["live"]) == ("done", False)
    assert kid["last_event"] == "done at 2026-12-09T11:00:00Z"


def test_a_stopped_or_failed_run_says_so(tmp_path, cdx):
    st = tmp_path / "state"
    for rid in ("run-a", "run-b"):
        cc.add("run", "demo", "t", child_id=rid, state=st)
    (st / "runs-stopped.json").write_text(json.dumps(["run-a"]))
    cdx({"run_id": "run-a", "ended_at": "x", "exit_code": 143}, {"run_id": "run-b", "ended_at": "x", "exit_code": 1})
    kids = cc.refresh(st)["children"]
    assert (kids["run-a"]["state"], kids["run-b"]["state"]) == ("stopped", "failed")


def test_a_session_follows_its_cdx_launch_record(tmp_path):
    st, proc = tmp_path / "state", tmp_path / "proc"
    env = {"CDX_PROFILES": str(tmp_path / "profiles")}
    launches = tmp_path / "state" / "agents" / "launches"  # cdx_agents_dir: <profiles>/../state/agents
    launches.mkdir(parents=True)
    kid = cc.add("session", "demo", "fix it", "show the diff", "spare", state=st)
    (proc / "900").mkdir(parents=True)  # the claude process carries the child id and its launch pid
    (proc / "900" / "environ").write_bytes(f"CROW_CHILD_ID={kid['id']}\0CDX_AGENT_PID=777\0".encode())
    (proc / "777").mkdir()
    (launches / "spare@777.json").write_text(json.dumps({"pid": 777, "state": "waiting", "reason": "permission"}))
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["state"], got["launch_pid"], got["live"]) == ("waiting", 777, True)
    assert got["last_event"].startswith("waiting: permission")
    (proc / "777").rmdir()
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["state"], got["live"]) == ("ended", False)


def test_finished_children_leave_after_a_week(tmp_path, cdx):
    st = tmp_path / "state"
    cc.add("run", "demo", "t", child_id="old", state=st)
    doc = cc.read(st)
    old = (datetime.now(timezone.utc) - timedelta(days=cc.KEEP_DAYS + 1)).isoformat()
    doc["children"]["old"].update(live=False, state="done", updated_at=old)
    cc.path(st).write_text(json.dumps(doc))
    assert cc.refresh(st)["children"] == {}


# AC3: `crow children --json` and the section crow-core serves (`crow-children json`) are the same document.
def test_list_json_and_core_section_match(hub, cdx):
    st = hub[0] / "local" / "state"
    cc.add("run", "demo", "t", "e", "main", child_id="run-1", state=st)
    a = run(hub, "crow", "children", "--json")
    b = run(hub, "crow-children", "json")
    assert a.returncode == 0 and b.returncode == 0, a.stderr + b.stderr
    assert json.loads(a.stdout) == json.loads(b.stdout)
    assert json.loads(b.stdout)["children"][0]["id"] == "run-1"
    assert "run-1" in run(hub, "crow", "children").stdout


# item_413: every instruction to a child lands in its registry entry.
def test_an_instruction_updates_last_event(tmp_path):
    st = tmp_path / "state"
    cc.add("run", "demo", "t", child_id="run-1", state=st)
    assert cc.note_event("run-1", "told to rebase", state=st)
    assert cc.read(st)["children"]["run-1"]["last_event"].startswith("told to rebase (")
    assert not cc.note_event("nope", "x", state=st)


# item_413 AC4: two live children or past 75% of the 5h window refuses the launch.
def test_admission_refuses_past_two_live_or_75_pct(tmp_path):
    st = tmp_path / "state"
    assert cc.admit("main", used_pct=10, state=st) is None
    cc.add("run", "demo", "t", account="main", child_id="a", state=st)
    cc.add("run", "demo", "t", account="other", child_id="b", state=st)
    assert cc.admit("main", used_pct=10, state=st) is None
    cc.add("session", "demo", "t", account="main", child_id="c", state=st)
    assert "2 live children" in cc.admit("main", used_pct=10, state=st)
    assert cc.admit("other", used_pct=75, state=st) is None
    assert "76% of its 5h window" in cc.admit("other", used_pct=76, state=st)


def test_drain_keeps_refused_launches_and_drops_the_rest(tmp_path):
    st = tmp_path / "state"
    ok = cc.enqueue("run", "demo", "main", ["ok"], "full", state=st)
    again = cc.enqueue("run", "demo", "main", ["again"], "full", state=st)
    seen = []

    class Done:
        def __init__(self, rc):
            self.returncode = rc

    def fake(argv, env=None, **_):
        seen.append((argv[0], env["CROW_LAUNCH_QUEUED"]))
        return Done(0 if argv == ["ok"] else cc.QUEUED_EXIT)
    ran = cc.drain(st, run=fake)
    assert ran == [{"id": ok["id"], "rc": 0}, {"id": again["id"], "rc": cc.QUEUED_EXIT}]
    assert seen == [("ok", ok["id"]), ("again", again["id"])]
    assert [e["id"] for e in cc.queued(st)] == [again["id"]]


# item_415 AC1: the front desk messages a live child through its launch, labelled as an agent.
def test_send_to_a_live_child_records_the_message(tmp_path, monkeypatch):
    monkeypatch.delenv("CROW_CDX", raising=False)
    st, calls = tmp_path / "state", []

    class Done:
        returncode, stdout, stderr = 0, "{}", ""

    def fake(cmd, input=None, **_):
        calls.append((cmd, input))
        return Done()
    cc.add("session", "demo", "t", account="acct", child_id="k1", state=st, launch_pid=4242)
    ok, msg = cc.send_to("k1", "status?\nmore", "butler", state=st, run=fake)
    assert ok and msg == "sent to k1"
    assert calls == [(["cdx", "send", "acct", "--pid", "4242", "--from", "butler", "-", "--json"], "status?\nmore")]
    assert cc.read(st)["children"]["k1"]["last_event"].startswith("butler: status? (")
    assert cc.send_to("nope", "x", "butler", state=st, run=fake) == (False, "unknown child nope")
    doc = cc.read(st)
    doc["children"]["k1"]["live"] = False
    cc.path(st).write_text(json.dumps(doc))
    assert cc.send_to("k1", "x", "butler", state=st, run=fake) == (False, "child k1 is not live")
    assert len(calls) == 1


def test_cli_send_refuses_an_unknown_child(hub):
    r = run(hub, "crow-children", "send", "--id", "nope", "--text", "hi", "--from", "butler", "--json")
    assert r.returncode == 1
    assert json.loads(r.stdout.strip().splitlines()[-1])["ok"] is False


def test_cli_admit_enqueue_queue_and_event(hub):
    st = hub[0] / "local" / "state"
    for i in range(2):
        cc.add("run", "demo", "t", account="main", child_id=f"r{i}", state=st)
    r = run(hub, "crow-children", "admit", "--account", "main", "--used-pct", "10")
    assert r.returncode == cc.QUEUED_EXIT and "live children" in r.stdout
    assert run(hub, "crow-children", "admit", "--account", "spare", "--used-pct", "10").returncode == 0
    r = run(hub, "crow-children", "enqueue", "--kind", "run", "--project", "demo", "--account", "main",
            "--why", "full", "--", "true")
    assert r.returncode == 0, r.stderr
    qid = r.stdout.strip()
    q = json.loads(run(hub, "crow", "children", "queue", "--json").stdout)["queued"]
    assert [e["id"] for e in q] == [qid] and q[0]["argv"] == ["true"]
    assert run(hub, "crow", "children", "event", "--id", "r0", "--text", "go on").returncode == 0
    assert cc.read(st)["children"]["r0"]["last_event"].startswith("go on")
    d = run(hub, "crow-children", "drain")
    assert json.loads(d.stdout)["ran"] == [{"id": qid, "rc": 0}]
    assert cc.queued(st) == []
