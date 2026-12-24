"""crow-relaunch against a fake cdx on PATH: no real handoff is ever started."""
import importlib.util
import json
import os
import pty
import shutil
import signal
import subprocess
import sys
from datetime import UTC, datetime
from importlib.machinery import SourceFileLoader

import pytest
from conftest import BIN, PYTHON, run
from test_crow_sessions import LIMIT, reply, transcript, user

sys.path.insert(0, str(BIN))
import crow_children as cc

FAKE_CDX = """#!/usr/bin/env python3
import json, os, sys
log = os.environ["FAKE_CDX_LOG"]
with open(log, "a") as fh:
    fh.write(json.dumps({"argv": sys.argv[1:], "cwd": os.getcwd(),
                         "account": os.environ.get("CROW_ACCOUNT")}) + "\\n")
cmd = sys.argv[1]
if cmd == "can-resume":
    lost = "--conversation" in sys.argv and sys.argv[sys.argv.index("--conversation") + 1] in os.environ.get("FAKE_LOST", "")
    print(json.dumps({"ok": True, "resumable": sys.argv[2] != "stuck" and not lost,
                      "reason": "conversation_not_found" if lost else "supported"}))
elif cmd == "status":
    rows = [{"session_name": n, "enabled": True, "auth_status": "authenticated",
             "remaining_5h_pct": 0 if n in os.environ.get("FAKE_BLOCKED", "").split(",") else 60,
             "remaining_week_pct": 80, "reset_5h_at": "Oct 21 01:00"} for n in ("main", "shared", "mate", "spare")]
    print(json.dumps({"ok": True, "rows": rows}))
elif cmd == "handoff":
    print("handed off")
"""


@pytest.fixture
def cdx(hub, tmp_path):
    d = tmp_path / "fakebin"
    d.mkdir()
    (d / "cdx").write_text(FAKE_CDX)
    (d / "cdx").chmod(0o755)
    log = tmp_path / "cdx.log"
    env = {"PATH": f"{d}:{os.environ['PATH']}", "FAKE_CDX_LOG": str(log)}

    def calls():
        return [json.loads(l) for l in log.read_text().splitlines()] if log.exists() else []
    return env, calls


@pytest.fixture
def session(hub, tmp_path):
    ws = tmp_path / "ws"
    ws.mkdir()
    transcript(hub, "main", "abc-123", [user("ship it"), LIMIT], cwd=str(ws))
    return str(ws.resolve())


def relaunch(hub, cdx, *args, extra=None, input=None):
    return run(hub, "crow-relaunch", *args, env={**cdx[0], **(extra or {})}, input=input)


def handoffs(cdx):
    return [c for c in cdx[1]() if c["argv"][0] == "handoff"]


def test_refuses_without_a_conversation_id(hub, cdx, session):
    for args in (["shared"], ["", "shared"], ["../x", "shared"]):
        r = relaunch(hub, cdx, *args, "--yes")
        assert r.returncode == 1 and ("id is required" in r.stderr), r.stderr
    assert [c for c in cdx[1]() if c["argv"][0] != "configs"] == []


def test_refuses_never_and_unknown_targets(hub, cdx, session):
    for target in ("mate", "nobody", "typo"):
        r = relaunch(hub, cdx, "abc", target, "--yes")
        assert r.returncode == 1 and "not allowed" in r.stderr
    assert handoffs(cdx) == []


def test_refuses_unknown_ambiguous_and_same_account(hub, cdx, session):
    transcript(hub, "main", "abd-456", [user("x"), LIMIT], cwd=session)
    assert "2 interrupted sessions" in relaunch(hub, cdx, "ab", "spare", "--yes").stderr
    assert "conversation_not_found" in relaunch(hub, cdx, "zzz", "spare", "--yes").stderr
    assert "already belongs" in relaunch(hub, cdx, "abc", "main", "--yes").stderr
    assert handoffs(cdx) == []


def test_refuses_a_source_in_a_never_account(hub, cdx, session):
    transcript(hub, "mate", "theirs-1", [user("x"), LIMIT], cwd=session)
    r = relaunch(hub, cdx, "theirs-1", "spare", "--yes")
    assert r.returncode == 1 and "never uses" in r.stderr


