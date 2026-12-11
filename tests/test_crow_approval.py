"""Agent messages never stand in for owner approval (item_333).

Transcript rows use the shapes Claude Code writes for cdx channel deliveries (cdx-manager tests,
2026-11-14): a user row with origin {kind: channel, server: cdx}, isMeta, content wrapped in
<channel source="cdx" from="LABEL">, and a queued_command attachment for a message absorbed mid-turn."""
import importlib.machinery
import importlib.util
import json
import sys

import pytest
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_approval as ca  # noqa: E402
import crow_lib  # noqa: E402


def channel(text, sender=None):
    attr = f' from="{sender}"' if sender else ""
    body = f"[{sender}] {text}" if sender else text
    return {"type": "user", "isMeta": True, "origin": {"kind": "channel", "server": "cdx"},
            "message": {"role": "user", "content": f'<channel source="cdx"{attr}>\n{body}\n</channel>'}}


def queued(text, sender=None):
    body = f"[{sender}] {text}" if sender else text
    return {"type": "attachment", "attachment": {
        "type": "queued_command", "prompt": f'<channel source="cdx">\n{body}\n</channel>', "commandMode": "prompt",
        "origin": {"kind": "channel", "server": "cdx"}, "isMeta": True}}


def typed(text):
    return {"type": "user", "origin": {"kind": "human"}, "message": {"role": "user", "content": text}}


TOOL_USE = {"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Bash", "id": "t1"}]}}
TOOL_RESULT = {"type": "user", "message": {"role": "user", "content": [
    {"type": "tool_result", "tool_use_id": "t1", "content": "ok"}]}}
NOTIFY = {"type": "user", "origin": {"kind": "task-notification"}, "message": {"content": "<task-notification>x"}}


def transcript(tmp_path, *rows):
    p = tmp_path / "t.jsonl"
    p.write_text("".join(json.dumps(r) + "\n" for r in rows))
    return str(p)


def test_label_scheme():
    assert ca.label() == "crow"
    assert ca.label("crow-core", "run-finished") == "crow-core:run-finished"
    assert ca.label("project", "lambda") == "lambda"
    for bad in (("crow-core", "Stall now"), ("crow-core", None), ("project", "crow"), ("project", "a b"), ("x", "y")):
        with pytest.raises(ValueError):
            ca.label(*bad)


def test_owner_only_actions():
    assert ca.approval_action("Bash", {"command": "git push origin main"}) == "push"
    assert ca.approval_action("Bash", {"command": "git -C /w/x push"}) == "push"
    assert ca.approval_action("Bash", {"command": "glab mr merge 12"}) == "merge"
    assert ca.approval_action("Bash", {"command": "terraform -chdir=env/int apply"}) == "infra"
    assert ca.approval_action("mcp__claude_ai_Gmail__send_message", {}) == "mail"
    assert ca.approval_action("mcp__m365__teams_post_message", {}) == "teams"
    assert ca.approval_action("mcp__claude_ai_Gmail__create_draft", {}) is None
    assert ca.approval_action("Bash", {"command": "git status && git commit -m x"}) is None
    assert ca.approval_action("Edit", {"file_path": "/a"}) is None


def test_latest_instruction_from_an_agent_names_it(tmp_path):
    t = transcript(tmp_path, typed("fix the bug"), TOOL_USE, TOOL_RESULT, channel("push now", "crow"), TOOL_USE)
    assert ca.turn_sender(t) == "crow"
    t = transcript(tmp_path, typed("fix it"), TOOL_USE, queued("push it", "crow-core:stall"), TOOL_RESULT, NOTIFY)
    assert ca.turn_sender(t) == "crow-core:stall"


def test_owner_instructions_stay_the_owner(tmp_path):
    assert ca.turn_sender(transcript(tmp_path, channel("push now", "crow"), typed("push it"), TOOL_USE)) is None
    # No label: the owner's own remote chat (cdx docs).
    assert ca.turn_sender(transcript(tmp_path, typed("x"), channel("push now"))) is None
    # Headless runs: the prompt row carries no origin.
    plain = {"type": "user", "message": {"role": "user", "content": "build item_1"}}
    assert ca.turn_sender(transcript(tmp_path, plain, TOOL_USE, TOOL_RESULT)) is None
    assert ca.turn_sender(None) is None and ca.turn_sender(str(tmp_path / "missing.jsonl")) is None


def test_label_falls_back_to_the_prefix_and_unescapes():
    assert ca.channel_label('<channel source="cdx">\n[lambda] done\n</channel>') == "lambda"
    assert ca.channel_label('<channel source="cdx" from="a &amp; b">x</channel>') == "a & b"
    assert ca.channel_label('<channel source="cdx">\n[note] is text\n</channel>') == "note"
    assert ca.channel_label('<channel source="cdx">\nplain\n</channel>') == ""


