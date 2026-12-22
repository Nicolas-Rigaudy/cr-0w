"""crow-runs facts behind one work unit per mission (item_494)."""
import importlib.machinery
import importlib.util
import pathlib
import subprocess
import time

import pytest

BIN = pathlib.Path(__file__).resolve().parents[1] / "bin"


@pytest.fixture
def cr():
    loader = importlib.machinery.SourceFileLoader("crow_runs_mission_runs", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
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


def test_tmux_attached_reads_client_counts(cr, monkeypatch):
    out = subprocess.CompletedProcess([], 0, stdout="1 hub main\n0 away\n2 shared\n", stderr="")
    monkeypatch.setattr(cr.crow_term.subprocess, "run", lambda *a, **k: out)
    assert cr.crow_term.tmux_attached() == {"hub main", "shared"}
    monkeypatch.setattr(cr.crow_term.subprocess, "run", lambda *a, **k: subprocess.CompletedProcess([], 1, stdout="", stderr="no server"))
    assert cr.crow_term.tmux_attached() == set()
