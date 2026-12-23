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
    monkeypatch.setattr(cr, "cdx_tasks", lambda account, conv, path=None: None)  # a cdx without the field
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {})  # no real cdx query per case
    monkeypatch.setattr(cr, "agent_procs", lambda: [proc])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: prompt)
    a = cr.collect()["agents"][0]
    assert (a["state"], a["state_reason"]) == want


# ---- cdx lists the background tasks (item_475) ----
T0, T1 = "2026-12-22T14:00:00+00:00", "2026-12-22T14:18:33+00:00"


def listed(kind="subagent", state="running", call="c1", at=T1, label="Audit the specs"):
    return {"kind": kind, "description": label, "started_at": at, "state": state, "tool_use_id": call}


def run_row(tmp_path, monkeypatch, lines=(SAYS,), **kw):
    path = tmp_path / "run.jsonl"
    path.write_text("\n".join(lines) + "\n")
    os.utime(path, (1, 1))
    monkeypatch.setattr(cr, "run_transcript", lambda row: path)
    return {"run_id": "r1", "status": "running", "provider": "claude", "session": "test", "conversation_id": "s1",
            "started_at": T0, "stalled": True, "stall_reason": "no_activity", **kw}


@pytest.mark.parametrize(("tasks", "lines", "stalled"), [
    ([listed()], [SAYS], False),
    ([listed("monitor")], [SAYS], False),
    ([listed(state="completed")], [SAYS], True),
    ([], [SAYS], True),
    ([listed(at="2026-12-22T13:00:00+00:00")], [SAYS], True),  # died with an earlier process
    ([], [COMMAND], False),  # moved to the background on its timeout: cdx does not list it
    (None, [agent()], True),  # an older cdx: as before
])
def test_a_run_with_a_running_task_is_not_killed(tmp_path, monkeypatch, tasks, lines, stalled):
    monkeypatch.setattr(cr, "cdx_tasks", lambda account, conv, path=None: tasks)
    monkeypatch.setattr(cr, "STUCK", tmp_path / "stuck.json")
    killed = []
    monkeypatch.setattr(cr, "kill_run", killed.append)
    row = run_row(tmp_path, monkeypatch, lines)
    assert cr.watchdog(row) == ("no_activity" if stalled else None)
    assert len(killed) == stalled
    row.pop("stalled")
    assert cr.stall_of(row)[0] is stalled


@pytest.mark.parametrize(("answer", "killed"), [
    ("", 0),  # sh on a non-zero exit
    ("Traceback", 0),
    ("[]", 0),
    ('{"ok": false}', 0),
    ('{"ok": true}', 1),  # an older cdx without the field
    ('{"ok": true, "background_tasks": []}', 1),
])
def test_a_failed_cdx_call_never_kills(tmp_path, monkeypatch, answer, killed):
    monkeypatch.setattr(cr, "sh", lambda *a, **k: answer)
    monkeypatch.setattr(cr, "BG_CACHE", tmp_path / "bg")
    monkeypatch.setattr(cr, "STUCK", tmp_path / "stuck.json")
    hit = []
    monkeypatch.setattr(cr, "kill_run", hit.append)
    row = run_row(tmp_path, monkeypatch)
    assert cr.watchdog(row) == ("no_activity" if killed else None)
    row.pop("stalled")
    assert cr.watchdog(row) == ("transcript_idle" if killed else None)
    assert len(hit) == 2 * killed


def test_a_failed_call_is_asked_again_and_leaves_the_scan(tmp_path, monkeypatch):
    path = tmp_path / "s.jsonl"
    path.write_text("a")
    monkeypatch.setattr(cr, "BG_CACHE", tmp_path / "bg")
    monkeypatch.setattr(cr, "sh", lambda *a, **k: "")
    failed = cr.cdx_tasks("test", "s1", path)
    assert failed is cr.CALL_FAILED
    own, ended = cr.task_scan([agent()])
    assert cr.running_tasks(failed, own, ended) == cr.running_tasks(None, own, ended) != []
    monkeypatch.setattr(cr, "sh", lambda *a, **k: json.dumps({"ok": True, "background_tasks": [listed()]}))
    assert cr.cdx_tasks("test", "s1", path) == [listed()]