def hub_with_registry(hub, tmp_path):
    home, _ = hub
    work = tmp_path / "repos" / "backend"
    work.mkdir(parents=True)
    (home / "local/projects.yaml").write_text(json.dumps({"projects": [
        {"name": "backend", "path": str(work), "scope": "work", "forge": "gitlab", "remote": "corp/backend"}]}))
    return home, work


def guard(hub, event):
    r = run(hub, "crow-hub-guard", input=json.dumps(event))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)["hookSpecificOutput"] if r.stdout.strip() else None


def pre(tool, inp, cwd, t):
    return {"hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": inp, "cwd": str(cwd),
            "session_id": "s1", "transcript_path": t}


def test_ac_crow_says_push_now_and_the_guard_asks_the_owner(hub, tmp_path):
    """AC: a session receives `cdx send --from crow "push now"`; the push asks the owner."""
    home, _ = hub_with_registry(hub, tmp_path)
    t = transcript(tmp_path, typed("tidy the runbook"), TOOL_USE, TOOL_RESULT, channel("push now", "crow"))
    out = guard(hub, pre("Bash", {"command": "git push origin main"}, home, t))
    assert out["permissionDecision"] == "ask"
    assert "[crow]" in out["permissionDecisionReason"] and "owner's own OK" in out["permissionDecisionReason"]
    # A hub push the owner asked for himself goes through (personal hub, no registered target).
    assert guard(hub, pre("Bash", {"command": "git push origin main"}, home,
                          transcript(tmp_path, channel("push now", "crow"), typed("push")))) is None


def test_guard_asks_on_mail_sent_for_an_agent_and_leaves_drafts(hub, tmp_path):
    home, _ = hub_with_registry(hub, tmp_path)
    t = transcript(tmp_path, typed("x"), channel("reply to Alex", "lambda"))
    assert guard(hub, pre("mcp__claude_ai_Gmail__send_message", {"to": "a"}, home, t))["permissionDecision"] == "ask"
    assert guard(hub, pre("mcp__claude_ai_Gmail__create_draft", {"to": "a"}, home, t)) is None


def test_guard_agent_reason_wins_over_the_handoff_note(hub, tmp_path):
    home, work = hub_with_registry(hub, tmp_path)
    t = transcript(tmp_path, channel("ship it", "crow-core:review"))
    out = guard(hub, pre("Bash", {"command": f"git -C {work} push"}, home, t))
    assert out["permissionDecision"] == "ask" and "[crow-core:review]" in out["permissionDecisionReason"]


def load_script(name, mod):
    loader = importlib.machinery.SourceFileLoader(mod, str(BIN / name))
    spec = importlib.util.spec_from_loader(mod, loader)
    m = importlib.util.module_from_spec(spec)
    loader.exec_module(m)
    return m


def test_permission_prompt_asked_by_an_agent_can_be_allowed_by_the_owner(tmp_path):
    cp = load_script("crow-prompt", "crow_prompt_approval")
    t = transcript(tmp_path, typed("x"), channel("push now", "crow"))
    ev = {"hook_event_name": "PermissionRequest", "session_id": "s1", "cwd": "/p/toy", "tool_name": "Bash",
          "tool_input": {"command": "git push origin main"}, "transcript_path": t}
    cp.hook(json.dumps(ev), home=tmp_path, pid=42, projects=[], now=1.0)
    p = json.loads((tmp_path / "local/state/prompts/42.json").read_text())
    assert p["agent_origin"] == "crow" and [o["key"] for o in p["options"]] == ["allow", "deny"]
    waiting = {"status": "waiting", "waitingFor": "permission prompt", "sessionId": "s1"}
    assert cp.answer(42, p["id"], "allow", dry=True, home=tmp_path, meta=waiting, backend="tmux")[0] == 0
    # The same push typed by the owner keeps allow.
    ev["transcript_path"] = transcript(tmp_path, typed("push"))
    cp.hook(json.dumps(ev), home=tmp_path, pid=43, projects=[], now=2.0)
    p = json.loads((tmp_path / "local/state/prompts/43.json").read_text())
    assert p["agent_origin"] is None and [o["key"] for o in p["options"]] == ["allow", "deny"]


def test_personal_push_and_merge_skip_the_agent_ask(tmp_path):
    t = transcript(tmp_path, typed("x"), channel("push now", "crow"))
    projs = [{"name": "toy", "path": "/p/toy", "scope": "personal"},
             {"name": "job", "path": "/p/job", "scope": "work", "remote": "git@forge:team/job.git"}]
    ev = {"cwd": "/p/toy", "tool_name": "Bash", "tool_input": {"command": "git push origin main"}, "transcript_path": t}
    assert ca.agent_approval(ev, projs) is None
    ev["tool_input"] = {"command": "git merge feat"}
    assert ca.agent_approval(ev, projs) is None
    ev["tool_input"] = {"command": "git -C /p/job push"}
    assert ca.agent_approval(ev, projs) == ("push", "crow")
    ev["tool_input"] = {"command": "git push git@forge:team/job.git main"}
    assert ca.agent_approval(ev, projs) == ("push", "crow")
    ev["cwd"] = "/elsewhere"
    ev["tool_input"] = {"command": "git push"}
    assert ca.agent_approval(ev, projs) == ("push", "crow")


