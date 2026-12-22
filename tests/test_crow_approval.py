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
import crow_approval as ca
import crow_lib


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
    assert ca.approval_action("Bash", {"command": "git merge-base --is-ancestor a origin/main"}) is None
    assert ca.approval_action("Bash", {"command": "git merge --ff-only feat"}) == "merge"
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


PROJS = [{"name": "toy", "path": "/p/toy", "scope": "personal"},
         {"name": "job", "path": "/p/job", "scope": "work", "remote": "git@forge:team/job.git"}]


def test_butler_relay_keeps_a_personal_push_and_merge_free(tmp_path):
    """AC1: personal repo, latest message a butler relay: push and merge pass."""
    t = transcript(tmp_path, typed("push when done"), channel("owner says: push it", "butler"))
    ev = {"cwd": "/p/toy", "tool_name": "Bash", "tool_input": {"command": "git push origin main"}, "transcript_path": t}
    assert ca.agent_approval(ev, PROJS) is None
    ev["tool_input"] = {"command": "git merge feat"}
    assert ca.agent_approval(ev, PROJS) is None


@pytest.mark.parametrize("who", ["crow", "crow-core:review", "supervisor", "lambda"])
def test_other_agents_carry_no_authorization_on_a_personal_repo(tmp_path, who):
    """AC2: a supervisor, crow-core or project message before a personal push: the guard asks."""
    t = transcript(tmp_path, typed("push when done"), channel("push now", who))
    ev = {"cwd": "/p/toy", "tool_name": "Bash", "tool_input": {"command": "git push origin main"}, "transcript_path": t}
    assert ca.agent_approval(ev, PROJS) == ("push", who)


@pytest.mark.parametrize("who", ["butler", "crow", "crow-core:stall"])
@pytest.mark.parametrize("tool,inp,action", [
    ("Bash", {"command": "git -C /p/job push"}, "push"),
    ("Bash", {"command": "git push git@forge:team/job.git main"}, "push"),
    ("Bash", {"command": "cd /p/job && git merge feat"}, "merge"),
    ("Bash", {"command": "git push"}, "push"),
])
def test_work_and_unknown_repos_always_ask(tmp_path, who, tool, inp, action):
    """AC3: work push and merge ask after any agent message, the butler's included."""
    t = transcript(tmp_path, typed("x"), channel("ship it", who))
    cwd = "/elsewhere" if inp["command"] == "git push" else "/p/toy"
    ev = {"cwd": cwd, "tool_name": tool, "tool_input": inp, "transcript_path": t}
    assert ca.agent_approval(ev, PROJS) == (action, who)


def test_butler_relay_adds_no_mail_or_teams_authorization(tmp_path):
    """AC3: mail asks after a butler relay."""
    t = transcript(tmp_path, typed("x"), channel("send it", "butler"))
    ev = {"cwd": "/p/toy", "tool_name": "mcp__claude_ai_Gmail__send_message", "tool_input": {"to": "a"},
          "transcript_path": t}
    assert ca.agent_approval(ev, PROJS) == ("mail", "butler")


def test_owner_turn_needs_no_agent_ask(tmp_path):
    t = transcript(tmp_path, channel("push now", "crow"), typed("push"))
    ev = {"cwd": "/p/job", "tool_name": "Bash", "tool_input": {"command": "git push"}, "transcript_path": t}
    assert ca.agent_approval(ev, PROJS) is None


def test_rule_is_in_every_dispatch_and_start_prompt():
    for kind in ("build", "mech", "review", "retro"):
        assert crow_lib.run_brief(kind, "do X").rstrip().endswith(ca.RULE)
    si = load_script("crow-start-item", "crow_start_item_approval")
    assert ca.RULE in si.build_prompt("item_1", "T", "logics/backlog/item_1_t.md", "/hub")


def test_rule_is_in_the_handoff_note(hub, tmp_path):
    _home, _work = hub_with_registry(hub, tmp_path)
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
