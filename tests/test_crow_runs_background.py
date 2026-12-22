"""A session waiting on its own background command or agent is working, not waiting on the owner (item_507)."""
import importlib.machinery
import importlib.util
import json
import os

import pytest
from conftest import BIN
from test_cdx_agent_state import fake_proc, profiles, record  # noqa: F401  profiles is a fixture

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


LAUNCHED = ("Async agent launched successfully. (This tool result is internal metadata.)\nagentId: {} (internal ID)\n"
            "The agent is working in the background.")


def structured(text, res, ts="2026-12-22T14:18:33.000Z"):
    return json.dumps({"type": "user", "timestamp": ts, "toolUseResult": res, "message": {"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": "t", "content": [{"type": "text", "text": text}]}]}})


def agent(aid="a1", **kw):
    return structured(LAUNCHED.format(aid), {"isAsync": True, "status": "async_launched", "agentId": aid}, **kw)


def queued(aid, call="t"):
    return json.dumps({"type": "queue-operation", "operation": "enqueue", "content": NOTE.format(aid).replace(">t<", f">{call}<")})


def test_an_agent_is_open_until_its_notification():
    assert cr.open_tasks([result(LAUNCHED.format("a1"))]) == ["agent"]  # text only
    assert cr.open_tasks([agent(), SAYS]) == ["agent"]
    assert cr.open_background([agent(), SAYS, queued("a1")]) == 0


def test_a_resumed_agent_is_open_again():
    resumed = structured('{"success":true,"message":"Resuming agent a1","resumedAgentId":"a1"}', {"success": True, "resumedAgentId": "a1"})
    lines = [agent(), queued("a1", "call1"), resumed]
    assert cr.open_background(lines) == 1
    assert cr.open_background([*lines, queued("a1", "call1")]) == 1  # the first end, delivered late
    assert cr.open_background([*lines, queued("a1", "call2")]) == 0


def test_what_does_not_count_as_open():
    quoted = structured("notes\n" + LAUNCHED.format("a9"), {"stdout": "", "stderr": ""})
    assert cr.open_background([quoted, result("notes\n" + LAUNCHED.format("a9"))]) == 0
    done = structured("The report", {"status": "completed", "agentId": "a2"})  # a foreground agent
    assert cr.open_background([done]) == 0
    stop = structured('{"message":"Successfully stopped task: b1 (sleep 9)","task_id":"b1"}', {"task_id": "b1"})
    assert cr.open_tasks([COMMAND]) == ["command"]
    assert cr.open_background([COMMAND, stop]) == 0
    # A task of an earlier process of the same conversation died with it.
    start = cr.datetime.fromisoformat("2026-12-22T15:00:00+00:00").timestamp()
    assert cr.open_background([agent()], since=start) == 0
    assert cr.open_background([agent(ts="2026-12-22T15:00:05.000Z")], since=start) == 1


COMMAND = structured("Command running in background with ID: b1. Output", {"backgroundTaskId": "b1"})
OWN_AGENT, OWN_COMMAND = "waiting on its own agent", "waiting on its own command"
PERMISSION = {"id": "p", "tool": "Bash", "detail": "npm test"}


@pytest.mark.parametrize(("cdx", "reason", "lines", "prompt", "want"), [
    ("done", None, [agent()], None, ("working", OWN_AGENT)),
    ("done", None, [COMMAND], None, ("working", OWN_COMMAND)),
    ("done", None, [agent(), agent("a2")], None, ("working", "waiting on 2 of its own agents")),
    ("waiting", "idle_prompt", [agent()], None, ("working", OWN_AGENT)),
    ("done", None, [agent(), queued("a1")], None, ("idle", None)),
    ("waiting", "idle_prompt", [], None, ("idle", "idle_prompt")),
    ("waiting", "permission_prompt", [agent()], None, ("waiting", "permission_prompt")),
    ("done", None, [agent()], PERMISSION, ("waiting", None)),
    ("failed", "server_error", [agent()], None, ("failed", "server_error")),
    ("limit", None, [agent()], None, ("limit", None)),
    (None, None, [agent()], None, ("working", OWN_AGENT)),  # no cdx record: /proc and the transcript
])
def test_session_state_with_open_tasks(monkeypatch, tmp_path, profiles, cdx, reason, lines, prompt, want):  # noqa: F811
    if cdx:
        record(profiles, "main", 500, cdx, reason=reason)
    proc = fake_proc(tmp_path, 900, 500)
    path = cr.transcript_path(proc["home"], proc["cwd"], "s900")
    path.parent.mkdir(parents=True)
    path.write_text("\n".join([*lines, SAYS]) + "\n")
    os.utime(path, (1, 1))  # quiet for long: only the open task says it works
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {})  # no real cdx query per case
    monkeypatch.setattr(cr, "agent_procs", lambda: [proc])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: prompt)
    a = cr.collect()["agents"][0]
    assert (a["state"], a["state_reason"]) == want
