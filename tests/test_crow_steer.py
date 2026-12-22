"""Owner notes shown to a mission run while it works (item_495)."""
import fcntl
import json
import shlex
import subprocess
from pathlib import Path

from conftest import BIN
from test_crow_runs_mission import args, cr, fake  # noqa: F401

crow_lib = cr.crow_lib


def note(d, text):
    with open(d / "steer.jsonl", "a") as f:
        f.write(json.dumps({"at": "2026-12-22T10:00:00+01:00", "text": text}) + "\n")


def hook(d):
    r = subprocess.run([str(BIN / "crow-run-guard"), "--steer", str(d)], input="{}", capture_output=True, text=True,
                       timeout=20, check=False)
    assert r.returncode == 0 and not r.stderr, r.stderr
    if not r.stdout:
        return None
    out = json.loads(r.stdout)["hookSpecificOutput"]
    assert out["hookEventName"] == "PostToolUse"
    return out["additionalContext"]


def test_hook_shows_each_note_once(tmp_path):
    assert hook(tmp_path) is None and not list(tmp_path.iterdir())
    note(tmp_path, "Look at Berlin.")
    assert "Look at Berlin." in hook(tmp_path)
    assert hook(tmp_path) is None
    note(tmp_path, "Then Paris.")
    got = hook(tmp_path)
    assert "Then Paris." in got and "Berlin" not in got
    assert (tmp_path / "steer.read").read_text() == "2\n"


def test_hook_leaves_notes_core_is_showing_and_half_written_lines(tmp_path):
    note(tmp_path, "Look at Berlin.")
    with open(tmp_path / "steer.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        assert hook(tmp_path) is None
    with open(tmp_path / "steer.jsonl", "a") as f:
        f.write('{"at": "x", "te')
    assert "Berlin" in hook(tmp_path)
    assert (tmp_path / "steer.read").read_text() == "1\n"


def settings(call):
    cmd = call["cmd"]
    extra = shlex.split(cmd[cmd.index("--extra-args") + 1])
    return json.loads(Path(extra[extra.index("--settings") + 1]).read_text())


def dispatched(fake, monkeypatch, **kw):  # noqa: F811
    fake.calls.clear()
    monkeypatch.setattr(cr, "parent_run", lambda run: {"permission": "default", "account": "acct"})
    cr.dispatch(args(permission=None, **kw))
    return settings(next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"]))


def test_only_a_fresh_mission_run_carries_the_hook(fake, monkeypatch, capsys):  # noqa: F811
    mdir = fake.tmp / "20261109-research-x"
    mdir.mkdir()
    cmd = dispatched(fake, monkeypatch, write_dir=str(mdir))["hooks"]["PostToolUse"][0]["hooks"][0]["command"]
    assert shlex.split(cmd)[-2:] == ["--steer", str(mdir.resolve())]
    # cdx refuses any settings key but permissions with --continue-run, and core would restart cold.
    assert set(dispatched(fake, monkeypatch, write_dir=str(mdir), continue_run="r1")) == {"permissions"}
    other = fake.tmp / "out"
    other.mkdir()
    assert "hooks" not in dispatched(fake, monkeypatch, write_dir=str(other))


def test_steer_and_guard_hooks_live_together():
    got = crow_lib.sandbox_settings("task", guard=(["/w"], ["/w"]), steer="/m")["hooks"]
    assert set(got) == {"PreToolUse", "PostToolUse"}
