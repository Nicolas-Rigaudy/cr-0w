"""Agent state from cdx hooks (`cdx agents` records): crow-runs rows, crow-sessions limit rows, crow_lib reader."""
import importlib.machinery
import importlib.util
import json
import os
from datetime import UTC, datetime

import pytest
from conftest import BIN, run, write_jsonl

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_cdx", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_cdx", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)
crow_lib = cr.crow_lib


@pytest.fixture(autouse=True)
def no_cdx_runs(monkeypatch):
    # collect() asks cdx for running runs; CI runners have no cdx.
    monkeypatch.setattr(cr, "running_runs", list)

DEAD_PID = 999_999_999  # no such process: launch_session finds nothing


def record(profiles, account, pid, state, launch=True, **extra):
    """A cdx agent-state record, as cdx hooks write it (state/agents next to profiles/)."""
    base = profiles.parent / "state" / "agents"
    rec = {"prompt": None, "session": account, "provider": "claude", "cwd": "/work/proj", "project": "proj",
           "state": state, "reason": None, "reset_at": None, "pid": pid,
           "updated_at": datetime.now(UTC).isoformat(), **extra}
    path = base / "launches" / f"{account}@{pid}.json" if launch else base / f"{account}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rec))
    return rec


@pytest.fixture
def profiles(tmp_path, monkeypatch):
    p = tmp_path / "profiles"
    p.mkdir()
    monkeypatch.setenv("CDX_PROFILES", str(p))
    return p


def test_record_is_the_launch_own(profiles):
    record(profiles, "main", 41, "waiting", reason="idle_prompt")
    record(profiles, "main", 42, "done", launch=False)
    assert crow_lib.cdx_agent_record("main", "41")["state"] == "waiting"
    assert crow_lib.cdx_agent_record("main", 42)["state"] == "done"  # the account record, same launch
    assert crow_lib.cdx_agent_record("main", 43) is None  # another launch's record does not count
    assert crow_lib.cdx_agent_record(None, 41) is None and crow_lib.cdx_agent_record("main", None) is None
    assert crow_lib.cdx_agent_record("../main", 41) is None


def test_reset_epoch_forms():
    ref = datetime.fromisoformat("2026-12-02T12:00:00+01:00")
    want = int(datetime.fromisoformat("2026-12-08T07:00:00+01:00").timestamp())
    assert crow_lib.cdx_reset_epoch("2026-12-08T07:00:00+01:00", ref) == want
    assert crow_lib.cdx_reset_epoch(want, ref) == want and crow_lib.cdx_reset_epoch(str(want), ref) == want
    assert datetime.fromtimestamp(crow_lib.cdx_reset_epoch("Dec 8 07:00", ref), ref.tzinfo).strftime("%m-%d %H:%M") == "12-08 07:00"
    assert datetime.fromtimestamp(crow_lib.cdx_reset_epoch("Jan 2 07:00", ref)).year == 2027
    assert crow_lib.cdx_reset_epoch(None) is None and crow_lib.cdx_reset_epoch("soon") is None


def fake_proc(tmp_path, pid, launcher, account="main"):
    return {"pid": pid, "provider": "claude", "argv": ["claude", "--session-id", f"s{pid}"], "cwd": str(tmp_path),
            "home": str(tmp_path / "home"), "account": account, "launcher": str(launcher) if launcher else None,
            "started": 0}


def collect(monkeypatch, tmp_path, procs):
    monkeypatch.setattr(cr, "agent_procs", lambda: procs)
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: None)
    return {a["pid"]: a for a in cr.collect()["agents"]}