def test_the_row_field_wins_over_a_query(tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "cdx_tasks", lambda *a: pytest.fail("asked cdx"))
    assert cr.stall_of(run_row(tmp_path, monkeypatch, background_tasks=[listed()])) == (False, None)


def test_running_tasks_merges_cdx_and_the_transcript():
    own, ended = cr.task_scan([agent(), COMMAND, queued("b1", "x")])
    assert [t["kind"] for t in own] == ["agent"] and ended == {"t"}
    row = {"kind": "agent", "label": "Audit the specs", "started_at": T1}
    assert cr.running_tasks([listed()], [], set()) == [row]
    assert cr.running_tasks([listed(call="t")], [], ended) == []  # the transcript saw it end first
    assert cr.running_tasks([listed(call="t")], own, set()) == [row]  # once, not twice
    assert cr.running_tasks(None, own, set())[0]["kind"] == "agent"


def test_cdx_tasks_asks_once_per_transcript_version(tmp_path, monkeypatch):
    calls, path = [], tmp_path / "s.jsonl"
    path.write_text("a")
    monkeypatch.setattr(cr, "BG_CACHE", tmp_path / "bg")
    monkeypatch.setattr(cr, "sh", lambda *a, **k: calls.append(a) or json.dumps({"ok": True, "background_tasks": [listed()]}))
    assert cr.cdx_tasks("test", "s1", path) == cr.cdx_tasks("test", "s1", path) == [listed()]
    assert len(calls) == 1
    path.write_text("ab")
    cr.cdx_tasks("test", "s1", path)
    assert len(calls) == 2
    monkeypatch.setattr(cr, "sh", lambda *a, **k: '{"ok": true}')
    path.write_text("abc")
    assert cr.cdx_tasks("test", "s1", path) is None


def session_row(monkeypatch, tmp_path, profiles, tasks, lines=(SAYS,), argv=(), cdx="done"):  # noqa: F811
    record(profiles, "main", 500, cdx)
    proc = fake_proc(tmp_path, 900, 500)
    proc["argv"] = [*proc["argv"], *argv]
    proc["started"] = cr.datetime.fromisoformat(T0).timestamp()
    path = cr.transcript_path(proc["home"], proc["cwd"], "s900")
    path.parent.mkdir(parents=True)
    path.write_text("\n".join(lines) + "\n")
    os.utime(path, (1, 1))
    monkeypatch.setattr(cr, "cdx_tasks", lambda account, conv, path=None: tasks)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "agent_procs", lambda: [proc])
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: None)
    monkeypatch.setattr(cr.crow_lib, "pending_prompt", lambda pid, meta: None)
    return cr.collect()["agents"][0]


@pytest.mark.parametrize(("argv", "cdx", "tasks", "want"), [
    ([], "done", [listed()], ("working", OWN_AGENT)),
    (["-p"], "done", [listed()], ("working", OWN_AGENT)),
    ([], "done", [listed("monitor")], ("idle", None)),  # listed, not waited on
    ([], "done", [listed("workflow")], ("working", "waiting on its own workflow")),
])
def test_state_reads_the_cdx_list(monkeypatch, tmp_path, profiles, argv, cdx, tasks, want):  # noqa: F811
    a = session_row(monkeypatch, tmp_path, profiles, tasks, argv=argv, cdx=cdx)
    assert (a["state"], a["state_reason"]) == want
    assert a["background_tasks"][0]["started_at"] == T1


# ---- a launch that started nothing: cdx lists it as running from the call alone ----
def call(name="Bash", **kw):
    return json.dumps({"type": "assistant", "message": {"content": [
        {"type": "tool_use", "id": "c1", "name": name, "input": {"run_in_background": True, "command": "npm test", **kw}}]}})


