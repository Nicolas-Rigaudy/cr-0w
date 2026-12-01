"""A session waiting on its own background command is working, not waiting on the owner."""
import importlib.machinery
import importlib.util
import json
import os

from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_bg", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_bg", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)


def result(text):
    return json.dumps({"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "content": text}]}})


SAYS = json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "Waiting on the tests."}]}})
NOTE = "<task-notification>\n<task-id>{}</task-id>\n<tool-use-id>t</tool-use-id>\n<status>completed</status>"


def test_open_until_the_notification_is_queued(tmp_path):
    lines = [result("Command did not complete within its 120s timeout and was moved to the background (ID: b1). Output"),
             result("Command running in background with ID: b2. Output is being written"),
             json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Bash",
                                                                      "input": {"command": "echo '(ID: b9)'"}}]}}), SAYS]
    assert cr.open_background(lines) == 2
    lines.append(json.dumps({"type": "queue-operation", "operation": "enqueue", "content": NOTE.format("b1")}))
    lines.append(json.dumps({"type": "user", "message": {"role": "user", "content": NOTE.format("b2")}}))
    assert cr.open_background(lines) == 0
    p = tmp_path / "s.jsonl"
    p.write_text("\n".join(lines[:2] + [SAYS]) + "\n")
    t = cr.read_transcript(p)
    assert t["ends_on_text"] and t["bg_open"] == 2
