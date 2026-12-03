"""A headless run never waits on the owner, and `crow report` always prints something for a finished run."""
import importlib.machinery
import importlib.util
import json

import pytest
from conftest import BIN

DONE_ID = "aeb8be4720484962961f3678765aa8ce"
KILLED_ID = "4881e267dc444f219b68eaccbab10a22"


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_wr", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_wr", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def _collect(cr, monkeypatch, procs, cdx_state):
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": procs)
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "session_titles", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: None)
    monkeypatch.setattr(cr.crow_lib, "cdx_agent_record", lambda *a: {"state": cdx_state, "reason": "idle"})
    return cr.collect("7d")


def _proc(tmp_path, pid, argv):
    return {"pid": pid, "provider": "claude", "argv": argv, "cwd": str(tmp_path), "home": str(tmp_path / "home"),
            "account": "rk1", "launcher": 99, "started": 1_000_000}


@pytest.mark.parametrize("cdx_state", ["waiting", "working"])
def test_run_in_a_long_tool_call_reads_working(cr, monkeypatch, tmp_path, cdx_state):
    """cdx's idle Notification hook marks a run waiting while `timeout 150 pytest` runs: it stays working."""
    run = _proc(tmp_path, 7001, ["claude", "-p", "--session-id", "s1"])
    data = _collect(cr, monkeypatch, [run], cdx_state)
    a = data["agents"][0]
    assert (a["kind"], a["state"], a["state_source"]) == ("run", "working", "cdx")
    assert "◆" not in cr.render(data, color=False)


def test_session_still_waits_on_the_owner(cr, monkeypatch, tmp_path):
    session = _proc(tmp_path, 7002, ["claude", "--session-id", "s2"])
    data = _collect(cr, monkeypatch, [session], "waiting")
    assert (data["agents"][0]["kind"], data["agents"][0]["state"]) == ("session", "waiting")


def _row(tmp_path, run_id, status, exit_code, stdout):
    out = tmp_path / f"{run_id}.stdout.log"
    out.write_text(stdout)
    return {"run_id": run_id, "status": status, "exit_code": exit_code, "provider": "claude", "ended_at": "2026-12-03T13:59:14Z",
            "_output_activity": {"last_activity_at": "2026-12-03T13:59:13Z"}, "artifacts": {"stdout_path": str(out)}}


def _report(cr, monkeypatch, rows, run_report=None):
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {r["run_id"]: r for r in rows})
    monkeypatch.setattr(cr, "sh", lambda *a, **k: json.dumps({"report": run_report}) if run_report else "")
    monkeypatch.setattr(cr, "run_transcript", lambda row: None)
    monkeypatch.setattr(cr, "report_from_transcript", lambda sid: None)


def test_done_run_prints_its_final_message(cr, monkeypatch, tmp_path):
    stdout = json.dumps({"type": "result", "session_id": "eb2ecf32", "result": "I committed the fix on main."})
    _report(cr, monkeypatch, [_row(tmp_path, DONE_ID, "succeeded", 0, stdout)])
    assert cr.report("aeb8be47") == "I committed the fix on main."


def test_run_missing_from_cdx_runs_falls_back_to_run_report(cr, monkeypatch, tmp_path):
    """`cdx runs` misses the run (failed call, window): `cdx run-report` still finds it."""
    row = _row(tmp_path, DONE_ID, "succeeded", 0, "")
    _report(cr, monkeypatch, [], {"run": row, "final_message": "Final from cdx."})
    assert cr.report(DONE_ID) == "Final from cdx."


def test_killed_run_prints_status_exit_and_last_activity(cr, monkeypatch, tmp_path):
    _report(cr, monkeypatch, [_row(tmp_path, KILLED_ID, "failed", 143, "")])
    out = cr.report("4881e267")
    assert out.startswith("run 4881e267: failed (status failed, exit 143)")
    assert "last activity: 2026-12-03T13:59:13Z" in out and "ended: 2026-12-03T13:59:14Z" in out


def test_unknown_run_is_none(cr, monkeypatch, tmp_path):
    _report(cr, monkeypatch, [])
    assert cr.report("deadbeef") is None
