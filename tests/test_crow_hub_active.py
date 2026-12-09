"""crow-hub-active: when the owner last wrote in the live hub (hub feed outside work hours)."""
import importlib.machinery
import importlib.util
import json
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_approval as ca  # noqa: E402
from test_crow_approval import TOOL_RESULT, channel, queued, typed  # noqa: E402


def load():
    loader = importlib.machinery.SourceFileLoader("crow_hub_active", str(BIN / "crow-hub-active"))
    spec = importlib.util.spec_from_loader("crow_hub_active", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def at(row, ts):
    return {**row, "timestamp": ts}


def test_last_owner_at_skips_agents_and_tool_rows(tmp_path):
    p = tmp_path / "t.jsonl"
    rows = [at(typed("eat"), "2026-12-09T18:00:00Z"), at(channel("ok for 2"), "2026-12-09T18:10:00Z"),
            at(channel("run done", "crow-core:run-finished"), "2026-12-09T18:20:00Z"),
            at(queued("stall", "crow-core:stall"), "2026-12-09T18:25:00Z"), at(TOOL_RESULT, "2026-12-09T18:30:00Z")]
    p.write_text("".join(json.dumps(r) + "\n" for r in rows))
    assert ca.last_owner_at(str(p)) == "2026-12-09T18:10:00Z"
    p.write_text(json.dumps(at(channel("x", "crow"), "2026-12-09T18:00:00Z")) + "\n")
    assert ca.last_owner_at(str(p)) is None
    assert ca.last_owner_at(str(tmp_path / "missing.jsonl")) is None


def test_only_the_accounts_interactive_hub_session_counts(tmp_path):
    hub = tmp_path / "hub"
    hub.mkdir()
    sessions = [
        {"session": "main", "active": True, "cwd": str(hub), "conversation_id": "hub-1",
         "processes": [{"cwd": str(hub), "conversation_id": "headless-run"}]},
        {"session": "main", "active": True, "cwd": str(tmp_path / "other"), "conversation_id": "repo-1"},
        {"session": "second", "active": True, "cwd": str(hub), "conversation_id": "hub-2"},
        {"session": "main", "active": False, "cwd": str(hub), "conversation_id": "old"},
    ]
    assert load().hub_conversations(sessions, "main", str(hub)) == ["hub-1"]
