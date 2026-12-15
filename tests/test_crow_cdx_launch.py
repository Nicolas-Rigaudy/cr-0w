"""Raw cdx launches from crow sessions are refused (item_432)."""
import json
import sys
from pathlib import Path

import pytest
from conftest import run

BIN = Path(__file__).resolve().parent.parent / "bin"
sys.path.insert(0, str(BIN))
import crow_cdx_launch  # noqa: E402
import crow_lib  # noqa: E402


@pytest.mark.parametrize("cmd", [
    "cdx run --cwd . --prompt-file brief.md --json",
    "cdx acct1 --prompt 'Phase 1'",
    "cdx acct1 --dir /home/me/game --task x --end-state y",
    "cdx",
    "cdx start acct1 --dir .",
    "cdx resume acct1 --project . --conversation abc",
    "cdx handoff acct1 acct2",
    "cdx rescue acct1 --to acct2 --yes",
    "cdx call run --prompt x",
    "cd /home/me/game && cdx run --cwd . --prompt x",
    "echo brief | cdx run --prompt-file - --json",
    "FOO=1 nohup cdx run --prompt x &",
    "timeout 60 cdx acct1 --prompt x",
    "rtk cdx run --prompt x",
    "/usr/local/bin/cdx acct3",
    "git status\ncdx acct1 --prompt x",
    "echo $(cdx run --prompt x --json)",
])
def test_launches_are_named(cmd):
    assert crow_cdx_launch.launch(cmd)


@pytest.mark.parametrize("cmd", [
    "cdx status --json",
    "cdx status -s",
    "cdx list",
    "cdx ls --json",
    "cdx --json",
    "cdx --help",
    "cdx usage",
    "cdx set acct1 --power low",
    "cdx runs --running --json",
    "cdx run-status abc --json",
    "cdx send hub --from crow 'done'",
    "cdx restart hub --status",
    "cdx vision --resolve",
    "cdx call status",
    "crow dispatch game phase-1 --prompt x",
    "crow handoff game --task x --end-state y",
    "git commit -m 'fix: block cdx run; and cdx acct1 (raw)'",
    "grep -n 'cdx run' bin/crow-runs",
    "echo cdx run",
    "ls cdx",
])
def test_reads_and_crow_commands_pass(cmd):
    assert crow_cdx_launch.launch(cmd) is None


def test_reason_names_the_crow_commands():
    got = crow_cdx_launch.decide({"tool_name": "Bash", "tool_input": {"command": "cdx run --prompt x"}})
    assert "crow dispatch" in got and "crow handoff" in got and "`cdx run --prompt`" in got
    assert crow_cdx_launch.decide({"tool_name": "Write", "tool_input": {"command": "cdx run"}}) is None


def hook(hub, script, *args, cmd, cwd=None):
    ev = {"hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": {"command": cmd},
          "cwd": str(cwd or hub[0]), "session_id": "s1"}
    r = run(hub, script, *args, input=json.dumps(ev))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)["hookSpecificOutput"] if r.stdout.strip() else None


def test_repo_sessions_are_refused_raw_launches(hub):
    out = hook(hub, "crow-agent-guard", "hook", cmd="cdx acct1 --prompt 'Phase 1'")
    assert out["permissionDecision"] == "deny" and "crow dispatch" in out["permissionDecisionReason"]
    assert hook(hub, "crow-agent-guard", "hook", cmd="cdx status --json") is None


def test_hub_sessions_are_refused_raw_launches(hub):
    (hub[0] / "local" / "projects.yaml").write_text("projects: []\n")
    out = hook(hub, "crow-hub-guard", cmd="cdx run --cwd . --prompt x --json")
    assert out["permissionDecision"] == "deny" and "crow handoff" in out["permissionDecisionReason"]
    assert hook(hub, "crow-hub-guard", cmd="cdx runs --json") is None


def test_runs_are_refused_raw_launches(hub, tmp_path):
    wt = tmp_path / "wt"
    wt.mkdir()
    out = hook(hub, "crow-run-guard", "--write-root", str(wt), "--rm-root", str(wt), cmd="cdx start acct1", cwd=wt)
    assert out["permissionDecision"] == "deny" and "crow dispatch" in out["permissionDecisionReason"]
    assert hook(hub, "crow-run-guard", "--write-root", str(wt), cmd="cdx status", cwd=wt) is None


@pytest.mark.parametrize("kind", ["task", "review", "retro", "oneshot"])
def test_run_footer_carries_the_rule(kind):
    assert crow_cdx_launch.RULE in crow_lib.run_brief(kind, "do X")
