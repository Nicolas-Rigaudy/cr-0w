"""Hub and repo sessions talk both ways (item_338): crow-talk against a fake /proc and a fake cdx.
No test reaches a live session: every cdx call goes to the fake, which logs argv and messages."""
import json
import os
import stat
import sys
import time

import pytest
import yaml
from conftest import run

# Scripts run through `env python3`: keep the interpreter with the test deps first on PATH.
PYDIR = os.path.dirname(sys.executable)

FAKE_CDX = """#!/bin/sh
echo "$@" >> {log}
case "$1" in
  vision) if [ -n "$VISION" ]; then echo "$VISION"; else echo "no_vision_target" >&2; exit 3; fi ;;
  set) echo '{{"ok": true}}' ;;
  configs) if [ -n "$CONFIGS" ]; then printf '%s\\n' "$CONFIGS"; else echo '{{}}'; fi ;;
  send) case "$*" in
          *--status*) if [ -n "$NOCHANNEL" ]; then echo '{{"ok": false, "error": "no endpoint"}}'; exit 1; fi
                      echo '{{"ok": true, "pending": 0}}' ;;
          *) cat >> {msgs}; echo "|$2|$4|$6" >> {msgs}; echo '{{"ok": true}}' ;;
        esac ;;
  conversation) cat <<'EOF'
{{"ok": true, "status": "ok", "entries": [
 {{"role": "user", "text": "open the MR", "at": "2026-12-09T10:00:00Z"}},
 {{"role": "tool", "text": "", "tool_name": "Bash", "tool_summary": "glab mr create", "at": "2026-12-09T10:01:00Z"}},
 {{"role": "assistant", "text": "MR !7 opened:\\nhttps://forge/side/-/merge_requests/7", "at": "2026-12-09T10:02:00Z"}}]}}
EOF
  ;;
  *) echo '{{}}' ;;
esac
"""


@pytest.fixture
def world(hub, tmp_path):
    """A registry with one personal repo, a fake cdx on PATH and an empty fake /proc."""
    home, _ = hub
    side = tmp_path / "repos" / "side"
    side.mkdir(parents=True)
    (home / "local/projects.yaml").write_text(yaml.safe_dump({"projects": [
        {"name": "hub", "scope": "personal", "path": str(home), "forge": "none"},
        {"name": "side", "scope": "personal", "path": str(side), "forge": "github"},
    ]}))
    d = tmp_path / "fakebin"
    d.mkdir()
    log, msgs = tmp_path / "cdx.log", tmp_path / "msgs.txt"
    f = d / "cdx"
    f.write_text(FAKE_CDX.format(log=log, msgs=msgs))
    f.chmod(f.stat().st_mode | stat.S_IEXEC)
    proc = tmp_path / "proc"
    proc.mkdir()
    env = {"PATH": f"{d}:{PYDIR}:/usr/bin:/bin", "CROW_PROC": str(proc), "CDX_SESSION_NAME": "", "CDX_AGENT_PID": ""}
    return {"home": home, "side": side, "proc": proc, "env": env, "log": log, "msgs": msgs, "tmp": tmp_path}


def agent(w, pid, account, launcher, cwd, started, argv=("claude",), conv=""):
    """A fake claude process: cmdline, environ, cwd link, and Claude's own session file under its HOME."""
    d = w["proc"] / str(pid)
    d.mkdir()
    phome = w["tmp"] / f"phome-{pid}"
    (phome / ".claude/sessions").mkdir(parents=True)
    if conv:
        (phome / ".claude/sessions" / f"{pid}.json").write_text(json.dumps({"sessionId": conv}))
    (d / "cmdline").write_bytes(b"\0".join(a.encode() for a in argv) + b"\0")
    env = {"HOME": str(phome), "CDX_SESSION_NAME": account, "CDX_AGENT_PID": str(launcher)}
    (d / "environ").write_bytes(b"\0".join(f"{k}={v}".encode() for k, v in env.items()) + b"\0")
    os.symlink(cwd, d / "cwd")
    os.utime(d / "cmdline", (started, started))


def talk(w, *args, input=None, env=None):
    return run((w["home"], w["tmp"] / "profiles"), "crow-talk", *args, input=input, env={**w["env"], **(env or {})})