@pytest.mark.parametrize("state", ["working", "waiting", "done", "failed", "limit"])
def test_session_state_is_cdx_state(monkeypatch, tmp_path, profiles, state):
    # The transcript is absent and the process old: /proc alone would say idle.
    record(profiles, "main", 500, state, reason="permission_prompt" if state == "waiting" else None,
           reset_at="Dec 8 07:00" if state == "limit" else None)
    a = collect(monkeypatch, tmp_path, [fake_proc(tmp_path, 900, 500)])[900]
    # A live session's finished turn ("done" from cdx's Stop hook) reads idle.
    assert (a["state"], a["state_source"]) == ("idle" if state == "done" else state, "cdx")
    assert a["state_reason"] == ("permission_prompt" if state == "waiting" else None)
    assert (a["reset_at"] is not None) == (state == "limit")


def test_without_record_the_proc_guess_stays(monkeypatch, tmp_path, profiles):
    record(profiles, "main", 500, "working")
    agents = collect(monkeypatch, tmp_path, [fake_proc(tmp_path, 901, None), fake_proc(tmp_path, 902, 777)])
    assert (agents[901]["state"], agents[901]["state_source"]) == ("idle", "proc")
    assert (agents[902]["state"], agents[902]["state_source"]) == ("idle", "proc")


def test_open_prompt_beats_cdx_done(monkeypatch, tmp_path, profiles):
    record(profiles, "main", 500, "done")
    monkeypatch.setattr(cr, "agent_procs", lambda: [fake_proc(tmp_path, 903, 500)])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: {"tool": "Bash"})
    assert cr.collect()["agents"][0]["state"] == "waiting"


def sessions(hub):
    r = run(hub, "crow-sessions", "scan", "--json")
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)["sessions"]


def test_limit_record_lists_session_without_reading_transcript(hub):
    # The transcript holds no limit error (cut before it was written): only cdx knows.
    path = hub[1] / "main" / "claude-home" / ".claude" / "projects" / "-work-proj" / "cut.jsonl"
    write_jsonl(path, [{"type": "user", "sessionId": "cut", "cwd": "/work/proj",
                        "message": {"role": "user", "content": "fix the bug"}}])
    record(hub[1], "main", DEAD_PID, "limit", launch=False, reason="rate_limit",
           reset_at="2026-12-08T07:00:00+01:00", prompt="fix the bug")
    rows = sessions(hub)
    assert [s["conversation_id"] for s in rows] == ["cut"]
    s = rows[0]
    assert s["resets_at"] == int(datetime.fromisoformat("2026-12-08T07:00:00+01:00").timestamp())
    assert (s["account"], s["source"], s["limit"], s["last_prompt"], s["relaunched"]) == \
        ("main", "cdx", "rate_limit", "fix the bug", None)
    assert s["project"] == "proj"


def test_limit_record_merges_with_transcript_entry(hub):
    path = hub[1] / "main" / "claude-home" / ".claude" / "projects" / "-work-proj" / "cut.jsonl"
    limit = {"type": "assistant", "isApiErrorMessage": True, "apiError": "usage_limit_reached", "error": "rate_limit",
             "sessionId": "cut", "cwd": "/work/proj", "timestamp": "2026-10-20T14:25:00.000Z",
             "quotaLimits": {"rateLimitType": "five_hour"},
             "message": {"role": "assistant", "content": [{"type": "text", "text": "You've hit your session limit"}]}}
    write_jsonl(path, [{"type": "user", "sessionId": "cut", "cwd": "/work/proj",
                        "message": {"role": "user", "content": "fix"}}, limit])
    record(hub[1], "main", DEAD_PID, "limit", launch=False, reset_at="2026-12-08T07:00:00+01:00")
    rows = sessions(hub)
    assert [s["conversation_id"] for s in rows] == ["cut"]
    assert rows[0]["limit"] == "five_hour" and rows[0]["resets_at"] is not None


def test_non_limit_records_add_nothing(hub):
    write_jsonl(hub[1] / "main" / "claude-home" / ".claude" / "projects" / "-work-proj" / "ok.jsonl",
                [{"type": "user", "sessionId": "ok", "cwd": "/work/proj", "message": {"role": "user", "content": "x"}}])
    record(hub[1], "main", DEAD_PID, "done", launch=False)
    assert sessions(hub) == []