def test_hands_off_from_the_last_workspace_that_exists(hub, cdx, tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    a.mkdir(), b.mkdir()
    transcript(hub, "main", "multi", [user("x"), {**reply(), "cwd": str(b), "sessionId": "multi"}, LIMIT], cwd=str(a))
    assert relaunch(hub, cdx, "multi", "spare", "--yes", "--dry-run").returncode == 0
    b.rmdir()
    assert relaunch(hub, cdx, "multi", "spare", "--yes", "--dry-run").returncode == 0
    a.rmdir()
    r = relaunch(hub, cdx, "multi", "spare", "--yes", "--dry-run")
    assert r.returncode == 1 and "exists any more" in r.stderr


def test_refuses_blocked_or_unresumable_targets(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "spare", "--yes", extra={"FAKE_BLOCKED": "spare"})
    assert r.returncode == 1 and "blocked: 5h limit" in r.stderr
    assert handoffs(cdx) == []


def test_dry_run_checks_cdx_and_launches_nothing(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "shared", "--dry-run")
    assert r.returncode == 0, r.stderr
    assert "cdx handoff main shared --source-conversation abc-123" in r.stdout
    assert "nothing launched" in r.stdout
    assert [c["argv"][0] for c in cdx[1]() if c["argv"][0] not in ("configs", "sessions")] == ["can-resume", "can-resume", "status"]
    assert not (hub[0] / "local" / "state" / "relaunches.jsonl").exists()


def test_use_account_hands_off_with_the_id_from_the_workspace(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "spare", "--yes", "--here")
    assert r.returncode == 0, r.stderr
    (h,) = handoffs(cdx)
    assert h["argv"] == ["handoff", "main", "spare", "--source-conversation", "abc-123"]
    assert h["cwd"] == session and h["account"] == "spare"
    rec = json.loads((hub[0] / "local" / "state" / "relaunches.jsonl").read_text())
    assert (rec["conversation_id"], rec["source"], rec["target"]) == ("abc-123", "main", "spare")
    out = run(hub, "crow-sessions", "list").stdout
    assert "0 interrupted session(s), 1 already relaunched" in out


def test_default_opens_a_new_kitty_window(hub, cdx, session, tmp_path):
    d = tmp_path / "winbin"
    d.mkdir()
    log = tmp_path / "setsid.log"
    (d / "setsid").write_text('#!/bin/sh\necho "$@" >> "$SETSID_LOG"\n')
    (d / "setsid").chmod(0o755)
    r = relaunch(hub, cdx, "abc", "spare", "--yes",
                 extra={"PATH": f"{d}:{cdx[0]['PATH']}", "SETSID_LOG": str(log), "CDX_SESSION_NAME": "x",
                        "CROW_TERMINAL": "kitty"})
    assert r.returncode == 0, r.stderr
    line = log.read_text()
    assert "-f kitty --title" in line and f"--directory {session}" in line
    assert line.strip().endswith(f"_run abc-123 main spare {session}")
    assert handoffs(cdx) == []  # the handoff runs inside the window, not here
    assert not (hub[0] / "local" / "state" / "relaunches.jsonl").exists()  # recorded there, once the session is up


def test_window_runner_hands_off_from_the_workspace(hub, cdx, session):
    r = relaunch(hub, cdx, "_run", "abc-123", "main", "spare", session)
    assert r.returncode == 0, r.stderr
    (h,) = handoffs(cdx)
    assert h["cwd"] == session and h["account"] == "spare"


def test_use_account_without_tty_needs_yes(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "spare", input="y\n")
    assert r.returncode == 1 and "--yes" in r.stderr
    assert handoffs(cdx) == []


def test_ask_first_ignores_yes_flag_without_a_terminal(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "shared", "--yes", input="yes\n")
    assert r.returncode == 1 and "typed yes on a terminal" in r.stderr
    assert handoffs(cdx) == []


def test_ask_first_hands_off_when_picked_in_the_deck(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "shared", "--picked", "--here")
    assert r.returncode == 0, r.stderr
    (h,) = handoffs(cdx)
    assert h["argv"] == ["handoff", "main", "shared", "--source-conversation", "abc-123"]


def on_tty(hub, cdx, answer, *args):
    """Run crow-relaunch on a pseudo-terminal and type an answer at its prompt."""
    home, profiles = hub
    env = {**os.environ, **cdx[0], "CROW_HOME": str(home), "CDX_PROFILES": str(profiles)}
    env.pop("CROW_ACCOUNT", None)
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(str(BIN / "crow-relaunch"), [str(BIN / "crow-relaunch"), *args], env)
    out = b""
    sent = False
    while True:
        try:
            chunk = os.read(fd, 1024)
        except OSError:
            break
        if not chunk:
            break
        out += chunk
        if not sent and b"hand off" in out.lower():
            os.write(fd, answer.encode() + b"\n")
            sent = True
    _, status = os.waitpid(pid, 0)
    return os.waitstatus_to_exitcode(status), out.decode(errors="replace")


@pytest.mark.parametrize("answer", ["y", "Y", "no", ""])
def test_ask_first_rejects_anything_but_yes(hub, cdx, session, answer):
    code, out = on_tty(hub, cdx, answer, "abc", "shared", "--yes")
    assert code == 1 and "cancelled" in out
    assert handoffs(cdx) == []


def test_ask_first_hands_off_after_a_typed_yes(hub, cdx, session):
    code, out = on_tty(hub, cdx, "yes", "abc", "shared", "--here")
    assert code == 0, out
    (h,) = handoffs(cdx)
    assert h["argv"] == ["handoff", "main", "shared", "--source-conversation", "abc-123"]


def test_status_recommends_an_unblocked_allowed_account(hub, cdx):
    def status(blocked, fmt=("--json",)):
        return relaunch(hub, cdx, "status", *fmt, extra={"FAKE_BLOCKED": blocked, "CROW_ACCOUNT": "main", "CDX_SESSION_NAME": ""}).stdout
    st = json.loads(status("main"))
    assert st["current_blocked"].startswith("5h limit")
    assert st["recommended"] == "spare"  # use accounts before ask-first ones
    assert "mate" not in [a["name"] for a in st["accounts"]]
    assert json.loads(status("main,spare"))["recommended"] == "shared"
    assert json.loads(status("main,spare,shared"))["recommended"] is None
    text = status("main,spare", fmt=())
    assert "main is blocked" in text and "Recommended target: shared (ask-first)" in text


def test_without_kitty_prints_the_window_command(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "spare", "--yes", extra={"CROW_TERMINAL": "print", "CDX_SESSION_NAME": "x"})
    assert r.returncode == 0, r.stderr
    assert "run this in a new terminal" in r.stdout
    assert f"_run abc-123 main spare {session}" in r.stdout
    assert handoffs(cdx) == []


def test_source_must_still_hold_the_conversation(hub, cdx, session):
    r = relaunch(hub, cdx, "abc", "spare", "--yes", "--here", extra={"FAKE_LOST": "abc-123"})
    assert r.returncode == 1 and "conversation_not_found" in r.stderr and "no fallback" in r.stderr
    assert ["can-resume", "main", "--conversation", "abc-123", "--json"] in [c["argv"] for c in cdx[1]()]
    assert handoffs(cdx) == []


def test_hands_off_a_codex_conversation(hub, cdx, tmp_path):
    ws = tmp_path / "cx-ws"
    ws.mkdir()
    cid = "019a2b3c-0000-7000-8000-00000000c0de"
    day = hub[1] / "main" / "claude-home" / ".codex" / "sessions" / "2026" / "11" / "10"
    day.mkdir(parents=True)
    (day / f"rollout-2026-11-10T09-00-00-{cid}.jsonl").write_text(
        json.dumps({"type": "session_meta", "payload": {"id": cid, "cwd": str(tmp_path / "gone")}}) + "\n"
        + json.dumps({"type": "turn_context", "payload": {"cwd": str(ws)}}) + "\n")
    rows = [{"session": "main", "provider": "codex", "profile_dir": str(hub[1] / "main"),
             "transcripts_dir": str(hub[1] / "main" / "claude-home" / ".codex" / "sessions")}]
    fake = tmp_path / "fakebin" / "cdx"
    fake.write_text(fake.read_text().replace('elif cmd == "handoff":',
                    f'elif cmd == "sessions":\n    print({json.dumps(json.dumps({"ok": True, "sessions": rows}))})\nelif cmd == "handoff":'))
    r = relaunch(hub, cdx, cid, "spare", "--yes", "--here")
    assert r.returncode == 0, r.stderr
    (h,) = handoffs(cdx)
    assert h["argv"] == ["handoff", "main", "spare", "--source-conversation", cid] and h["cwd"] == str(ws.resolve())


# ---------- item_489: a relaunch retires its source ----------

HANDOFF_UP = """#!/usr/bin/env python3
import json, os, subprocess, sys, time
if sys.argv[1] != "handoff":
    os.execv(os.environ["PLAIN_CDX"], sys.argv)
home = os.environ["NEW_HOME"]
os.makedirs(home + "/.claude/sessions", exist_ok=True)
env = {**os.environ, "HOME": home, "CDX_SESSION_NAME": sys.argv[3], "CDX_AGENT_PID": str(os.getpid())}
p = subprocess.Popen([sys.executable, os.environ["FAKE_CLAUDE"]], env=env)
with open(f"{home}/.claude/sessions/{p.pid}.json", "w") as fh:
    json.dump({"sessionId": "new-456", "status": "busy"}, fh)
end = time.time() + 15
while time.time() < end and os.path.exists(os.environ["HOLD"]):
    time.sleep(0.05)
p.kill()
"""


def fake_claude(folder):
    """A script named claude that sleeps. Not /bin/sleep: macOS can hide the environment of its own binaries."""
    path = folder / "claude"
    path.write_text("import time\ntime.sleep(60)\n")
    return str(path)


@pytest.fixture
def source_pane(tmp_path):
    """A live process that looks like the limit-cut source session of abc-123 on main."""
    home = tmp_path / "srchome"
    (home / ".claude/sessions").mkdir(parents=True)
    launcher = subprocess.Popen(["sleep", "60"])
    p = subprocess.Popen([PYTHON, fake_claude(tmp_path)],
                         env={"HOME": str(home), "CDX_SESSION_NAME": "main", "CDX_AGENT_PID": str(launcher.pid)})
    (home / ".claude/sessions" / f"{p.pid}.json").write_text(json.dumps({"sessionId": "abc-123", "status": "idle"}))
    yield p, launcher.pid
    for x in (p, launcher):
        x.kill()
        x.wait()


def test_a_relaunch_ends_the_source_and_the_child_keeps_its_id(hub, cdx, session, source_pane, tmp_path):
    src, launch = source_pane
    st = hub[0] / "local" / "state"
    kid = cc.add("session", "demo", "ship it", account="main", state=st, cwd=session)
    with cc._locked(st) as doc:
        doc["children"][kid["id"]].update(conversation_id="abc-123", launch_pid=launch, state="limit", reset_at=1)
    up = tmp_path / "upbin"
    up.mkdir()
    (up / "cdx").write_text(HANDOFF_UP)
    (up / "cdx").chmod(0o755)
    hold = tmp_path / "hold"
    hold.touch()
    env = {**os.environ, **cdx[0], "PATH": f"{up}:{cdx[0]['PATH']}", "PLAIN_CDX": str(tmp_path / "fakebin" / "cdx"),
           "NEW_HOME": str(tmp_path / "newhome"), "FAKE_CLAUDE": fake_claude(tmp_path), "HOLD": str(hold),
           "CROW_RELAUNCH_POLL": "0.1", "CROW_HOME": str(hub[0]), "CDX_PROFILES": str(hub[1]), "CROW_CHILD_ID": "h-caller",
           "CROW_TERMINAL": "print"}
    p = subprocess.Popen([PYTHON, str(BIN / "crow-relaunch"), "_run", "abc-123", "main", "spare", session], env=env)
    try:
        assert src.wait(timeout=12) == -signal.SIGTERM
        # AC3: one live row, same id, on the new account and conversation.
        live = cc.listing(cc.refresh(st))
        assert [(c["id"], c["account"], c["conversation_id"], c["live"]) for c in live] == [(kid["id"], "spare", "new-456", True)]
        assert "reset_at" not in live[0] and launch in live[0]["retired_pids"]
        # the new session carries the child's own id, never the caller's
        assert cc.find_launches(kid["id"]) == [live[0]["launch_pid"]]
        assert live[0]["launch_pid"] not in cc.find_launches("h-caller")
        # AC2: the source is refused with the newest copy's id, before any cdx call.
        n = len(cdx[1]())
        r = relaunch(hub, cdx, "abc", "spare", "--yes")
        assert r.returncode == 1 and "already relaunched" in r.stderr and "new-456 on spare" in r.stderr
        assert [c for c in cdx[1]()[n:] if c["argv"][0] in ("can-resume", "handoff")] == []
    finally:
        hold.unlink()
        assert p.wait(timeout=20) == 0
    # AC6: the new session is gone too: done, not live.
    got = cc.refresh(st)["children"][kid["id"]]
    assert (got["state"], got["live"]) == ("done", False)


def test_a_handoff_that_never_comes_up_leaves_the_source(hub, cdx, session, source_pane):
    r = relaunch(hub, cdx, "_run", "abc-123", "main", "spare", session, extra={"CROW_RELAUNCH_POLL": "0.1"})
    assert r.returncode == 0 and source_pane[0].poll() is None
    assert "superseded" not in cc.read(hub[0] / "local" / "state")


def load_relaunch():
    loader = SourceFileLoader("crow_relaunch_bin", str(BIN / "crow-relaunch"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod


# AC1: Escape cancels the automatic continue when the banner shows, and never lands in an open prompt.
@pytest.mark.parametrize("screen, prompt, plan", [
    (["old text", "Usage limit reached", "\x1b[2mContinuing automatically\x1b[0m at 14:41"], None, ["escape", "terminate"]),
    (["> "], None, ["terminate"]),
    (["continuing automatically", *["later line"] * 30], None, ["terminate"]),
    (["Continuing automatically at 14:41"], "a question", ["terminate"]),
])
def test_retire_plan(monkeypatch, screen, prompt, plan):
    m = load_relaunch()
    monkeypatch.setattr(m.crow_term, "tmux_locate", lambda pid: "%1")
    monkeypatch.setattr(m.crow_term, "screen_of", lambda pane: {"lines": screen})
    monkeypatch.setattr(m.crow_lib, "prompt_state", lambda pid: prompt)
    assert m.retire_plan(42) == plan


def test_retire_presses_escape_then_ends_the_session(monkeypatch, source_pane):
    m, sent = load_relaunch(), []
    monkeypatch.setattr(m, "shows_banner", lambda pid: True)
    monkeypatch.setattr(m.crow_term, "send_escape", lambda pid: sent.append((pid, source_pane[0].poll())))
    assert m.retire(source_pane[0].pid)
    assert sent == [(source_pane[0].pid, None)] and source_pane[0].wait(timeout=5) == -signal.SIGTERM


def test_dry_run_names_the_source_it_would_end(hub, cdx, session, source_pane):
    r = relaunch(hub, cdx, "abc", "spare", "--dry-run")
    assert r.returncode == 0 and f"end source session pid {source_pane[0].pid}" in r.stdout, r.stderr
    assert source_pane[0].poll() is None


def test_rescue_leaves_a_superseded_conversation_alone(hub, cdx, tmp_path):
    ws = tmp_path / "ws"
    ws.mkdir()
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    transcript(hub, "main", "abc-123", [user("ship it"), {**LIMIT, "timestamp": now}], cwd=str(ws))
    cc.take_over("abc-123", "main", "spare", 1, "new-456", state=hub[0] / "local" / "state")
    r = relaunch(hub, cdx, "rescue", "main", "--dry-run")
    assert "left alone" in r.stdout and "new-456 on spare" in r.stdout and "nothing to rescue" in r.stdout, r.stdout + r.stderr


# ---------- item_366: a headless rescue only counts sessions that started ----------

C1, C2 = (f"c{os.getpid() % 100000}-{i}" for i in (1, 2))  # launches are found through /proc: ids of this run only

HEADLESS_BIN = """#!/usr/bin/env python3
import os, sys
if sys.argv[1] != "handoff":
    os.execv(os.environ["PLAIN_CDX"], sys.argv)
from cdx_manager import cli
sys.exit(cli.main(sys.argv[1:], {}))
"""

# The target always has a live session: the launch asks, as the real handoff does.
HEADLESS_CLI = """
import json, os, subprocess, sys
class CdxError(Exception):
    exit_code = 1
def wants_json(argv): return False
def format_error(e): return str(e)
def main(argv, options):
    cid = argv[-1]
    with open(os.environ["FAKE_CDX_LOG"], "a") as fh:
        fh.write(json.dumps({"argv": argv}) + "\\n")
    if cid in os.environ.get("FAKE_FAIL", ""):
        raise CdxError("source transcript unresolved")
    if (options.get("input") or input)("Launch a second session anyway? [y/N] ") != "y":
        raise CdxError("Launch cancelled.")
    if cid in os.environ.get("FAKE_HANG", ""):
        input("Sign in first: ")
    home = os.path.join(os.environ["NEW_HOME"], cid)
    os.makedirs(home + "/.claude/sessions", exist_ok=True)
    env = {**os.environ, "HOME": home, "CDX_SESSION_NAME": argv[2], "CDX_AGENT_PID": str(os.getpid())}
    p = subprocess.Popen([sys.executable, os.environ["FAKE_CLAUDE"]], env=env)
    with open(f"{home}/.claude/sessions/{p.pid}.json", "w") as fh:
        json.dump({"sessionId": "new-" + cid, "status": "busy"}, fh)
    return p.wait()
"""


@pytest.fixture
def headless(hub, cdx, tmp_path):
    """Two sessions cut on main and a private tmux server. rescue(*args, **env) -> (exit code, JSON reply, stderr)."""
    if not shutil.which("tmux"):
        pytest.skip("tmux not installed")
    up = tmp_path / "upbin"
    (up / "cdx_manager").mkdir(parents=True)
    (up / "cdx").write_text(HEADLESS_BIN)
    (up / "cdx").chmod(0o755)
    (up / "cdx_manager" / "__init__.py").touch()
    (up / "cdx_manager" / "cli.py").write_text(HEADLESS_CLI)
    ws = tmp_path / "ws"
    ws.mkdir()
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    for cid in (C1, C2):
        transcript(hub, "main", cid, [user("ship it"), {**LIMIT, "timestamp": now}], cwd=str(ws))
    env = {**cdx[0], "PATH": f"{up}:{cdx[0]['PATH']}", "PYTHONPATH": str(up), "PLAIN_CDX": str(tmp_path / "fakebin" / "cdx"),
           "NEW_HOME": str(tmp_path / "newhome"), "FAKE_CLAUDE": fake_claude(tmp_path), "TMUX_TMPDIR": str(tmp_path),
           "CROW_TERMINAL": "headless", "CROW_TERM_SETTLE": "0.2", "CROW_RELAUNCH_POLL": "0.1", "CROW_RELAUNCH_START_WAIT": "15"}

    def rescue(*args, **extra):
        r = run(hub, "crow-relaunch", "rescue", "main", "--to", "spare", "--json", *args, env={**env, **extra})
        return r.returncode, json.loads(r.stdout or "null"), r.stderr

    rescue.env = env
    rescue.windows = lambda: subprocess.run(["tmux", "list-sessions"], capture_output=True, text=True, check=False,
                                            env={**os.environ, "TMUX_TMPDIR": str(tmp_path)}).stdout.splitlines()
    yield rescue
    subprocess.run(["tmux", "kill-server"], capture_output=True, check=False,
                   env={k: v for k, v in {**os.environ, "TMUX_TMPDIR": str(tmp_path)}.items() if k != "TMUX"})


def moved(hub):
    log = hub[0] / "local" / "state" / "relaunches.jsonl"
    return sorted(json.loads(ln)["conversation_id"] for ln in log.read_text().splitlines()) if log.exists() else []


def listed(rescue):
    return sorted(s["id"] for s in rescue("--dry-run")[1]["sessions"])


def test_a_headless_rescue_starts_two_sessions_on_a_busy_target(hub, headless):
    rc, res, err = headless("--only", f"{C1},{C2}", "--picked")
    assert (rc, res["ok"], res["message"]) == (0, True, "moved 2 of 2 sessions from main to spare"), err
    assert moved(hub) == [C1, C2] and len(headless.windows()) == 2
    for cid in (C1, C2):
        assert len(cc.find_launches(cc.source_key(cid, "main"), var=cc.RELAUNCH_VAR)) == 1
    assert listed(headless) == []


@pytest.mark.parametrize("settle", ["3", "0"])  # the handoff fails within the settle wait, or after it
def test_a_failed_headless_handoff_stays_listed(hub, headless, settle):
    rc, res, _ = headless("--only", f"{C1},{C2}", "--picked", FAKE_FAIL=C1, CROW_TERM_SETTLE=settle)
    assert rc == 1 and not res["ok"] and res["message"].startswith("moved 1 of 2 sessions") and f"{C1}: " in res["message"]
    if settle == "3":
        assert "source transcript unresolved" in res["message"]
    assert moved(hub) == [C2] and listed(headless) == [C1] and len(headless.windows()) == 1


def test_a_headless_handoff_stuck_on_a_question_is_closed_and_stays_listed(hub, headless):
    rc, res, _ = headless("--only", C1, "--picked", FAKE_HANG=C1, CROW_RELAUNCH_START_WAIT="2")
    assert rc == 1 and res["message"].startswith("moved 0 of 1 session ") and "Sign in first" in res["message"]
    assert moved(hub) == [] and listed(headless) == [C1, C2] and headless.windows() == []


def test_a_single_headless_relaunch_fails_when_the_handoff_does(hub, headless, cdx):
    r = relaunch(hub, cdx, C1, "spare", "--yes", extra={**headless.env, "FAKE_FAIL": C1, "CROW_TERM_SETTLE": "3"})
    assert r.returncode == 1 and "source transcript unresolved" in r.stderr and moved(hub) == []
