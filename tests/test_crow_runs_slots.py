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


def _agent(pid, kind="run", run_id=None, label=None):
    return {"pid": pid, "kind": kind, "run_id": run_id, "label": label, "title": None, "project": "demo", "account": "main"}


def test_one_holder_per_counted_run_oldest_first(cr):
    running = [{"run_id": "b", "started_at": "2026-11-10T11:00:00Z", "cwd": "", "session": "spare", "label": "by hand"},
               {"run_id": "a", "started_at": "2026-11-10T10:00:00Z", "cwd": "/x", "session": "main"}]
    recs = [{"run_id": "a", "project": "demo", "label": "fix", "account": "main", "mission": "m1", "started_at": "2026-11-10T10:00:00Z"}]
    got = cr.slot_holders(running, recs, [_agent(7, run_id="a"), _agent(8, kind="session")])
    assert [(h["slot"], h["run_id"], h["pid"], h["project"], h["label"], h["account"], h["mission"]) for h in got] == [
        (1, "a", 7, "demo", "fix", "main", "m1"), (2, "b", None, "?", "by hand", "spare", None)]
    assert cr.slot_holders([], recs, []) == []


def test_outside_lists_the_butler_and_uncounted_runs(cr):
    agents = [_agent(7, run_id="a"), _agent(8, kind="session"), _agent(9, label="loose")]
    got = cr.outside_slots(agents, {"a": {}}, [5])
    assert [(o["kind"], o["pid"], o["label"]) for o in got] == [("butler", 5, "butler"), ("run", 9, "loose")]


def test_collect_counts_match(cr, monkeypatch):
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": "a", "cwd": "/x", "started_at": "2026-11-10T10:00:00Z"}])
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    monkeypatch.setattr(cr, "signals_sweep", lambda *a, **k: None)
    monkeypatch.setattr(cr, "run_pool", lambda: 2)
    slots = cr.collect("today")["slots"]
    assert slots["busy"] == len(slots["holders"]) == 1 and slots["max"] == 2 and slots["outside"] == []
