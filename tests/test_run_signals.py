"""Run signals and stalls (item_336): the combined stall rule, the signal store, crow-signal, the prompt rule."""
import importlib.machinery
import importlib.util
import json
import os
import subprocess
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_signals", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_signals", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)

IDLE = cr.STUCK_MIN * 60


def test_cdx_no_activity_needs_an_idle_transcript_for_claude(monkeypatch):
    row = {"run_id": "r", "provider": "claude", "stalled": True, "stall_reason": "no_activity"}
    monkeypatch.setattr(cr, "transcript_idle", lambda row, now=None: 60)
    assert cr.stall_of(row) == (False, None)  # long but active: not stuck
    monkeypatch.setattr(cr, "transcript_idle", lambda row, now=None: IDLE + 1)
    assert cr.stall_of(row) == (True, "no_activity")


def test_non_claude_trusts_cdx_and_slow_never_stalls(monkeypatch):
    monkeypatch.setattr(cr, "transcript_idle", lambda row, now=None: 0)
    assert cr.stall_of({"provider": "codex", "stalled": True, "stall_reason": "no_activity"}) == (True, "no_activity")
    assert cr.stall_of({"stalled": True, "stall_reason": "duration_exceeded"}) == (False, "duration_exceeded")
    assert cr.stall_of({"stalled": False, "stall_reason": None}) == (False, None)


def test_without_cdx_flag_falls_back_to_transcript(monkeypatch):
    monkeypatch.setattr(cr, "transcript_idle", lambda row, now=None: IDLE + 1)
    assert cr.stall_of({"run_id": "r"}) == (True, "transcript_idle")
    assert cr.stall_of({"run_id": "r", "status": "done"}) == (False, None)


def test_sweep_stores_each_signal_once(monkeypatch, tmp_path):
    for name, f in [("STATE", tmp_path), ("SIGNALS", tmp_path / "s.jsonl"), ("SIGNALS_CURSOR", tmp_path / "c.json"),
                    ("SIGNALS_HIDDEN", tmp_path / "h.json")]:
        monkeypatch.setattr(cr, name, f)
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": "run1", "project": "cr-0w", "label": "scratch", "logics_ref": "item_9"}])
    monkeypatch.setattr(cr, "finished", lambda since: {})
    monkeypatch.setattr(cr, "log_event", lambda *a: None)
    alerts = []
    monkeypatch.setattr(cr.subprocess, "run", lambda args, **k: alerts.append(args))
    cdx = [{"index": 1, "level": "question", "text": "keep flag?", "first_seen_at": "2026-12-09T12:00:00+00:00"},
           {"index": 2, "level": "warning", "text": "slow tests"}]
    monkeypatch.setattr(cr, "run_signals", lambda rid, since: [x for x in cdx if x["index"] > since])
    new = cr.signals_sweep([{"run_id": "run1"}])
    assert [r["index"] for r in new] == [1, 2] and new[0]["label"] == "scratch"
    assert new[0]["logics_ref"] == "item_9"
    assert len(alerts) == 1  # question alerts, warning does not
    assert cr.signals_sweep([{"run_id": "run1"}]) == []
    assert len(cr.read_signals()) == 2
    assert cr.hide_signal("run1:1")[0] == 0 and cr.hidden_signals() == {"run1:1"}


def test_crow_signal_appends_a_line(tmp_path):
    f = tmp_path / "sig.jsonl"
    env = {**os.environ, "CDX_SIGNAL_FILE": str(f)}
    subprocess.run([str(BIN / "crow-signal"), "question", "keep  the\nflag?"], env=env, check=True, capture_output=True)
    assert json.loads(f.read_text()) == {"level": "question", "text": "keep the flag?"}
    bad = subprocess.run([str(BIN / "crow-signal"), "info", "x"], env=env, capture_output=True, check=False)
    assert bad.returncode != 0


def test_every_kind_allows_crow_signal_and_brief_explains_it():
    for kind in crow_lib.DISPATCH_KINDS:
        assert "bin/crow-signal" in crow_lib.kind_settings(kind)["run"]["bash"], kind
    brief = crow_lib.run_brief("task", "do it")
    assert "/crow-signal <level>" in brief and "question" in brief and "{bin}" not in brief


def test_sweep_closes_signals_of_ended_runs(monkeypatch, tmp_path):
    """item_457: a full sweep writes the runs of stored signals that stopped running to run-signals-ended.json."""
    for name, f in [("STATE", tmp_path), ("SIGNALS", tmp_path / "s.jsonl"), ("SIGNALS_CURSOR", tmp_path / "c.json"),
                    ("SIGNALS_HIDDEN", tmp_path / "h.json")]:
        monkeypatch.setattr(cr, name, f)
    (tmp_path / "s.jsonl").write_text("".join(json.dumps({"run_id": r, "index": 1, "level": "question", "text": "?"}) + "\n"
                                              for r in ("run1", "run2")))
    monkeypatch.setattr(cr, "ledger", list)
    monkeypatch.setattr(cr, "finished", lambda since: {})
    ended = tmp_path / "run-signals-ended.json"
    assert cr.signals_sweep([{"run_id": "run1"}], full=False) == [] and not ended.exists()
    assert cr.signals_sweep([{"run_id": "run1"}]) == []
    assert list(json.loads(ended.read_text())) == ["run2"]
    first = ended.read_text()
    cr.signals_sweep([])
    got = json.loads(ended.read_text())
    assert sorted(got) == ["run1", "run2"] and json.loads(first)["run2"] == got["run2"]  # first end time kept


# item_553: a question carries its options, default and files on its one line; the cap never cuts them.
def test_crow_signal_question_carries_its_options(tmp_path):
    f = tmp_path / "sig.jsonl"
    env = {**os.environ, "CDX_SIGNAL_FILE": str(f)}

    def signal(*args):
        return subprocess.run([str(BIN / "crow-signal"), *args], env=env, capture_output=True, check=False).returncode

    assert signal("question", "Send it? " + "x" * 3000, "--record", "Keep::as is", "--start", "Fix it::one run",
                  "--default", "1", "--file", "/v/draft.md") == 0
    text = json.loads(f.read_text())["text"]
    assert len(text) == 2000
    assert text.endswith("x || record: Keep::as is || start: Fix it::one run || default: 1 || file: /v/draft.md")
    assert signal("warning", "x", "--record", "a") != 0
    assert signal("question", "x", "--record", "a", "--default", "2") != 0
