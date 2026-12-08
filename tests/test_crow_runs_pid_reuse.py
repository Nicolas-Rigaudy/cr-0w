"""crow-runs ties a ledger run to a live process by identity: a reused pid or the hub butler never claims a run."""
import importlib.machinery
import importlib.util
from datetime import UTC, datetime

import pytest
from conftest import BIN

RUN_START = "2026-11-27T16:22:03+00:00"
T0 = datetime.fromisoformat(RUN_START).timestamp()
BOOT = T0 + 6 * 86400  # rebooted on Dec 3


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_pid", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_pid", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def fake_proc_dir(root, pid, starttime_ticks, btime):
    """A /proc tree with one process stat line and the boot time."""
    (root / "stat").write_text(f"cpu 1 2 3\nbtime {btime}\n")
    d = root / str(pid)
    d.mkdir()
    fields = ["S"] + ["0"] * 18 + [str(starttime_ticks)] + ["0"] * 10
    (d / "stat").write_text(f"{pid} (claude) " + " ".join(fields) + "\n")
    (d / "cmdline").write_bytes(b"claude\0")


def test_pid_started_reads_stat_after_boot(cr, tmp_path):
    hz = cr.os.sysconf("SC_CLK_TCK")
    fake_proc_dir(tmp_path, 6190, 120 * hz, 1_000_000)
    assert cr.boot_time(str(tmp_path)) == 1_000_000
    assert cr.pid_started(6190, str(tmp_path)) == 1_000_120
    assert cr.pid_started(4242, str(tmp_path)) is None


def test_started_with_run_window_and_boot(cr):
    assert cr.started_with_run(T0 + 5, RUN_START)
    assert cr.started_with_run(T0 - 30, RUN_START)  # the agent starts before crow writes the ledger record
    assert not cr.started_with_run(BOOT + 120, RUN_START, BOOT)  # pid reused after a reboot
    assert not cr.started_with_run(T0 + 5, RUN_START, BOOT)  # a run from before the boot has no live process
    assert not cr.started_with_run(T0 + 3600, RUN_START)  # started an hour later: another process
    assert not cr.started_with_run(None, RUN_START) and not cr.started_with_run(T0, None)


def _collect(cr, monkeypatch, tmp_path, procs, recs, titles=None):
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": procs)
    monkeypatch.setattr(cr, "ledger", lambda: recs)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "boot_time", lambda proc="/proc": BOOT)
    monkeypatch.setattr(cr, "session_titles", lambda: titles or {})
    monkeypatch.setattr(cr, "commits_since", lambda *a, **k: [])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: None)
    monkeypatch.setattr(cr.crow_lib, "cdx_agent_record", lambda *a: None)
    return cr.collect("7d")


def _rec(cwd, started_at=RUN_START, run_id="f7c1c40d4bf740f1831d0cee0775fae1", label="item_304 gundam Home"):
    return {"run_id": run_id, "project": "hub", "label": label, "cwd": cwd, "started_at": started_at}


def test_reused_pid_after_reboot_claims_no_run(cr, monkeypatch, tmp_path):
    """The Dec 3 headless process in the run's cwd got the Nov 27 run's pid: the run is not working."""
    proc = {"pid": 6190, "provider": "claude", "argv": ["claude", "-p", "--session-id", "s1"], "cwd": str(tmp_path),
            "home": str(tmp_path / "home"), "account": "rk1", "started": BOOT + 140}
    data = _collect(cr, monkeypatch, tmp_path, [proc], [_rec(str(tmp_path))], {"s1": {"title": "hub prompt"}})
    a = data["agents"][0]
    assert (a["run_id"], a["label"]) == (None, None)
    assert [f["run_id"][:8] for f in data["finished"]] == ["f7c1c40d"]
    assert data["finished"][0]["status"] == "lost"


def test_run_process_claims_its_run_with_its_label_as_title(cr, monkeypatch, tmp_path):
    started = datetime.fromtimestamp(BOOT + 600, UTC).isoformat(timespec="seconds")
    proc = {"pid": 7001, "provider": "claude", "argv": ["claude", "--print", "--session-id", "s2"], "cwd": str(tmp_path),
            "home": str(tmp_path / "home"), "account": "rk1", "started": BOOT + 598}
    data = _collect(cr, monkeypatch, tmp_path, [proc], [_rec(str(tmp_path), started, "abcd1234", "fix the thing")],
                    {"s2": {"title": "stale title of another chat"}})
    a = data["agents"][0]
    assert (a["kind"], a["run_id"], a["label"], a["title"]) == ("run", "abcd1234", "fix the thing", "fix the thing")


def test_hub_butler_stays_out_of_the_work_feed(cr, monkeypatch, tmp_path):
    """The crow-core butler (stream-json chat) in the hub cwd: neither a run nor a session, even with a fresh run there."""
    started = datetime.fromtimestamp(BOOT + 600, UTC).isoformat(timespec="seconds")
    argv = ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--resume", "s3"]
    butler = {"pid": 6190, "provider": "claude", "argv": argv, "cwd": str(tmp_path), "home": str(tmp_path / "home"),
              "account": "rk1", "started": BOOT + 600}
    data = _collect(cr, monkeypatch, tmp_path, [butler], [_rec(str(tmp_path), started)])
    assert data["agents"] == []
    run = {**butler, "pid": 7002, "argv": ["claude", "-p", "--session-id", "s4"]}
    data = _collect(cr, monkeypatch, tmp_path, [butler, run], [_rec(str(tmp_path), started)])
    assert [(a["pid"], a["kind"], a["run_id"][:8]) for a in data["agents"]] == [(7002, "run", "f7c1c40d")]
    assert "6190" not in cr.render(data, color=False)
    assert data["butler"] == {"live": True, "pids": [6190]}
    assert cr.render(data, color=False)[0].endswith("butler live")  # one line, labelled butler (item_278 AC2)


def test_kill_run_skips_a_reused_cdx_pid(cr, monkeypatch):
    sent = []
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    monkeypatch.setattr(cr, "boot_time", lambda proc="/proc": BOOT)
    monkeypatch.setattr(cr, "pid_started", lambda pid, proc="/proc": BOOT + 140)
    monkeypatch.setattr(cr.os, "kill", lambda pid, sig: sent.append(pid))
    assert cr.kill_run({"pid": 6190, "started_at": RUN_START, "conversation_id": "gone"}) == []
    assert sent == []
    fresh = datetime.fromtimestamp(BOOT + 130, UTC).isoformat(timespec="seconds")
    assert cr.kill_run({"pid": 6190, "started_at": fresh, "conversation_id": "gone"}) == [6190]
