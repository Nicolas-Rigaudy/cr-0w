"""Shared registry of child sessions and runs (item_411): bin/crow_children.py and bin/crow-children."""
import json
import os
import stat
import sys
from datetime import UTC, datetime, timedelta

import pytest
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_children as cc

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
    assert (got["state"], got["live"]) == ("done", False)


def test_finished_children_leave_after_a_week(tmp_path, cdx):
    st = tmp_path / "state"
    cc.add("run", "demo", "t", child_id="old", state=st)
    doc = cc.read(st)
    old = (datetime.now(UTC) - timedelta(days=cc.KEEP_DAYS + 1)).isoformat()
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
def test_admission_refuses_past_75_pct_and_only_warns_on_live_sessions(tmp_path):
    st = tmp_path / "state"
    assert cc.admit("main", used_pct=10, state=st) is None
    assert cc.crowded("main", 1) is None
    assert "main already runs 2 live sessions (max 2)" in cc.crowded("main", 2)
    assert cc.crowded("main", 2, 3) is None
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


# item_437: hand-offs queued behind a busy checkout start in order; a failed re-run keeps its reason.
def test_queued_hand_offs_start_in_order_and_a_failure_keeps_its_reason(tmp_path):
    st = tmp_path / "state"
    tree = str(tmp_path)
    cc.add("session", "demo", "busy", account="main", child_id="owner", cwd=tree, state=st)
    first = cc.enqueue("session", "demo", "main", ["handoff", "1"], "busy tree", cwd=tree, state=st)
    second = cc.enqueue("session", "demo", "main", ["handoff", "2"], "busy tree", cwd=tree, state=st)
    broken = cc.enqueue("session", "demo", "main", ["handoff", "3"], "busy tree", cwd=tree, state=st)
    started = []

    class Done:
        def __init__(self, rc, err=""):
            self.returncode, self.stderr, self.stdout = rc, err, ""

    def fake(argv, env=None, **_):
        if argv[1] == "3":
            return Done(1, "crow: no terminal backend\ncrow: launch refused")
        if cc.admit("main", used_pct=0, state=st, cwd=tree):
            return Done(cc.QUEUED_EXIT)
        cc.add("session", "demo", argv[1], account="main", child_id="c" + argv[1], cwd=tree, state=st)
        started.append(argv[1])
        return Done(0)

    assert [r["rc"] for r in cc.drain(st, run=fake)][:2] == [cc.QUEUED_EXIT, cc.QUEUED_EXIT]
    assert [e["id"] for e in cc.queued(st)] == [first["id"], second["id"]]
    failed = cc.read(st)["children"][broken["id"]]
    assert failed["state"] == "failed" and not failed["live"]
    assert "rc 1" in failed["last_event"] and "launch refused" in failed["last_event"]
    assert broken["id"] in cc.events_path(st).read_text()
    cc.drop("owner", state=st)
    cc.drain(st, run=fake)
    assert started == ["1"] and [e["id"] for e in cc.queued(st)] == [second["id"]]
    cc.drop("c1", state=st)
    cc.drain(st, run=fake)
    assert started == ["1", "2"] and cc.queued(st) == []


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


# item_449 AC2 + AC3: a session started from core is reachable by child_send, then turns ended with its launch.
def test_a_session_started_from_core_takes_child_send_then_ends(tmp_path, monkeypatch):
    monkeypatch.delenv("CROW_CDX", raising=False)
    st, proc, calls = tmp_path / "state", tmp_path / "proc", []
    env = {"CDX_PROFILES": str(tmp_path / "profiles")}
    (tmp_path / "state" / "agents" / "launches").mkdir(parents=True)
    kid = cc.add("session", "demo", "live session", account="acct", state=st, env={"CROW_PARENT": "butler"})
    assert kid["parent"] == "butler"
    (proc / "900").mkdir(parents=True)
    (proc / "900" / "environ").write_bytes(f"CROW_CHILD_ID={kid['id']}\0CDX_AGENT_PID=777\0".encode())
    (proc / "777").mkdir()
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["launch_pid"], got["live"]) == (777, True)

    class Done:
        returncode, stdout, stderr = 0, "{}", ""

    def fake(cmd, input=None, **_):
        calls.append((cmd, input))
        return Done()
    assert cc.send_to(kid["id"], "status?", "butler", state=st, run=fake)[0]
    assert calls == [(["cdx", "send", "acct", "--pid", "777", "--from", "butler", "-", "--json"], "status?")]
    (proc / "777").rmdir()
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["state"], got["live"]) == ("done", False)


