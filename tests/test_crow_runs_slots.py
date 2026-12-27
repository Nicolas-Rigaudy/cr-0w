"""Slot holders and the runs outside the slots in the dispatch feed (item_297)."""
import importlib.machinery
import importlib.util
from pathlib import Path

import pytest

BIN = Path(__file__).resolve().parent.parent / "bin"


@pytest.fixture(scope="module")
def cr():
    loader = importlib.machinery.SourceFileLoader("crow_runs_slots", str(BIN / "crow-runs"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod


def _agent(pid, kind="run", run_id=None, label=None, cwd="/x", at="10:00:00", sid=None):
    return {"pid": pid, "kind": kind, "run_id": run_id, "label": label, "title": None, "project": "demo", "account": "main",
            "cwd": cwd, "session_id": sid, "started_at": f"2026-11-10T{at}+00:00"}


def _row(rid, at="10:00:00", cwd="/x", sid=None):
    return {"run_id": rid, "cwd": cwd, "started_at": f"2026-11-10T{at}Z", "conversation_id": sid}


def test_one_holder_per_counted_run_oldest_first(cr):
    running = [{"run_id": "b", "started_at": "2026-11-10T11:00:00Z", "cwd": "", "session": "spare", "label": "by hand"},
               {"run_id": "a", "started_at": "2026-11-10T10:00:00Z", "cwd": "/x", "session": "main"}]
    recs = [{"run_id": "a", "project": "demo", "label": "fix", "account": "main", "mission": "m1", "started_at": "2026-11-10T10:00:00Z"}]
    got = cr.slot_holders(running, recs, {"a": 7})
    assert [(h["slot"], h["run_id"], h["pid"], h["project"], h["label"], h["account"], h["mission"]) for h in got] == [
        (1, "a", 7, "demo", "fix", "main", "m1"), (2, "b", None, "?", "by hand", "spare", None)]
    assert cr.slot_holders([], recs, {}) == []


def test_outside_lists_the_butler_and_uncounted_runs(cr):
    agents = [_agent(7, run_id="a"), _agent(8, kind="session"), _agent(9, label="loose")]
    got = cr.outside_slots(agents, {7}, [5])
    assert [(o["kind"], o["pid"], o["label"]) for o in got] == [("butler", 5, "butler"), ("run", 9, "loose")]


def test_counted_run_without_ledger_record_is_a_holder_only(cr):
    running = [_row("hand")]
    agents = [_agent(9, at="10:00:02"), _agent(8, kind="session")]
    pids = cr.slot_pids(running, agents)
    assert pids == {"hand": 9}
    assert [h["pid"] for h in cr.slot_holders(running, [], pids)] == [9]
    assert cr.outside_slots(agents, set(pids.values()), []) == []


def test_slot_pids_match_each_run_and_process_once(cr):
    # The ledger match wins, the closest start next; the process left over is outside.
    running = [_row("a"), _row("b", "10:01:00"), _row("c", "10:03:00")]
    agents = [_agent(1, run_id="a"), _agent(4, at="10:02:30"), _agent(3, at="10:03:01"), _agent(2, at="10:01:01")]
    pids = cr.slot_pids(running, agents)
    assert pids == {"a": 1, "b": 2, "c": 3}
    assert [o["pid"] for o in cr.outside_slots(agents, set(pids.values()), [])] == [4]


def test_slot_pids_conversation_beats_start_and_other_work_stays_outside(cr):
    # A later attempt of the run starts outside the window but keeps its conversation.
    assert cr.slot_pids([_row("a", sid="s")], [_agent(1), _agent(2, at="11:00:00", sid="s")]) == {"a": 2}
    assert cr.slot_pids([_row("a")], [_agent(1, cwd="/y"), _agent(2, at="11:00:00")]) == {}


def test_collect_lists_a_hand_started_run_once(cr, monkeypatch):
    start = cr.datetime.now(cr.timezone.utc).replace(microsecond=0)
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": "hand", "cwd": "/x", "started_at": start.isoformat()}])
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [
        {"pid": 99999999, "provider": "claude", "argv": ["claude", "-p", "--session-id", "s"], "cwd": "/x", "home": "/nohome",
         "account": "main", "launcher": None, "started": start.timestamp() + 1}])
    monkeypatch.setattr(cr, "boot_time", lambda: None)
    monkeypatch.setattr(cr, "signals_sweep", lambda *a, **k: None)
    monkeypatch.setattr(cr, "run_pool", lambda: 2)
    slots = cr.collect("today")["slots"]
    assert [(h["run_id"], h["pid"]) for h in slots["holders"]] == [("hand", 99999999)]
    assert slots["busy"] == 1 and slots["outside"] == []


def test_collect_counts_match(cr, monkeypatch):
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": "a", "cwd": "/x", "started_at": "2026-11-10T10:00:00Z"}])
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    monkeypatch.setattr(cr, "signals_sweep", lambda *a, **k: None)
    monkeypatch.setattr(cr, "run_pool", lambda: 2)
    slots = cr.collect("today")["slots"]
    assert slots["busy"] == len(slots["holders"]) == 1 and slots["max"] == 2 and slots["outside"] == []