def answer(text, res=None, error=False):
    block = {"type": "tool_result", "tool_use_id": "c1", "content": text, **({"is_error": True} if error else {})}
    e = {"type": "user", "timestamp": T1, "message": {"role": "user", "content": [block]}}
    return json.dumps({**e, "toolUseResult": res} if res is not None else e)


DENIED = answer("Permission to use Bash has been denied.", "Error: Permission to use Bash has been denied.", error=True)
STARTED = "Command running in background with ID: b1. Output"
LAUNCHES = [  # cdx kind, transcript, still running
    ("shell", [call(), DENIED], False),
    ("subagent", [call("Agent"), DENIED], False),
    ("monitor", [call("Monitor"), DENIED], False),
    ("workflow", [call("Workflow"), answer("<tool_use_error>bad script</tool_use_error>", error=True)], False),
    ("shell", [DENIED], False),  # the call itself is before the scanned part
    ("shell", [call(), answer("ok", {"stdout": "ok", "stderr": ""})], False),  # ran in the foreground
    ("shell", [call(), answer("ok")], False),
    ("subagent", [call("Agent"), answer("The report", {"status": "completed", "agentId": "a1"})], False),
    ("shell", [call()], True),  # no result yet
    ("shell", [call(), answer(STARTED, {"stdout": "", "backgroundTaskId": "b1"})], True),
    ("shell", [call(), answer(STARTED)], True),
    ("subagent", [call("Agent"), answer(LAUNCHED.format("a1"), {"isAsync": True, "status": "async_launched", "agentId": "a1"})], True),
    ("monitor", [call("Monitor"), answer("Monitor started (task m1)", {"taskId": "m1", "persistent": False})], True),
    ("monitor", [call("Monitor"), answer("Monitor started (task m1)")], True),
    ("workflow", [call("Workflow"), answer("Workflow launched", {"status": "async_launched", "taskId": "w1"})], True),
]


@pytest.mark.parametrize(("kind", "lines", "runs"), LAUNCHES)
def test_a_launch_that_started_nothing_does_not_run(kind, lines, runs):
    own, ended = cr.task_scan(lines)
    assert len(cr.running_tasks([listed(kind)], own, ended)) == runs


@pytest.mark.parametrize(("kind", "lines", "runs"), LAUNCHES)
def test_a_run_stalls_on_a_launch_that_started_nothing(tmp_path, monkeypatch, kind, lines, runs):
    monkeypatch.setattr(cr, "cdx_tasks", lambda account, conv, path=None: [listed(kind)])
    row = run_row(tmp_path, monkeypatch, [*lines, SAYS])
    assert cr.stall_of(row) == ((False, None) if runs else (True, "no_activity"))
    row.pop("stalled")
    assert cr.stall_of(row) == ((False, None) if runs else (True, "transcript_idle"))


@pytest.mark.parametrize("runs", [False, True])
def test_a_refusal_before_the_tail_still_counts(tmp_path, monkeypatch, runs):
    monkeypatch.setattr(cr, "TAIL_BYTES", 2000)
    monkeypatch.setattr(cr, "cdx_tasks", lambda account, conv, path=None: [listed("shell")])
    first = answer(STARTED, {"stdout": "", "backgroundTaskId": "b1"}) if runs else DENIED
    row = run_row(tmp_path, monkeypatch, [call(), first, *[SAYS] * 40])
    assert cr.stall_of(row)[0] is not runs
    assert len(cr.read_transcript(tmp_path / "run.jsonl", listed=[listed("shell")])["background_tasks"]) == runs


@pytest.mark.parametrize(("kind", "name"), [("shell", "Bash"), ("subagent", "Agent"), ("workflow", "Workflow")])
def test_a_session_with_a_refused_launch_waits_on_the_owner(monkeypatch, tmp_path, profiles, kind, name):  # noqa: F811
    a = session_row(monkeypatch, tmp_path, profiles, [listed(kind)], [call(name), DENIED, SAYS])
    assert (a["state"], a["state_reason"], a["background_tasks"]) == ("idle", None, [])
