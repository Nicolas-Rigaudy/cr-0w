"""crow-runs leaves claude CLI calls, bundled tools and helper processes out of the session list."""
import importlib.machinery
import importlib.util
import time

import pytest
from conftest import BIN


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_helpers", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_helpers", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def _collect(cr, monkeypatch, procs, titles=None, tmux=None, parents=None):
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": procs)
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "boot_time", lambda proc="/proc": None)
    monkeypatch.setattr(cr, "session_titles", lambda: titles or {})
    monkeypatch.setattr(cr, "commits_since", lambda *a, **k: [])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: tmux)
    monkeypatch.setattr(cr.crow_term, "ancestors", lambda pid, proc="/proc": [pid, *(parents or {}).get(pid, [])])
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: None)
    monkeypatch.setattr(cr.crow_lib, "cdx_agent_record", lambda *a: None)
    return [a["pid"] for a in cr.collect("7d")["agents"]]


def _proc(tmp_path, pid, argv, age_s):
    return {"pid": pid, "provider": "claude", "argv": argv, "cwd": str(tmp_path / "game"),
            "home": str(tmp_path / "home"), "account": "rk1", "started": time.time() - age_s}


def _transcript(cr, tmp_path, sid):
    path = cr.transcript_path(str(tmp_path / "home"), str(tmp_path / "game"), sid)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("")


def test_is_cli_call(cr):
    for argv in (["claude", "agents", "--json", "--all"], ["claude", "--help"], ["claude", "stop", "x"],
                 ["/x/claude/versions/2.1/claude", "-v"], ["claude", "mcp", "list"]):
        assert cr.is_cli_call(argv), argv
    assert not cr.is_cli_call(["claude", "--session-id", "s1"])
    assert not cr.is_cli_call(["claude"])
    assert not cr.is_cli_call(["claude", "-p", "agents"])


def test_cli_call_is_not_a_session(cr, monkeypatch, tmp_path):
    procs = [_proc(tmp_path, 509959, ["claude", "agents", "--json", "--all", "--session-id", "h1"], 120),
             _proc(tmp_path, 545900, ["claude", "--help"], 120)]
    assert _collect(cr, monkeypatch, procs) == []


def test_young_helper_is_not_a_session(cr, monkeypatch, tmp_path):
    assert _collect(cr, monkeypatch, [_proc(tmp_path, 551177, ["claude", "--session-id", "h2"], 2)]) == []


def test_normal_session_is_kept(cr, monkeypatch, tmp_path):
    """Older than 10 s: a real new session shows even before its first transcript line."""
    assert _collect(cr, monkeypatch, [_proc(tmp_path, 164308, ["claude", "--session-id", "s1"], 30)]) == [164308]


def test_young_session_with_transcript_or_title_is_kept(cr, monkeypatch, tmp_path):
    _transcript(cr, tmp_path, "s2")
    procs = [_proc(tmp_path, 7001, ["claude", "--session-id", "s2"], 2),
             _proc(tmp_path, 7002, ["claude", "--session-id", "s3"], 2)]
    assert sorted(_collect(cr, monkeypatch, procs, {"s3": {"title": "map sketches"}})) == [7001, 7002]


def test_young_headless_run_is_kept(cr, monkeypatch, tmp_path):
    assert _collect(cr, monkeypatch, [_proc(tmp_path, 7003, ["claude", "-p", "--session-id", "r1"], 2)]) == [7003]


VERSIONS = "/home/user/.local/share/claude/versions/2.1.337"


def test_provider_comes_from_argv0(cr):
    assert cr.provider_of("claude") == "claude"
    assert cr.provider_of(VERSIONS) == "claude"
    assert cr.provider_of("/usr/bin/codex") == "codex"
    for tool in ("ugrep", "rg", "/usr/bin/ugrep", "bash"):
        assert cr.provider_of(tool) is None, tool


def _fake_proc(root, pid, argv, exe, cwd):
    d = root / str(pid)
    d.mkdir(parents=True)
    (d / "cmdline").write_bytes(b"\0".join(a.encode() for a in argv) + b"\0")
    (d / "environ").write_bytes(b"HOME=/home/user\0")
    (d / "exe").symlink_to(exe)
    (d / "cwd").symlink_to(cwd)


def test_bundled_ugrep_is_not_an_agent(cr, tmp_path):
    """Claude re-runs its own binary as ugrep/rg for the Grep tool: same exe, foreign argv[0]."""
    proc = tmp_path / "proc"
    _fake_proc(proc, 2320085, ["ugrep", "-G", "--ignore-files", "-E", "Passing|Failing|FAIL:"], VERSIONS, tmp_path)
    _fake_proc(proc, 164308, [VERSIONS, "--session-id", "s1"], VERSIONS, tmp_path)
    assert [p["pid"] for p in cr.agent_procs(str(proc))] == [164308]


SESSION_TMUX = "crow-godot-isometric-cyberpun-111731"


def test_helper_under_a_session_is_not_a_setup_row(cr, monkeypatch, tmp_path):
    """A no-sid claude started from a session's Bash tool shares its crow- tmux: it is that session's helper."""
    procs = [_proc(tmp_path, 164308, ["claude", "--session-id", "s1"], 600),
             _proc(tmp_path, 2320085, ["claude"], 60)]
    parents = {2320085: [2320000, 164308], 164308: [164300]}
    assert _collect(cr, monkeypatch, procs, tmux=SESSION_TMUX, parents=parents) == [164308]


def test_headless_setup_row_is_kept(cr, monkeypatch, tmp_path):
    """A Nest session stuck on a first-run dialog: no sid, first agent of its crow- tmux."""
    procs = [_proc(tmp_path, 7010, ["claude"], 60)]
    assert _collect(cr, monkeypatch, procs, tmux=SESSION_TMUX, parents={7010: [7000]}) == [7010]
    assert cr.collect("7d")["agents"][0]["state"] == "setup"
