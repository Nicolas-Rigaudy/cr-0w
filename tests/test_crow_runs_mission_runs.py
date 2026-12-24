"""crow-runs facts behind one work unit per mission (item_494)."""
import importlib.machinery
import importlib.util
import pathlib
import subprocess
import time

import pytest

BIN = pathlib.Path(__file__).resolve().parents[1] / "bin"


@pytest.fixture
def cr(tmp_path):
    loader = importlib.machinery.SourceFileLoader("crow_runs_mission_runs", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    mod.GIT_FACTS = tmp_path / "facts.json"
    return mod


def _ts(ago_h):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - ago_h * 3600))


def _rec(rid, ago_h, **over):
    return {"run_id": rid, "project": "hub", "label": rid, "account": "a", "kind": "task", "budget_usd": 25.0, "cwd": "/nonexistent",
            "started_at": _ts(ago_h), **over}


def _row(rid, ago_h, cost):
    return {"run_id": rid, "status": "completed", "exit_code": 0, "cost_usd": cost, "started_at": _ts(ago_h),
            "ended_at": _ts(ago_h - 0.5)}


def test_mission_runs_cover_older_and_live_runs(cr, monkeypatch):
    recs = [_rec("r1", 72, linked_mission="m"), _rec("r2", 5, mission="m", continues="r1"), _rec("r3", 1, mission="m", kind="mech"),
            _rec("solo", 2), _rec("ancient", 24 * 40, mission="m")]
    calls = []

    def finished(since, ttl=8):
        calls.append(since)
        return {"r1": _row("r1", 72, 1.5)}
    monkeypatch.setattr(cr, "finished_rows", finished)
    out = cr.mission_runs(recs, {"r2": _row("r2", 5, 2.0)}, {"r3"}, time.time())
    assert [(r["run_id"], r["mission"], r["cost_usd"], r["cold"], r["run_kind"]) for r in out] == [
        ("r1", "m", 1.5, True, "task"), ("r2", "m", 2.0, False, "task"), ("r3", "m", None, True, "mech")]
    assert out[2]["ended_at"] is None and out[2]["status"] == "running"
    assert calls == [cr.MISSION_WINDOW]


def test_mission_runs_ask_cdx_once_only_when_needed(cr, monkeypatch):
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: pytest.fail("no wider window needed"))
    recs = [_rec("r2", 5, mission="m"), _rec("solo", 100)]
    assert [r["run_id"] for r in cr.mission_runs(recs, {"r2": _row("r2", 5, 2.0)}, set(), time.time())] == ["r2"]


def test_finished_rows_carry_kind_and_account(cr, monkeypatch):
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "ledger", lambda: [_rec("r1", 3, kind="review")])
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {"r1": _row("r1", 3, 0.7)})
    data = cr.collect("24h")
    row = data["finished"][0]
    assert (row["run_kind"], row["account"], row["cold"], row["cost_usd"]) == ("review", "a", True, 0.7)
    assert data["mission_runs"] == []


def test_finished_rows_say_which_runs_core_settles(cr, monkeypatch):
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "ledger", lambda: [_rec("own", 3, mission="m"), _rec("linked", 3, linked_mission="m"), _rec("plain", 3)])
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {r: _row(r, 3, 0.7) for r in ("own", "linked", "plain")})
    rows = {r["run_id"]: (r["mission"], r["core_settled"]) for r in cr.collect("24h")["finished"]}
    assert rows == {"own": ("m", True), "linked": ("m", False), "plain": (None, False)}


@pytest.mark.parametrize(("tmux", "attached"), [("work", True), ("away", False), (None, True)])
def test_session_is_attached_when_a_terminal_shows_it(cr, monkeypatch, tmp_path, tmux, attached):
    proc = {"provider": "claude", "argv": ["claude", "--session-id", "0b5e3c1a-0000-4000-8000-000000000001"], "cwd": str(tmp_path),
            "home": str(tmp_path / "home"), "account": "a", "started": 0, "pid": 11}
    monkeypatch.setattr(cr, "agent_procs", lambda proc_dir="/proc": [proc])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", lambda: {11: "any"})
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: tmux)
    monkeypatch.setattr(cr.crow_term, "tmux_attached", lambda: {"work"})
    agents = cr.collect("today")["agents"]
    assert [a["attached"] for a in agents] == [attached]


# item_531: the progress watch leaves the owner alone in a session they are using.
def test_owner_input_is_read_from_the_terminal_that_shows_the_session(cr, monkeypatch):
    out = subprocess.CompletedProcess([], 0, stdout="100 hub main\n400 hub main\n50 away\n", stderr="")
    monkeypatch.setattr(cr.crow_term.subprocess, "run", lambda *a, **k: out)
    typed = cr.crow_term.tmux_input()
    assert typed == {"hub main": 400, "away": 50}
    monkeypatch.setattr(cr.crow_term, "tty_input", lambda pid: 900.0)
    assert cr.owner_input_s(1, "hub main", typed, 1000) == 600
    assert cr.owner_input_s(1, "detached", typed, 1000) is None
    assert cr.owner_input_s(1, None, typed, 1000) == 100