def test_cli_send_refuses_an_unknown_child(hub):
    r = run(hub, "crow-children", "send", "--id", "nope", "--text", "hi", "--from", "butler", "--json")
    assert r.returncode == 1
    assert json.loads(r.stdout.strip().splitlines()[-1])["ok"] is False


def test_cli_admit_enqueue_queue_and_event(hub):
    st = hub[0] / "local" / "state"
    cc.add("run", "demo", "t", account="main", child_id="r0", state=st)
    r = run(hub, "crow-children", "admit", "--account", "main", "--used-pct", "80")
    assert r.returncode == cc.QUEUED_EXIT and "5h window" in r.stdout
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


# -- child events on a real state change (item_530) ------------------------------------------------

@pytest.fixture
def session(tmp_path, monkeypatch):
    """One live child session in tmux `crow-demo`, detached. cdx(...) writes its launch record and refreshes."""
    st, proc = tmp_path / "state", tmp_path / "proc"
    env = {"CDX_PROFILES": str(tmp_path / "profiles")}
    launches = tmp_path / "state" / "agents" / "launches"
    launches.mkdir(parents=True)
    (proc / "777").mkdir(parents=True)
    kid = cc.add("session", "demo", "t", "", "spare", state=st)
    with cc._locked(st) as doc:
        doc["children"][kid["id"]]["launch_pid"] = 777
    attached = set()
    monkeypatch.setattr(cc.crow_term, "tmux_sessions_by_pid", lambda: {777: "crow-demo"})
    monkeypatch.setattr(cc.crow_term, "tmux_attached", lambda: attached)

    class S:
        state, id = st, kid["id"]
        stamp = 0

        def cdx(self, state, reason=None, stamp=None):
            S.stamp = stamp or S.stamp + 1  # cdx moves updated_at on every write
            (launches / "spare@777.json").write_text(json.dumps(
                {"pid": 777, "state": state, "reason": reason, "updated_at": f"2026-12-22T16:00:{S.stamp:02d}Z"}))
            return cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]

        def events(self):
            p = cc.events_path(st)
            return [json.loads(x) for x in p.read_text().splitlines()] if p.exists() else []

        def age(self, state, **delta):
            """Move the last notice of state into the past."""
            with cc._locked(st) as doc:
                n = doc["children"][kid["id"]]["notices"][state]
                n["at"] = (datetime.fromisoformat(n["at"]) - timedelta(**delta)).isoformat()

    s = S()
    s.attached, s.proc, s.env = attached, proc, env
    return s


def test_a_refreshed_timestamp_with_the_same_state_sends_nothing(session):
    for _ in range(5):
        session.cdx("waiting", "permission_prompt")
    (ev,) = session.events()
    assert (ev["key"], ev["account"], ev["launch_pid"]) == (f"{session.id}:waiting", "spare", 777)


def test_idle_then_idle_prompt_is_one_state(session):
    session.cdx("done")
    assert session.cdx("waiting", "idle_prompt")["state"] == "idle"
    session.age("idle", hours=5)
    session.cdx("waiting", "idle_prompt")
    assert [e["state"] for e in session.events()] == ["idle"]


def test_a_session_the_owner_is_in_gets_no_idle_event(session):
    session.attached.add("crow-demo")
    session.cdx("done")
    session.cdx("waiting", "idle_prompt")
    assert session.events() == []
    session.cdx("failed", "turn failed")  # a failure is still news
    assert [e["state"] for e in session.events()] == ["failed"]


def test_a_permission_prompt_is_sent_while_the_owner_is_attached_or_an_ask_is_open(session):
    session.attached.add("crow-demo")
    ask = session.state / "asks" / "a1" / "ask.json"
    ask.parent.mkdir(parents=True)
    ask.write_text(json.dumps({"state": "open", "session": {"account": "spare", "pid": 777}}))
    session.cdx("waiting", "permission_prompt")
    assert [e["state"] for e in session.events()] == ["waiting"]