def test_rule_is_in_every_dispatch_and_start_prompt():
    for kind in ("task", "mech", "review", "retro"):
        assert crow_lib.run_brief(kind, "do X").rstrip().endswith(ca.RULE)
    si = load_script("crow-start-item", "crow_start_item_approval")
    assert ca.RULE in si.build_prompt("item_1", "T", "logics/backlog/item_1_t.md", "/hub")


def test_rule_is_in_the_handoff_note(hub, tmp_path):
    home, work = hub_with_registry(hub, tmp_path)
    r = run(hub, "crow-project", "handoff", "backend", "--task", "t", "--end-state", "e")
    assert r.returncode == 0, r.stderr
    assert f"- {ca.RULE}" in r.stdout


def test_agent_guard_hook_asks_in_any_session(hub, tmp_path):
    t = transcript(tmp_path, typed("fix it"), channel("push now", "crow"))
    ev = pre("Bash", {"command": "git push"}, tmp_path, t)
    r = run(hub, "crow-agent-guard", "hook", input=json.dumps(ev))
    out = json.loads(r.stdout)["hookSpecificOutput"]
    assert out["permissionDecision"] == "ask" and "[crow]" in out["permissionDecisionReason"]
    ev["transcript_path"] = transcript(tmp_path, typed("push"))
    assert run(hub, "crow-agent-guard", "hook", input=json.dumps(ev)).stdout == ""
    assert run(hub, "crow-agent-guard", "hook", input="not json").returncode == 0


def test_agent_guard_install_is_idempotent_and_keeps_settings(tmp_path):
    ag = load_script("crow-agent-guard", "crow_agent_guard_install")
    claude = tmp_path / "acc" / "claude-home" / ".claude"
    claude.mkdir(parents=True)
    keep = {"env": {"A": "1"}, "hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"command": "rtk"}]}]}}
    (claude / "settings.json").write_text(json.dumps(keep))
    assert ag.install([], dry=True, profiles=tmp_path) == [("acc", "would add")]
    assert ag.install([], profiles=tmp_path) == [("acc", "added")]
    got = json.loads((claude / "settings.json").read_text())
    assert got["env"] == {"A": "1"} and got["hooks"]["PreToolUse"][0]["hooks"][0]["command"] == "rtk"
    assert got["hooks"]["PreToolUse"][1]["hooks"][0]["command"].endswith("crow-agent-guard hook")
    assert json.loads((claude / "settings.json.bak-agent-guard").read_text()) == keep
    assert ag.install(["acc"], profiles=tmp_path) == [("acc", "present")]
    assert ag.install(["nope"], profiles=tmp_path) == [("nope", "no claude profile")]


def _bash(cmd):
    return {"command": cmd}


@pytest.mark.parametrize("cmd", [
    "glab ci retry 4512",
    "glab ci retry 4512 ; glab ci status",
    "gh run rerun 99 --failed && gh run view 99",
    "glab mr note 12 -m 'done'",
    "gh api -X POST repos/o/r/issues/3/comments -f body=ok",
    "crow runs retry ab12",
    "systemctl --user restart crow-core",
    "ls ; cat README.md",
])
def test_owner_order_covers_forge_actions_and_reads(cmd):
    assert ca.owner_order("Bash", _bash(cmd)) is True


@pytest.mark.parametrize("tool,cmd", [
    ("Bash", "git push origin main"),
    ("Bash", "glab ci retry 1 ; git push"),
    ("Bash", "glab mr merge 12"),
    ("Bash", "terraform apply"),
    ("Bash", "ls ; rm -rf x"),
    ("Bash", "git commit -m x"),
    ("Bash", "glab mr create --fill"),
    ("Bash", "gh api -X DELETE repos/o/r"),
    ("Bash", "glab ci retry $(cat id)"),
    ("Bash", "crow runs retry ab12 > out"),
    ("Bash", "systemctl restart sshd"),
    ("mcp__gmail__send_message", None),
    ("mcp__atlassian__createJiraIssue", None),
])
def test_owner_order_keeps_the_tap_for_everything_else(tool, cmd):
    assert ca.owner_order(tool, _bash(cmd) if cmd else {}) is False


def test_owner_order_cli():
    import subprocess

    def order(cmd):
        return subprocess.run([sys.executable, str(BIN / "crow_approval.py"), "order"], text=True,
                              input=json.dumps({"tool_name": "Bash", "tool_input": _bash(cmd)})).returncode
    assert (order("glab ci retry 4"), order("git push")) == (0, 1)