def test_tty_input_is_the_access_time_of_the_terminal(cr, tmp_path):
    import os
    main, sub = os.openpty()
    try:
        (tmp_path / "7" / "fd").mkdir(parents=True)
        (tmp_path / "7" / "fd" / "0").symlink_to(os.ttyname(sub))
        assert cr.crow_term.tty_input(7, str(tmp_path)) == os.stat(os.ttyname(sub)).st_atime
    finally:
        os.close(main)
        os.close(sub)
    (tmp_path / "8" / "fd").mkdir(parents=True)
    (tmp_path / "8" / "fd" / "0").symlink_to("/dev/null")
    assert cr.crow_term.tty_input(8, str(tmp_path)) is None and cr.crow_term.tty_input(9, str(tmp_path)) is None


# A run that waits on a subagent writes only there: it is not idle. A session's own prompt still is.
@pytest.mark.parametrize(("argv", "idle"), [(["claude", "-p"], 60), (["claude"], 1500)])
def test_subagent_writes_count_as_activity_of_a_run(cr, monkeypatch, tmp_path, argv, idle):
    import os
    import time
    sid = "0b5e3c1a-0000-4000-8000-000000000001"
    t = tmp_path / f"{sid}.jsonl"
    sub = tmp_path / sid / "subagents" / "agent-1.jsonl"
    sub.parent.mkdir(parents=True)
    now = time.time()
    for f, ago in ((t, 1500), (sub, 60)):
        f.write_text("{}\n")
        os.utime(f, (now - ago, now - ago))
    proc = {"provider": "claude", "argv": [*argv, "--session-id", sid], "cwd": str(tmp_path),
            "home": str(tmp_path / "home"), "account": "a", "started": now - 3000, "pid": 11}
    monkeypatch.setattr(cr, "agent_procs", lambda proc_dir="/proc": [proc])
    monkeypatch.setattr(cr, "transcript_path", lambda *a: t)
    for name, value in (("running_runs", []), ("ledger", [])):
        monkeypatch.setattr(cr, name, lambda value=value: value)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    (a,) = cr.collect("today")["agents"]
    assert abs(a["last_activity_s"] - idle) <= 5


def test_tmux_attached_reads_client_counts(cr, monkeypatch):
    out = subprocess.CompletedProcess([], 0, stdout="1 hub main\n0 away\n2 shared\n", stderr="")
    monkeypatch.setattr(cr.crow_term.subprocess, "run", lambda *a, **k: out)
    assert cr.crow_term.tmux_attached() == {"hub main", "shared"}
    monkeypatch.setattr(cr.crow_term.subprocess, "run", lambda *a, **k: subprocess.CompletedProcess([], 1, stdout="", stderr="no server"))
    assert cr.crow_term.tmux_attached() == set()


def test_history_lists_every_run_with_its_result(cr, monkeypatch):
    recs = [_rec("ancient", 24 * 40), _rec("gone", 30), _rec("ok", 5, mission="m", kind="mech"), _rec("live", 1, kind=None, resumes="ok")]
    monkeypatch.setattr(cr, "ledger", lambda: recs)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8, strict=False: {"ok": {**_row("ok", 5, 2.0), "conversation_id": "s1"}})
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": "live"}])
    assert [(r["run_id"], r["status"], r["kind"], r["cost_usd"], r["session_id"], r["resumes"]) for r in cr.history()] == [
        ("ancient", "unknown", "build", None, None, None), ("gone", "lost", "build", None, None, None),
        ("ok", "done", "build", 2.0, "s1", None), ("live", "running", None, None, None, "ok")]


def test_history_exits_when_cdx_fails(cr, monkeypatch):
    monkeypatch.setattr(cr, "ledger", lambda: [_rec("a", 5)])
    monkeypatch.setattr(cr, "sh", lambda *a, **k: '{"runs": []}' if "--running" in a else "")
    with pytest.raises(SystemExit) as e:
        cr.history()
    assert "--since 30d" in str(e.value.code)
    # cdx answered and does not know the run: that one is lost
    monkeypatch.setattr(cr, "sh", lambda *a, **k: '{"runs": []}')
    assert [r["status"] for r in cr.history()] == ["lost"]


def test_history_run_that_ends_or_starts_meanwhile_is_not_lost(cr, monkeypatch):
    recs, over = [_rec("a", 5)], []

    def running():
        over.append("a")  # `a` ends right after this call, `new` starts
        recs.append(_rec("new", 0))
        return [{"run_id": "a"}]
    monkeypatch.setattr(cr, "ledger", lambda: list(recs))
    monkeypatch.setattr(cr, "running_runs", running)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8, strict=False: {r: _row(r, 5, 1.0) for r in over})
    assert [(r["run_id"], r["status"]) for r in cr.history()] == [("a", "done")]
