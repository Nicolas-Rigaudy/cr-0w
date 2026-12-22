"""Finished runs carry the latest landing outcome of the crow-core land tick (item_275)."""
import importlib.machinery
import importlib.util
import json
import os

from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_landings", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_landings", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)


def test_no_log_no_landings(tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "LANDINGS", tmp_path / "missing.jsonl")
    assert cr.landings() == {}


def test_latest_outcome_per_run(tmp_path, monkeypatch):
    log = tmp_path / "landings.jsonl"
    rows = [
        {"run_id": "r1", "state": "needs", "step": "check", "reason": "pytest: 1 failed", "steps": ["fetch origin main"]},
        {"run_id": "r2", "state": "landed", "commit": "abc123", "pushed": True, "main": "main"},
        {"run_id": "r1", "state": "landed", "commit": "def456", "pushed": True, "main": "main"},
    ]
    log.write_text("\n".join(json.dumps(r) for r in rows) + "\nnot json\n")
    monkeypatch.setattr(cr, "LANDINGS", log)
    got = cr.landings()
    assert got["r1"]["state"] == "landed" and got["r1"]["commit"] == "def456"
    assert got["r2"]["pushed"] is True
    assert "steps" not in got["r1"]
