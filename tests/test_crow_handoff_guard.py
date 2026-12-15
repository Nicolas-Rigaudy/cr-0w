"""Automatic handoff only for the hub launch (item_450): crow-handoff-guard and the launch paths.
conftest.run sets CROW_CDX_HOME to the test hub, so no lock lands in the real ~/.cdx."""
import fcntl
import json
import os

from conftest import run
from test_crow_launch_pick import fake, row  # noqa: F401  (fixture)

# Stands in for cdx: reports whether the profile's handoff lock was free when it started, writes its channel
# file like cdx does, then waits for the guard to let the lock go.
PROBE = r"""
import fcntl, json, os, sys, time
d = os.path.join(os.environ["CROW_CDX_HOME"], "state", "remote")
lock = os.path.join(d, sys.argv[1] + ".handoff.lock")
def free():
    fd = os.open(lock, os.O_RDWR | os.O_CREAT)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False
    finally:
        os.close(fd)
first = free()
if sys.argv[2] == "launch":
    open(os.path.join(d, f"{sys.argv[1]}@{os.getpid()}.channel.json"), "w").write("{}")
end = time.time() + 5
while not free() and time.time() < end:
    time.sleep(0.05)
print(json.dumps({"held_at_start": not first, "released": free()}))
"""


def guard(hub, tmp_path, mode, env=None, account="main"):
    probe = tmp_path / "probe.py"
    probe.write_text(PROBE)
    r = run(hub, "crow-handoff-guard", account, "--", "python3", str(probe), account, mode, env=env)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_guard_holds_the_lock_until_cdx_wrote_its_channel(hub, tmp_path):
    assert guard(hub, tmp_path, "launch") == {"held_at_start": True, "released": True}


def test_guard_lets_go_after_the_timeout_without_a_channel(hub, tmp_path):
    got = guard(hub, tmp_path, "nochannel", env={"CROW_HANDOFF_GUARD_TIMEOUT": "1"})
    assert got == {"held_at_start": True, "released": True}


def test_guard_runs_the_command_when_the_hub_holds_the_lock(hub):
    d = hub[0] / ".cdx" / "state" / "remote"
    d.mkdir(parents=True)
    fd = os.open(d / "main.handoff.lock", os.O_RDWR | os.O_CREAT)
    fcntl.flock(fd, fcntl.LOCK_EX)
    try:
        r = run(hub, "crow-handoff-guard", "main", "--", "echo", "ran")
    finally:
        os.close(fd)
    assert r.returncode == 0 and r.stdout == "ran\n"


def test_guard_needs_a_command(hub):
    assert run(hub, "crow-handoff-guard", "main").returncode == 2


# ---------- launch paths ----------

LOCK_CDX = r"""#!/usr/bin/env python3
import fcntl, json, os, sys
argv = sys.argv[1:]
held = None
if argv and argv[0] not in ("status", "sessions", "configs", "set", "config"):
    d = os.path.join(os.environ["CROW_CDX_HOME"], "state", "remote")
    os.makedirs(d, exist_ok=True)
    fd = os.open(os.path.join(d, argv[0] + ".handoff.lock"), os.O_RDWR | os.O_CREAT)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB); held = False
    except OSError:
        held = True
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(json.dumps({"argv": argv, "account": os.environ.get("CROW_ACCOUNT"), "held": held,
                        "session": os.environ.get("CROW_SESSION_ACCOUNT"), "child": None}) + "\n")
state = json.load(open(os.environ["FAKE_STATE"]))
if argv[:1] == ["status"]:
    print(json.dumps({"rows": state["rows"]}))
elif argv[:1] == ["sessions"]:
    print(json.dumps({"sessions": [{"session": s, "active": True} for s in state["busy"]]}))
elif argv[:1] == ["configs"]:
    print(json.dumps({"sessions": []}))
"""


def lock_cdx(tmp_path, fake):  # noqa: F811 - pytest fixture imported by name
    env, set_state, launches = fake
    (tmp_path / "fakebin" / "cdx").write_text(LOCK_CDX)
    set_state([row("main", 80), row("spare", 60)])
    calls = lambda: [json.loads(l) for l in launches.log.read_text().splitlines()]
    return {**env, "CROW_HANDOFF_GUARD_TIMEOUT": "1"}, launches, calls


def armed(calls):
    return [c["argv"] for c in calls() if c["argv"][:1] == ["config"] and "handoff" in c["argv"]]


def test_open_never_arms_the_handoff_and_launches_under_the_guard(hub, tmp_path, fake):  # noqa: F811 - pytest fixture imported by name
    env, launches, calls = lock_cdx(tmp_path, fake)
    r = run(hub, "crow", "open", "demo", env=env)
    assert r.returncode == 0, r.stderr
    assert armed(calls) == []
    (call,) = launches()
    assert call["argv"][0] == "main" and call["held"] is True


def test_term_launch_runs_under_the_guard(hub, tmp_path, fake):  # noqa: F811 - pytest fixture imported by name
    # crow term drops CDX_* from the window env: the guard still finds the lock (CROW_CDX_HOME or ~/.cdx)
    env, launches, calls = lock_cdx(tmp_path, fake)
    r = run(hub, "crow", "term", "demo", "hello", env=env)
    assert r.returncode == 0, r.stderr
    (call,) = launches()
    assert call["held"] is True and armed(calls) == []


def test_hub_arms_the_handoff_and_leaves_the_lock_to_cdx(hub, tmp_path, fake):  # noqa: F811 - pytest fixture imported by name
    env, launches, calls = lock_cdx(tmp_path, fake)
    r = run(hub, "crow", "hub", env={**env, "CROW_ACCOUNT": "main", "CROW_HUB_TMUX": "off",
                                     "CROW_REMOTE_CONTROL": "off"})
    assert r.returncode == 0, r.stderr
    assert ["config", "main", "handoff", "on"] in armed(calls)
    (call,) = launches()
    assert call["argv"][0] == "main" and call["held"] is False