def sent(w):
    return w["msgs"].read_text() if w["msgs"].exists() else ""


# AC1: the repo session reports MR opened to the hub without owner relay, labelled with its project.
def test_report_goes_to_the_named_hub_launch(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    agent(w, 200, "acct1", 190, w["side"], 2000)
    r = talk(w, "hub", "--from", "side", "--hub", "acct1", "--pid", "90", "MR opened: https://forge/side/7",
             env={"CDX_SESSION_NAME": "acct1", "CDX_AGENT_PID": "190"})
    assert r.returncode == 0, r.stderr
    assert "send acct1 --pid 90 --from side - --json" in w["log"].read_text()
    assert "MR opened: https://forge/side/7" in sent(w)


def test_report_falls_back_to_the_vision_hub_when_the_named_one_is_gone(world):
    w = world
    agent(w, 100, "acct2", 91, w["home"], 1000)       # the hub, restarted on another account
    agent(w, 101, "acct2", 92, w["side"], 3000)       # a repo session on the same account: never the target
    agent(w, 102, "acct2", 93, w["home"], 1500, argv=("claude", "-p", "x"))  # a headless run in the hub dir
    r = talk(w, "hub", "--from", "side", "--hub", "acct1", "--pid", "90", "-", input="blocked: need the forge token",
             env={"VISION": "acct2"})
    assert r.returncode == 0, r.stderr
    log = w["log"].read_text()
    assert "vision --resolve" in log and "send acct2 --pid 91 --from side - --json" in log
    assert "blocked: need the forge token" in sent(w)


def test_hub_pid_names_the_hub_launch_only(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    agent(w, 101, "acct1", 91, w["side"], 3000)
    r = talk(w, "hub-pid", "acct1")
    assert (r.returncode, r.stdout) == (0, "90\n"), r.stderr
    assert talk(w, "hub-pid", "acct2").returncode == 1


def test_report_never_goes_to_the_sender_itself(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    r = talk(w, "hub", "--from", "side", "--hub", "acct1", "--pid", "90", "done", "--json",
             env={"CDX_SESSION_NAME": "acct1", "CDX_AGENT_PID": "90"})
    assert r.returncode == 1
    assert json.loads(r.stdout)["message"] == "the hub target is this session itself"
    assert sent(w) == ""


def test_report_without_a_hub_is_refused_with_the_reason(world):
    w = world
    r = talk(w, "hub", "--from", "side", "done")
    assert r.returncode == 1 and "no hub to report to: no_vision_target" in r.stderr
    r = talk(w, "hub", "--from", "side", "done", env={"VISION": "acct2"})
    assert r.returncode == 1 and "no live hub session on acct2" in r.stderr
    assert sent(w) == ""


# AC2: the hub lists and reads the repo session from `cdx conversation`.
def test_ls_lists_repo_sessions_and_leaves_the_hub_and_runs_out(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    agent(w, 200, "acct1", 190, w["side"], 2000, conv="c-200")
    wt = w["tmp"] / "repos" / "side.wt" / "fix"
    wt.mkdir(parents=True)
    agent(w, 201, "acct2", 191, wt, 2500, argv=("claude", "--print", "x"))
    rows = json.loads(talk(w, "ls", "--json").stdout)["sessions"]
    assert [(s["project"], s["pid"], s["conversation_id"]) for s in rows] == [("side", 200, "c-200")]


def test_read_prints_the_conversation_as_short_lines(world):
    w = world
    agent(w, 200, "acct1", 190, w["side"], 2000, conv="c-200")
    r = talk(w, "read", "side", "--limit", "10")
    assert r.returncode == 0, r.stderr
    assert "conversation acct1 --conversation c-200 --tail 10 --limit 10 --json" in w["log"].read_text()
    out = r.stdout.splitlines()
    assert out[0].startswith("# side · acct1 · pid 200")
    assert out[1:] == ["[10:00] user: open the MR", "[10:01] tool: Bash: glab mr create",
                       "[10:02] assistant: MR !7 opened: https://forge/side/-/merge_requests/7"]


def test_read_needs_pid_when_several_sessions_run(world):
    w = world
    agent(w, 200, "acct1", 190, w["side"], 2000, conv="a")
    agent(w, 201, "acct2", 191, w["side"], 2100, conv="b")
    r = talk(w, "read", "side")
    assert r.returncode == 1 and "2 live sessions in side: pick one with --pid" in r.stderr
    assert talk(w, "read", "side", "--pid", "191").returncode == 0
    assert "conversation acct2 --conversation b" in w["log"].read_text()


# Scope: the hub sends follow-ups labelled crow, only through the channel.
def test_tell_sends_a_crow_labelled_follow_up(world):
    w = world
    agent(w, 200, "acct1", 190, w["side"], 2000)
    r = talk(w, "tell", "side", "rebase on main, then push after the owner's OK")
    assert r.returncode == 0, r.stderr
    assert "send acct1 --pid 190 --from crow - --json" in w["log"].read_text()
    assert "rebase on main" in sent(w)


def test_tell_refuses_a_session_without_remote_control(world):
    w = world
    agent(w, 200, "acct1", 190, w["side"], 2000)
    r = talk(w, "tell", "side", "hello", env={"NOCHANNEL": "1"})
    assert r.returncode == 1 and "has no remote control" in r.stderr
    assert sent(w) == ""


# Scope: crow term / handoff launch with remote control on.
def test_remote_control_turned_on_once(world):
    w = world
    hub = (w["home"], w["tmp"] / "profiles")
    r = run(hub, "crow-accounts", "remote-control", "main", env=w["env"])
    assert r.returncode == 0 and "remote control on for 'main'" in r.stderr
    assert "set main --remote-control on" in w["log"].read_text()
    w["log"].write_text("")
    on = json.dumps({"sessions": [{"name": "main", "launch": {"remote_control": True}}]})
    r = run(hub, "crow-accounts", "remote-control", "main", env={**w["env"], "CONFIGS": on})
    assert r.returncode == 0 and "set main" not in w["log"].read_text()


def test_remote_control_refusal_is_a_warning_not_a_failure(world, tmp_path):
    w = world
    bad = tmp_path / "badbin"
    bad.mkdir()
    f = bad / "cdx"
    f.write_text("#!/bin/sh\n[ \"$1\" = set ] && { echo 'unknown account' >&2; exit 4; }\necho '{}'\n")
    f.chmod(f.stat().st_mode | stat.S_IEXEC)
    r = run((w["home"], w["tmp"] / "profiles"), "crow-accounts", "remote-control", "ghost",
            env={**w["env"], "PATH": f"{bad}:{PYDIR}:/usr/bin:/bin"})
    assert r.returncode == 0
    assert "warning: cdx set ghost --remote-control on refused: unknown account" in r.stderr


# item_436 AC1: crow-core serves: the report joins its feed for the supervisor, never a hub session.
def test_report_joins_the_core_feed_while_the_core_serves(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    state = w["home"] / "local/state"
    state.mkdir(parents=True, exist_ok=True)
    (state / "hub-feed.json").write_text(json.dumps({"core_seen": int(time.time()) - 30}))
    r = talk(w, "hub", "--from", "side", "--hub", "acct1", "--pid", "90", "done: weekly drafted")
    assert r.returncode == 0, r.stderr
    assert "queued for the supervisor" in r.stdout
    assert sent(w) == ""
    row = json.loads((state / "child-reports.jsonl").read_text().splitlines()[0])
    assert row["project"] == "side" and row["text"] == "done: weekly drafted" and row["key"].startswith("side:")


# item_436 AC2: the core is down (stale core_seen): the report still goes straight to the hub.
def test_report_is_sent_directly_when_the_core_is_down(world):
    w = world
    agent(w, 100, "acct1", 90, w["home"], 1000)
    state = w["home"] / "local/state"
    state.mkdir(parents=True, exist_ok=True)
    (state / "hub-feed.json").write_text(json.dumps({"core_seen": int(time.time()) - 3600}))
    r = talk(w, "hub", "--from", "side", "--hub", "acct1", "--pid", "90", "done")
    assert r.returncode == 0, r.stderr
    assert "done" in sent(w) and not (state / "child-reports.jsonl").exists()