@pytest.mark.parametrize("state", ["failed", "limit"])
@pytest.mark.parametrize("after", ["exit", "idle_prompt"])
def test_a_second_failure_inside_the_backoff_is_sent_at_once(session, state, after):
    session.cdx(state, "turn failed")
    session.cdx("working")
    session.cdx(state, "turn failed")
    if after == "exit":
        (session.proc / "777").rmdir()
        cc.refresh(session.state, proc=str(session.proc), env=session.env)
    else:
        session.cdx("waiting", "idle_prompt")
    assert [e["state"] for e in session.events()][:2] == [state, state]


def test_the_same_failure_with_the_same_timestamp_is_sent_once(session):
    session.cdx("failed", "turn failed", stamp=5)
    with cc._locked(session.state) as doc:  # crow-supervise moved the child; cdx still holds the old record
        cc._set(doc["children"][session.id], "working", "retry")
    session.cdx("failed", "turn failed", stamp=5)
    assert len(session.events()) == 1
    session.cdx("working")
    session.cdx("failed", "turn failed")  # a new timestamp is a new failure
    assert len(session.events()) == 2


def test_two_different_blocks_are_two_events(session):
    session.cdx("waiting", "permission_prompt")
    session.cdx("working")
    session.cdx("waiting", "elicitation_dialog")
    session.cdx("waiting", "permission_prompt")  # back inside its own backoff
    assert ["permission_prompt" in e["text"] for e in session.events()] == [True, False]


def test_a_new_block_without_a_turn_in_between_is_sent(session):
    session.cdx("waiting", "permission_prompt")
    session.cdx("waiting", "elicitation_dialog")
    assert len(session.events()) == 2


def test_tmux_is_read_once_per_refresh(session, monkeypatch):
    reads = []
    monkeypatch.setattr(cc.crow_term, "tmux_sessions_by_pid", lambda: reads.append(1) or {777: "crow-demo"})
    other = cc.add("session", "demo", "t2", "", "spare", state=session.state)
    with cc._locked(session.state) as doc:
        doc["children"][other["id"]]["launch_pid"] = 777
    session.cdx("done")
    assert len(session.events()) == 2 and len(reads) == 1


def test_a_session_outside_tmux_is_the_owners_own_window(session, monkeypatch):
    monkeypatch.setattr(cc.crow_term, "tmux_sessions_by_pid", dict)
    session.cdx("done")
    assert session.events() == []


def test_a_held_event_goes_out_once_the_owner_leaves(session):
    session.attached.add("crow-demo")
    session.cdx("done")
    session.attached.clear()
    session.cdx("done")
    session.cdx("done")
    assert [e["state"] for e in session.events()] == ["idle"]


def test_a_session_waiting_on_its_own_ask_gets_no_idle_event(session):
    ask = session.state / "asks" / "a1" / "ask.json"
    ask.parent.mkdir(parents=True)
    body = {"state": "open", "session": {"account": "spare", "pid": 777}}
    ask.write_text(json.dumps(body))
    session.cdx("done")
    assert session.events() == []
    ask.write_text(json.dumps({**body, "session": {"account": "spare", "pid": 778}}))  # another session's ask
    session.cdx("done")
    assert len(session.events()) == 1


def test_a_flipping_state_backs_off(session):
    def flip():
        session.cdx("working")
        session.cdx("waiting", "permission_prompt")
        return len(session.events())

    assert [flip(), flip()] == [1, 1]
    for n, (early, late) in enumerate([(9, 2), (29, 2), (59, 2), (59, 2)], start=2):
        session.age("waiting:permission_prompt", minutes=early)
        assert flip() == n - 1, f"notice {n} came early"
        session.age("waiting:permission_prompt", minutes=late)
        assert flip() == n
    session.age("waiting:permission_prompt", hours=3)  # a long quiet spell starts the count over
    assert flip() == 6
    session.age("waiting:permission_prompt", minutes=11)
    assert flip() == 7


