"""crow_proc: the same answers from /proc and from ps and sysctl (macOS)."""
import os
import struct
import subprocess
import sys
import time

import pytest
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_proc


@pytest.fixture(params=["system", "no /proc"])
def system(request, monkeypatch):
    if request.param == "no /proc":
        monkeypatch.setattr(crow_proc, "no_proc", lambda proc="/proc": True)


def block(argv, env, path=b"/opt/claude"):
    return (struct.pack("=i", len(argv)) + path + b"\0" * 5 + b"".join(a + b"\0" for a in argv)
            + b"".join(e + b"\0" for e in env) + b"\0ptr_munge=1\0")


def test_split_procargs():
    argv, env = [b"claude", b"", b"--resume"], [b"HOME=/h", b"EMPTY=", b"TWO=a=b c"]
    assert crow_proc.split_procargs(block(argv, env)) == (argv, env)
    assert crow_proc.split_procargs(block([b"claude"], [])) == ([b"claude"], [])
    assert crow_proc.split_procargs(None) == ([], []) == crow_proc.split_procargs(b"")


def test_environ_and_argv_without_proc(monkeypatch):
    monkeypatch.setattr(crow_proc, "no_proc", lambda proc="/proc": True)
    monkeypatch.setattr(crow_proc, "_procargs", lambda pid: block([b"claude", b"-p"], [b"HOME=/h", b"TWO=a=b c"]))
    assert crow_proc.argv(7) == [b"claude", b"-p"]
    assert crow_proc.environ(7) == {"HOME": "/h", "TWO": "a=b c"}


def test_environ_and_argv_of_a_live_process():
    """The real system call: sysctl on macOS, /proc on Linux."""
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)", "mark"], env={"CROW_MARK": "a b=c"})
    try:
        # Popen returns around the exec: for a few ms Linux shows the parent's argv and environ, then empty ones.
        end = time.monotonic() + 5
        while (crow_proc.argv(p.pid)[-1:] != [b"mark"] or "CROW_MARK" not in crow_proc.environ(p.pid)) and time.monotonic() < end:
            time.sleep(0.005)
        assert crow_proc.argv(p.pid)[-1:] == [b"mark"]
        assert crow_proc.environ(p.pid)["CROW_MARK"] == "a b=c"
    finally:
        p.kill()
        p.wait()


def test_a_process_from_start_to_reaped(system):
    p = subprocess.Popen(["sleep", "60"])
    try:
        began = crow_proc.start(p.pid)
        assert began and crow_proc.start(p.pid) == began
        assert crow_proc.exists(p.pid) and p.pid in crow_proc.pids()
        p.kill()
        end = time.monotonic() + 5
        while crow_proc.start(p.pid) and time.monotonic() < end:
            time.sleep(0.02)
        assert crow_proc.start(p.pid) is None and crow_proc.exists(p.pid)  # a zombie
    finally:
        p.kill()
        p.wait()
    assert not crow_proc.exists(p.pid) and crow_proc.start(p.pid) is None


def test_no_pid(system):
    assert not crow_proc.exists(None) and not crow_proc.exists(0) and not crow_proc.exists(1 << 40)
    assert crow_proc.exists(os.getpid())


def test_a_missing_fake_tree_never_asks_the_system(tmp_path):
    gone = str(tmp_path / "none")
    assert crow_proc.pids(gone) == [] and crow_proc.environ(os.getpid(), gone) == {} and not crow_proc.exists(os.getpid(), gone)
