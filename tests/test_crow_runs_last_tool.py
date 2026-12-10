"""crow-runs last_tool (item_419): the last tool call's input and result for the Nest work scenes."""
import importlib.machinery
import importlib.util
import json

import pytest
from conftest import BIN


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def _transcript(tmp_path, inp, result=None, error=False, name="Bash"):
    lines = [{"type": "assistant", "timestamp": "2026-12-10T10:00:00Z",
              "message": {"content": [{"type": "tool_use", "id": "tu1", "name": name, "input": inp}]}}]
    if result is not None:
        lines.append({"type": "user", "message": {"content": [
            {"type": "tool_result", "tool_use_id": "tu1", "is_error": error, "content": [{"type": "text", "text": result}]}]}})
    p = tmp_path / "t.jsonl"
    p.write_text("\n".join(json.dumps(x) for x in lines) + "\n")
    return p


VITEST = """
 RUN  v2.1.0 /repo

 ✓ src/a.test.ts (3 tests) 4ms
 × src/b.test.ts > parses dates 3ms
 FAIL  src/b.test.ts > parses dates

 Test Files  1 failed | 1 passed (2)
      Tests  1 failed | 44 passed | 2 skipped (47)
"""

PYTEST = """============ test session starts ============
collected 12 items
tests/test_x.py ..F.........
FAILED tests/test_x.py::test_reads_tail - AssertionError
======= 1 failed, 11 passed in 0.42s ======="""

GO = """=== RUN   TestA
--- PASS: TestA (0.00s)
=== RUN   TestB
--- FAIL: TestB (0.01s)
--- PASS: TestC (0.00s)
FAIL
FAIL\tcrow/internal/api\t0.2s"""


def test_vitest_counts_and_failure(cr, tmp_path):
    t = cr.read_transcript(_transcript(tmp_path, {"command": "cd /x/y && npx vitest run src/b.test.ts"}, VITEST, error=True))["last_tool"]
    assert t["name"] == "Bash" and t["command"] == "npx vitest run src/b.test.ts"
    assert t["result"]["error"] is True
    assert t["result"]["counts"] == {"passed": 44, "failed": 1, "skipped": 2, "first_failed": "src/b.test.ts > parses dates"}
    assert len(t["result"]["head"]) == 6


def test_pytest_counts(cr, tmp_path):
    t = cr.read_transcript(_transcript(tmp_path, {"command": "pytest tests/test_x.py -q"}, PYTEST))["last_tool"]
    assert t["result"]["counts"] == {"passed": 11, "failed": 1, "skipped": 0, "first_failed": "tests/test_x.py::test_reads_tail"}


def test_go_counts(cr, tmp_path):
    t = cr.read_transcript(_transcript(tmp_path, {"command": "go test -v ./internal/api"}, GO))["last_tool"]
    assert t["result"]["counts"] == {"passed": 2, "failed": 1, "skipped": 0, "first_failed": "TestB"}


def test_go_packages_without_v(cr):
    assert cr.test_counts("ok  \tcrow/a\t0.1s\nok  \tcrow/b\t0.2s\n")["passed"] == 2


def test_pending_call_has_no_result(cr, tmp_path):
    t = cr.read_transcript(_transcript(tmp_path, {"file_path": "/a/b/c.ts"}, name="Read"))["last_tool"]
    assert t == {"name": "Read", "command": None, "file": "/a/b/c.ts", "pattern": None, "description": None,
                 "at": "2026-12-10T10:00:00Z", "result": None}


def test_plain_output_has_no_counts(cr, tmp_path):
    t = cr.read_transcript(_transcript(tmp_path, {"command": "ls"}, "a\nb\n\nc"))["last_tool"]
    assert t["result"] == {"error": False, "lines": 3, "head": ["a", "b", "c"], "counts": None}


def test_text_turn_has_no_tool(cr, tmp_path):
    p = tmp_path / "t.jsonl"
    p.write_text(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "done"}]}}) + "\n")
    assert cr.read_transcript(p)["last_tool"] is None