def test_a_backed_off_state_that_holds_is_still_announced(session):
    session.cdx("waiting", "permission_prompt")
    session.cdx("working")
    session.cdx("waiting", "permission_prompt")
    assert len(session.events()) == 1
    session.age("waiting:permission_prompt", minutes=11)
    session.cdx("waiting", "permission_prompt")
    assert len(session.events()) == 2


# item_489: relaunch chain, live copies of one subject.
def fake_session(proc, home, pid, launch, account, sid, **env):
    (proc / str(pid)).mkdir(parents=True)
    (proc / str(launch)).mkdir(exist_ok=True)
    kv = {"HOME": str(home), "CDX_SESSION_NAME": account, "CDX_AGENT_PID": str(launch), **env}
    (proc / str(pid) / "environ").write_bytes("".join(f"{k}={v}\0" for k, v in kv.items()).encode())
    (proc / str(pid) / "cmdline").write_bytes(b"claude\0")
    (home / ".claude/sessions").mkdir(parents=True, exist_ok=True)
    (home / ".claude/sessions" / f"{pid}.json").write_text(json.dumps({"sessionId": sid}))


def test_the_refusal_names_the_end_of_the_relaunch_chain(tmp_path):
    st, proc = tmp_path / "state", tmp_path / "proc"
    cc.take_over("a", "main", "spare", 5, "b", state=st)
    assert "newest copy is b on spare" in cc.relaunch_refusal("a", "main", st, str(proc))
    assert cc.relaunch_refusal("b", "spare", st, str(proc)) is None
    cc.take_over("b", "spare", "main", 6, "c", state=st)
    assert "newest copy is c on main" in cc.relaunch_refusal("a", "main", st, str(proc))
    assert cc.relaunch_refusal("c", "main", st, str(proc)) is None


def test_a_relaunch_is_refused_while_another_pane_holds_the_subject(tmp_path):
    st, proc, home = tmp_path / "state", tmp_path / "proc", tmp_path / "home"
    kid = cc.add("session", "demo", "fix it", account="spare", state=st, cwd=str(tmp_path), conversation_id="b", launch_pid=71)
    fake_session(proc, home, 70, 71, "spare", "b", CROW_CHILD_ID=kid["id"])
    assert cc.relaunch_refusal("b", "spare", st, str(proc)) is None
    # a background run it dispatched inherits the child id and is no second pane
    fake_session(proc, home, 90, 91, "spare", "r", CROW_CHILD_ID=kid["id"])
    (proc / "90" / "cmdline").write_bytes(b"claude\0-p\0go\0")
    assert cc.relaunch_refusal("b", "spare", st, str(proc)) is None
    # the original woke up at its reset
    fake_session(proc, home, 80, 81, "main", "a", CROW_CHILD_ID=kid["id"])
    assert "launch pid 81" in cc.relaunch_refusal("b", "spare", st, str(proc))


def test_a_relaunch_is_refused_for_the_same_task_in_the_same_tree(tmp_path):
    st, proc = tmp_path / "state", tmp_path / "proc"
    (proc / "61").mkdir(parents=True)
    cc.add("session", "demo", "fix it", account="main", state=st, cwd=str(tmp_path), conversation_id="a", child_id="h-1")
    cc.add("session", "demo", "fix it", account="spare", state=st, cwd=str(tmp_path), conversation_id="b", child_id="h-2", launch_pid=61)
    why = cc.relaunch_refusal("a", "main", st, str(proc))
    assert "h-2" in why and "conversation b on spare" in why
    (proc / "61").rmdir()
    assert cc.relaunch_refusal("a", "main", st, str(proc)) is None


def test_a_child_never_goes_back_to_a_retired_launch(tmp_path):
    st, proc, home = tmp_path / "state", tmp_path / "proc", tmp_path / "home"
    kid = cc.add("session", "demo", "fix it", account="main", state=st, launch_pid=81)
    cc.take_over("a", "main", "spare", 71, "b", kid["id"], state=st)
    with cc._locked(st) as doc:  # a limit resume forgets the launch
        doc["children"][kid["id"]].pop("launch_pid")
    fake_session(proc, home, 80, 81, "main", "a", CROW_CHILD_ID=kid["id"])
    assert "launch_pid" not in cc.refresh(st, proc=str(proc))["children"][kid["id"]]
