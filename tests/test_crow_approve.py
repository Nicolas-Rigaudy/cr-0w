"""`crow approve` and the guards (item_175): a plain request passes, since the owner answers it in Nest.
Everything else is judged as before."""
import json
import sys

import pytest
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_approval
import crow_risky

MR = "crow approve run --action mr --target app --text-file mr.md -- glab mr create --title x --description @text"


@pytest.mark.parametrize("cmd", [
    "crow approve push", "bin/crow approve push --branch topic", "rtk crow approve push", MR,
    "/hub/bin/crow approve request --action mail --target 'a@example.com' --text-file 'my $draft.txt'",
])
def test_a_plain_request_passes(cmd):
    assert crow_approval.nest_request("Bash", {"command": cmd})


@pytest.mark.parametrize("cmd", [
    "", "crow approve", "crow approve answer 1", "crow asks", "echo crow approve push",
    "crow approve push && git push", "crow approve push; git push", "crow approve push&&git push",
    "crow approve push | git push", "crow approve push & git push", "crow approve push\ngit push",
    "crow approve push $(git push)", "crow approve push `git push`", 'crow approve push "$(git push)"',
    "crow approve push <(git push)", "crow approve push > out", "crow approve push # x\ngit push",
    "X=1 crow approve push", "crow approve push 'open",
])
def test_anything_else_is_judged_as_usual(cmd):
    assert not crow_approval.nest_request("Bash", {"command": cmd})


def guard(hub, cmd, cwd):
    r = run(hub, "crow-hub-guard", input=json.dumps({"hook_event_name": "PreToolUse", "tool_name": "Bash",
                                                     "tool_input": {"command": cmd}, "cwd": str(cwd), "session_id": "s"}))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)["hookSpecificOutput"] if r.stdout.strip() else None


def test_hub_guard_names_the_command_and_lets_it_through(hub, tmp_path):
    app = tmp_path / "app"
    app.mkdir()
    (hub[0] / "local" / "projects.yaml").write_text(f"projects:\n  - {{name: app, scope: work, forge: gitlab, path: {app}}}\n")
    out = guard(hub, "git push", app)
    assert out["permissionDecision"] == "ask" and "crow approve push" in out["permissionDecisionReason"]
    assert guard(hub, "glab mr create --title x", app)
    assert guard(hub, MR, app) is None
    assert guard(hub, MR + " && git push", app)


@pytest.mark.parametrize("cmd", ["crow approve answer 1", "bin/crow approve push", "crow-core approve run -- true"])
def test_a_background_run_neither_answers_nor_acts(cmd):
    assert crow_risky.pattern_action("Bash", {"command": cmd}) == "approve"


def test_a_background_run_may_list_and_ask():
    for cmd in ("crow approve list", "crow approve show 1", "crow approve request --action mail --target x --text-file f"):
        assert crow_risky.pattern_action("Bash", {"command": cmd}) is None
