"""Account choice for crow open, term and handoff: empty quotas are skipped, live sessions rank last."""
import json
import os
import sys
from datetime import UTC, datetime

import pytest
import yaml
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_lib

NOW = datetime(2026, 11, 3, 16, 0, tzinfo=UTC)
ACCTS = [{"name": "main", "policy": "use"}, {"name": "spare", "policy": "use"},
         {"name": "big", "policy": "use"}, {"name": "shared", "policy": "ask-first"},
         {"name": "mate", "policy": "never"}]


def row(name, left5=80, leftw=80):
    return {"session_name": name, "enabled": True, "auth_status": "authenticated", "remaining_5h_pct": left5,
            "remaining_week_pct": leftw, "reset_5h_at": "Nov 3 18:50"}


def pick(rows, busy=(), accts=ACCTS):
    st = crow_lib.pick_accounts(accts, {r["session_name"]: r for r in rows}, None, NOW)
    return crow_lib.launch_pick(st, set(busy), "main")


def test_default_stays_while_it_has_room():
    assert pick([row("main", 30), row("big", 90)])["account"] == "main"


def test_default_at_zero_moves_to_the_account_with_the_most_room():
    p = pick([row("main", 0), row("spare", 40), row("big", 70), row("shared", 100)])
    assert (p["account"], p["ask"], p["room"]) == ("big", False, 70)
    assert {"name": "main", "why": "5h limit (resets Nov 3 18:50)"} in p["skipped"]


def test_room_is_the_smaller_window():
    assert pick([row("main", 0), row("spare", 40, 90), row("big", 90, 10)])["account"] == "spare"


def test_default_nearly_out_moves_too():
    assert pick([row("main", 3), row("spare", 40)])["account"] == "spare"


def test_busy_default_moves_to_the_next_free_account():
    p = pick([row("main"), row("spare", 40), row("big", 20)], busy={"main"})
    assert p["account"] == "spare" and {"name": "main", "why": "live session"} in p["skipped"]


def test_busy_use_account_beats_ask_first():
    p = pick([row("main", 0), row("spare", 50), row("big", 0, 50), row("shared", 60)], busy={"spare"})
    assert (p["account"], p["ask"], p["busy"]) == ("spare", False, True)


def test_busy_default_is_used_when_no_other_use_account_has_room():
    p = pick([row("main", 57), row("spare", 0), row("big", 0), row("shared", 5)], busy={"main"})
    assert (p["account"], p["busy"]) == ("main", True)


def test_only_ask_first_left_asks():
    p = pick([row("main", 0), row("spare", 0), row("big", 0, 50), row("shared", 60)])
    assert (p["account"], p["ask"]) == ("shared", True)


def test_none_free_returns_no_account():
    p = pick([row("main", 0), row("spare", 0), row("big", 50, 0), row("shared", 0)], busy={"spare"})
    assert p["account"] is None
    assert [s["name"] for s in p["skipped"]] == ["main", "spare", "big", "shared"]


# ---------- the CLI against a fake cdx, setsid and kitty ----------

FAKE_CDX = r"""#!/usr/bin/env python3
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(json.dumps({"argv": argv, "account": os.environ.get("CROW_ACCOUNT"),
                        "session": os.environ.get("CROW_SESSION_ACCOUNT"),
                        "child": os.environ.get("CROW_CHILD_ID"),
                        "child_parent": os.environ.get("CROW_CHILD_PARENT"),
                        "model": os.environ.get("ANTHROPIC_MODEL")}) + "\n")
state = json.load(open(os.environ["FAKE_STATE"]))
if argv[:1] == ["status"]:
    print(json.dumps({"rows": state["rows"]}))
elif argv[:1] == ["sessions"]:
    print(json.dumps({"sessions": [{"session": s, "active": True} for s in state["busy"]]}))
elif argv[:1] == ["configs"]:
    print(json.dumps({"sessions": []}))
"""
# setsid -f kitty --title T <cmd...>: run <cmd...> in the foreground so the test sees the launch.
FAKE_SETSID = """#!/bin/sh
shift; shift; shift; shift
exec "$@"
"""


@pytest.fixture
def fake(hub, tmp_path):
    home, _ = hub
    (home / "local/accounts.yaml").write_text(yaml.safe_dump({"default": "main", "accounts": [
        {"name": "main", "policy": "use"}, {"name": "spare", "policy": "use"},
        {"name": "shared", "policy": "ask-first"}]}))
    repo = tmp_path / "repo"
    repo.mkdir()
    (home / "local/projects.yaml").write_text(yaml.safe_dump({"projects": [
        {"name": "demo", "scope": "personal", "path": str(repo), "forge": "none"}]}))
    d = tmp_path / "fakebin"
    d.mkdir()
    for name, body in (("cdx", FAKE_CDX), ("setsid", FAKE_SETSID)):
        (d / name).write_text(body)
        (d / name).chmod(0o755)
    log, state = tmp_path / "cdx.log", tmp_path / "state.json"
    env = {"PATH": f"{d}:{os.environ['PATH']}", "FAKE_LOG": str(log), "FAKE_STATE": str(state),
           "CDX_SESSION_NAME": "", "CROW_ACCOUNT": "", "CROW_TERMINAL": "kitty"}

    def set_state(rows, busy=()):
        state.write_text(json.dumps({"rows": rows, "busy": list(busy)}))

    def launches():
        calls = [json.loads(l) for l in log.read_text().splitlines()] if log.exists() else []
        return [c for c in calls if c["argv"][:1] not in (["status"], ["sessions"], ["configs"], ["set"], ["config"])]
    launches.log = log
    return env, set_state, launches


def test_term_with_the_default_at_zero_launches_on_the_free_account(hub, fake):
    env, set_state, launches = fake
    set_state([row("main", 0), row("spare", 60), row("shared", 100)])
    r = run(hub, "crow", "term", "demo", "hello", env=env)
    assert r.returncode == 0, r.stderr
    assert "using 'spare'" in r.stderr and "main: 5h limit" in r.stderr
    (call,) = launches()
    assert call["argv"][0] == "spare" and call["argv"][-2:] == ["--prompt", "hello"]
    assert "--on-busy" in call["argv"]


def test_open_refuses_when_no_account_has_room(hub, fake):
    env, set_state, launches = fake
    set_state([row("main", 0), row("spare", 60, 0), row("shared", 0)])
    r = run(hub, "crow", "open", "--on-busy", "fail", "demo", env=env)
    assert r.returncode == 1 and "no allowed account is free" in r.stderr
    assert launches() == []


def test_handoff_refuses_on_ask_first_only_and_writes_no_note(hub, fake):
    env, set_state, launches = fake
    set_state([row("main", 0), row("spare", 0), row("shared", 80)])
    r = run(hub, "crow", "handoff", "demo", "--task", "fix it", "--end-state", "show the diff", env=env)
    assert r.returncode == 1 and "CROW_ACCOUNT=shared" in r.stderr
    assert launches() == [] and not (hub[0] / "local/state/handoffs").exists()


def test_handoff_passes_task_and_end_state_to_cdx(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")], busy={"main"})
    r = run(hub, "crow", "handoff", "demo", "--task", "fix it", "--end-state", "show the diff", env=env)
    assert r.returncode == 0, r.stderr
    (call,) = launches()
    argv = call["argv"]
    assert argv[0] == "spare"
    task = argv[argv.index("--task") + 1]
    assert task.startswith("fix it\n\nHand-off from the crow hub") and "End state:" not in task
    assert argv[argv.index("--end-state") + 1] == "show the diff"


# item_434 AC1: a hand-off launches on its role's default model, exact id, and says so; --model wins.
@pytest.mark.parametrize("task,model,role", [
    ("fix the crash in the sync loop", "claude-opus-5-6", "builder"),
    ("rename the old flag in the config", "claude-sonnet-5-6", "builder"),
    ("redesign the settings page", "claude-opus-5-6", "designer"),
])
def test_handoff_passes_the_role_default_model(hub, fake, task, model, role):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "handoff", "demo", "--task", task, "--end-state", "show the diff", env=env)
    assert r.returncode == 0, r.stderr
    assert f"hand-off as {role} on {model}" in r.stderr
    (call,) = launches()
    assert call["model"] == model


def test_handoff_model_flag_overrides_the_role_default(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "handoff", "--model", "claude-haiku-5-5", "demo", "--task", "fix the crash",
            "--end-state", "show the diff", env=env)
    assert r.returncode == 0, r.stderr
    assert "role default" not in r.stderr
    (call,) = launches()
    assert call["model"] == "claude-haiku-5-5"


def test_handoff_on_a_codex_account_keeps_its_own_model(hub, fake):
    env, set_state, launches = fake
    set_state([{**row("main"), "provider": "codex"}, row("spare")])
    r = run(hub, "crow", "handoff", "--account", "main", "demo", "--task", "fix the crash",
            "--end-state", "show the diff", env=env)
    assert r.returncode == 0, r.stderr
    (call,) = launches()
    assert call["model"] is None


# item_411 AC1: a hand-off appears in the children registry with its parent, task and end state,
# and the session it opens carries the child id that ties it back to the entry.
def test_handoff_records_a_child_and_passes_its_id(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")], busy={"main"})
    r = run(hub, "crow", "handoff", "demo", "--task", "fix it", "--end-state", "show the diff",
            env={**env, "CROW_PARENT": "main@4242"})
    assert r.returncode == 0, r.stderr
    (kid,) = json.loads((hub[0] / "local/state/children.json").read_text())["children"].values()
    assert (kid["kind"], kid["project"], kid["parent"], kid["task"], kid["end_state"], kid["account"]) == \
        ("session", "demo", "main@4242", "fix it", "show the diff", "spare")
    (call,) = launches()
    assert call["child"] == kid["id"]


# item_449 AC1: a session core starts (Nest, butler's session_new) joins the registry like a hand-off:
# parent from core, the prompt as task, the end state, the picked account and the child id in the session.
def test_term_from_core_records_a_child(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")], busy={"main"})
    r = run(hub, "crow", "term", "demo", "check the build",
            env={**env, "CROW_CHILD_PARENT": "butler", "CROW_CHILD_END": "build green"})
    assert r.returncode == 0, r.stderr
    (kid,) = json.loads((hub[0] / "local/state/children.json").read_text())["children"].values()
    assert (kid["kind"], kid["project"], kid["parent"], kid["task"], kid["end_state"], kid["account"], kid["live"]) == \
        ("session", "demo", "butler", "check the build", "build green", "spare", True)
    assert kid["cwd"].endswith("/repo")
    (call,) = launches()
    assert call["child"] == kid["id"] and call["child_parent"] is None
    assert call["argv"][-2:] == ["--prompt", "check the build\n\nEnd state: build green"]


def test_term_from_core_with_a_task_keeps_its_end_state_flag(hub, fake):
    env, set_state, launches = fake
    set_state([row("main")])
    r = run(hub, "crow", "term", "demo", "--task", "fix it", "--end-state", "tests pass",
            env={**env, "CROW_CHILD_PARENT": "nest"})
    assert r.returncode == 0, r.stderr
    (kid,) = json.loads((hub[0] / "local/state/children.json").read_text())["children"].values()
    assert (kid["parent"], kid["task"]) == ("nest", "fix it")
    (call,) = launches()
    assert call["child"] == kid["id"] and call["argv"][call["argv"].index("--task") + 1] == "fix it"


def test_term_from_a_terminal_records_no_child(hub, fake):
    env, set_state, launches = fake
    set_state([row("main")])
    r = run(hub, "crow", "term", "demo", "hello", env=env)
    assert r.returncode == 0, r.stderr
    assert not (hub[0] / "local/state/children.json").exists()
    (call,) = launches()
    assert call["child"] is None


# item_413 AC4: a hand-off on an account past 75% of its 5h window, or with two live children, queues.
@pytest.mark.parametrize("left5, live", [(20, 0), (80, 2)])
def test_handoff_on_a_full_account_queues(hub, fake, left5, live):
    env, set_state, launches = fake
    set_state([row("main", left5)])
    st = hub[0] / "local/state"
    for i in range(live):
        r = run(hub, "crow-children", "add", "--kind", "run", "--project", "demo", "--task", "t",
                "--account", "main", env=env)
        assert r.returncode == 0, r.stderr
    r = run(hub, "crow", "handoff", "demo", "--task", "fix it", "--end-state", "show the diff", env=env)
    assert r.returncode == 0, r.stderr
    assert "hand-off queued" in r.stderr and launches() == []
    (q,) = json.loads((st / "queue/queue.json").read_text())["entries"]
    assert (q["kind"], q["project"], q["account"]) == ("session", "demo", "main")
    assert q["argv"][-6:] == ["handoff", "demo", "--task", "fix it", "--end-state", "show the diff"]
    # The drain re-runs it; still refused, it exits 75 and stays queued.
    r = run(hub, "crow-children", "drain", env=env)
    assert json.loads(r.stdout)["ran"] == [{"id": q["id"], "rc": 75}]
    assert len(json.loads((st / "queue/queue.json").read_text())["entries"]) == 1


def test_a_failed_handoff_leaves_no_child(hub, fake):
    env, set_state, _launches = fake
    set_state([row("main", 0), row("spare", 0), row("shared", 80)])
    r = run(hub, "crow", "handoff", "demo", "--task", "fix it", "--end-state", "show the diff", env=env)
    assert r.returncode == 1
    assert not (hub[0] / "local/state/children.json").exists() or \
        json.loads((hub[0] / "local/state/children.json").read_text())["children"] == {}


def test_an_explicit_account_wins(hub, fake):
    env, set_state, launches = fake
    set_state([row("main", 0), row("spare", 60)])
    r = run(hub, "crow", "open", "demo", env={**env, "CROW_ACCOUNT": "main"})
    assert r.returncode == 0, r.stderr
    assert launches()[0]["argv"][0] == "main"


def test_the_inherited_account_of_the_calling_session_is_not_a_choice(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare", 60)], busy={"main"})
    r = run(hub, "crow", "term", "demo", env={**env, "CROW_ACCOUNT": "main", "CDX_SESSION_NAME": "main"})
    assert r.returncode == 0, r.stderr
    assert launches()[0]["argv"][0] == "spare"


def test_an_explicit_own_account_wins_in_a_session_crow_started(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare", 60)], busy={"main"})
    r = run(hub, "crow", "term", "demo", env={**env, "CROW_ACCOUNT": "main", "CDX_SESSION_NAME": "main",
                                              "CROW_SESSION_ACCOUNT": "main"})
    assert r.returncode == 0, r.stderr
    assert launches()[0]["argv"][0] == "main"


def test_the_session_gets_its_account_as_crow_session_account_only(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "open", "demo", env=env)
    assert r.returncode == 0, r.stderr
    (call,) = launches()
    assert (call["argv"][0], call["account"], call["session"]) == ("main", None, "main")


def test_handoff_in_an_older_session_picks_the_account_once(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "handoff", "demo", "--task", "t", "--end-state", "e", env={**env, "CDX_SESSION_NAME": "main"})
    assert r.returncode == 0, r.stderr
    assert r.stderr.count("crow: using") <= 1
    assert launches()[0]["argv"][0] == "main"


def test_a_planning_project_opens_in_its_planning_repo(hub, fake, tmp_path):
    env, set_state, launches = fake
    home, _ = hub
    plan = tmp_path / "plan"
    plan.mkdir()
    reg = yaml.safe_load((home / "local/projects.yaml").read_text())
    reg["projects"] += [{"name": "shell", "aliases": ["sh"], "planning": "dots", "scope": "personal",
                         "path": str(tmp_path / "shell"), "forge": "none"},
                        {"name": "dots", "scope": "personal", "path": str(plan), "forge": "none"}]
    (home / "local/projects.yaml").write_text(yaml.safe_dump(reg))
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "open", "sh", env=env)
    assert r.returncode == 0, r.stderr
    assert "shell is worked from dots" in r.stderr
    argv = launches()[0]["argv"]
    assert argv[argv.index("--dir") + 1] == str(plan)


def test_term_without_kitty_prints_the_command_and_launches_nothing(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    r = run(hub, "crow", "term", "demo", "hello", env={**env, "CROW_TERMINAL": "print"})
    assert r.returncode == 0, r.stderr
    assert "run this in a new terminal" in r.stderr
    assert r.stdout.startswith("CROW_ACCOUNT=main ") and r.stdout.rstrip().endswith("open --on-busy ask demo hello")
    assert launches() == []


def test_term_headless_starts_a_detached_tmux_session_and_prints_json(hub, fake, tmp_path):
    env, set_state, launches = fake
    set_state([row("main"), row("spare")])
    tmux, calls = tmp_path / "fakebin/tmux", tmp_path / "tmux.log"
    tmux.write_text(f"#!/bin/sh\necho \"$@\" >> {calls}\n")
    tmux.chmod(0o755)
    r = run(hub, "crow", "term", "demo", "hello", env={**env, "CROW_TERMINAL": "headless", "INVOCATION_ID": ""})
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out["ok"] and out["account"] == "main" and out["tmux"].startswith("crow-demo-") and "running in Nest" in out["message"]
    call = calls.read_text()
    assert call.startswith(f"new-session -d -s {out['tmux']} ") and "open --on-busy allow demo hello" in call
    assert launches() == []


def test_term_refuses_an_unknown_backend(hub, fake):
    env, set_state, launches = fake
    set_state([row("main")])
    r = run(hub, "crow", "term", "demo", env={**env, "CROW_TERMINAL": "xterm"})
    assert r.returncode != 0 and "not a backend" in r.stderr
    assert launches() == []


# ---------- scope routing (req_025) ----------

def ranked(home, tmp_path):
    (home / "local/accounts.yaml").write_text(yaml.safe_dump({"default": "main", "accounts": [
        {"name": "main", "policy": "use", "scopes": {"work": 1, "hub": 1, "personal": 2}, "scope_min_room": {"personal": 40}},
        {"name": "spare", "policy": "use", "scopes": {"personal": 1, "hub": 2}},
        {"name": "shared", "policy": "ask-first", "scopes": {"work": 2}}]}))
    reg = yaml.safe_load((home / "local/projects.yaml").read_text())
    reg["projects"].append({"name": "job", "scope": "work", "path": str(tmp_path / "repo"), "forge": "none"})
    (home / "local/projects.yaml").write_text(yaml.safe_dump(reg))


def test_a_personal_project_goes_to_the_personal_rank(hub, fake, tmp_path):
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main"), row("spare"), row("shared")])
    r = run(hub, "crow", "open", "demo", env=env)
    assert r.returncode == 0, r.stderr
    assert launches()[0]["argv"][0] == "spare"
    assert "scope personal" in r.stderr and "decided by scope rank" in r.stderr


def test_a_work_project_goes_to_the_work_rank_and_overflows(hub, fake, tmp_path):
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main"), row("spare"), row("shared")])
    assert run(hub, "crow", "open", "job", env=env).returncode == 0
    assert launches()[-1]["argv"][0] == "main"
    set_state([row("main", 0), row("spare"), row("shared", 50)])
    r = run(hub, "crow", "open", "--on-busy", "fail", "job", env=env)
    assert r.returncode == 1 and "CROW_ACCOUNT=shared" in r.stderr and "spare: no rank for scope work" in r.stderr


def test_the_hub_passes_the_hub_scope(hub, fake, tmp_path):
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main", 0), row("spare"), row("shared")])
    r = run(hub, "crow", "hub", env=env)
    assert r.returncode == 0, r.stderr
    calls = launches()
    # a hub launch never touches the cdx vision target (item_417)
    assert not any(c["argv"][0] == "vision" for c in calls)
    assert calls[-1]["argv"][0] == "spare" and "scope hub" in r.stderr


def test_a_launch_turns_remote_control_on_unless_opted_out(hub, fake, tmp_path):
    # hub and repo sessions talk through the cdx channel (item_338)
    env, set_state, launches = fake
    set_state([row("main"), row("spare"), row("shared")])
    r = run(hub, "crow", "handoff", "demo", "--task", "t", "--end-state", "e", env=env)
    assert r.returncode == 0, r.stderr
    calls = [json.loads(l)["argv"] for l in launches.log.read_text().splitlines()]
    assert calls.index(["set", "main", "--remote-control", "on"]) < calls.index(launches()[-1]["argv"])
    launches.log.write_text("")
    assert run(hub, "crow", "handoff", "demo", "--task", "t", "--end-state", "e",
               env={**env, "CROW_REMOTE_CONTROL": "off"}).returncode == 0
    assert not any(json.loads(l)["argv"][:1] == ["set"] for l in launches.log.read_text().splitlines())


def test_an_explicit_account_beats_the_scope(hub, fake, tmp_path):
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main"), row("spare"), row("shared")])
    assert run(hub, "crow", "open", "job", env={**env, "CROW_ACCOUNT": "spare"}).returncode == 0
    assert launches()[0]["argv"][0] == "spare"


def test_the_hub_keeps_the_default_without_scopes(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare", 90)])
    assert run(hub, "crow", "hub", env=env).returncode == 0
    assert [c["argv"][0] for c in launches()] == ["main"]


def test_the_hub_launch_turns_the_cdx_handoff_on(hub, fake):
    env, set_state, launches = fake
    set_state([row("main")])
    assert run(hub, "crow", "hub", env=env).returncode == 0
    calls = [json.loads(l)["argv"] for l in launches.log.read_text().splitlines()]
    assert ["config", "main", "handoff", "on"] in calls
    assert run(hub, "crow", "hub", env={**env, "CROW_HANDOFF": "off"}).returncode == 0
    calls = [json.loads(l)["argv"] for l in launches.log.read_text().splitlines()]
    assert sum(c[:1] == ["config"] for c in calls) == 2  # on + threshold from the first launch only


def test_a_repo_session_leaves_the_cdx_handoff_alone(hub, fake):
    env, set_state, launches = fake
    set_state([row("main")])
    assert run(hub, "crow", "open", "demo", env=env).returncode == 0
    assert not any(json.loads(l)["argv"][:1] == ["config"] for l in launches.log.read_text().splitlines())


def test_the_account_flag_forces_the_calling_sessions_own_account(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare", 60)], busy={"main"})
    r = run(hub, "crow", "term", "--account", "main", "demo",
            env={**env, "CROW_ACCOUNT": "main", "CDX_SESSION_NAME": "main"})
    assert r.returncode == 0, r.stderr
    assert launches()[0]["argv"][0] == "main"


def test_handoff_takes_the_account_flag(hub, fake):
    env, set_state, launches = fake
    set_state([row("main"), row("spare", 60)], busy={"main"})
    r = run(hub, "crow", "handoff", "--account", "main", "demo", "--task", "t", "--end-state", "e",
            env={**env, "CDX_SESSION_NAME": "main"})
    assert r.returncode == 0, r.stderr
    assert "crow: using" not in r.stderr
    assert launches()[0]["argv"][0] == "main"


def test_dispatch_no_queue_refuses_instead_of_queueing(hub, fake):
    """crow-review-run tracks its own run id: a refused launch fails with the reason and queues nothing."""
    env, set_state, launches = fake
    set_state([row("main", 20)])
    r = run(hub, "crow-runs", "dispatch", "demo", "review-9", "--prompt", "p", "--account", "main", "--no-queue", env=env)
    assert r.returncode != 0 and "launch refused" in r.stderr and launches() == []
    assert not (hub[0] / "local/state/queue/queue.json").exists()


# ---------- scope override and work skills (item_473) ----------

def test_a_scope_override_picks_by_its_rank(hub, fake, tmp_path):
    # AC1: a personal project launched for work starts on the work account, even under the personal floor
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main", 80, 13), row("spare"), row("shared")])
    r = run(hub, "crow", "handoff", "--scope", "work", "demo", "--task", "prep the weekly",
            "--end-state", "e", env=env)
    assert r.returncode == 0, r.stderr
    assert launches()[-1]["argv"][0] == "main" and "scope work (override)" in r.stderr


def test_term_takes_the_scope_override(hub, fake, tmp_path):
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main", 80, 13), row("spare"), row("shared")])
    assert run(hub, "crow", "term", "--scope", "work", "demo", "hi", env=env).returncode == 0
    assert launches()[-1]["argv"][0] == "main"


def test_an_unknown_scope_is_refused(hub, fake, tmp_path):
    env, set_state, launches = fake
    set_state([row("main")])
    r = run(hub, "crow", "term", "--scope", "team", "demo", env=env)
    assert r.returncode != 0 and "--scope must be work, personal or hub" in r.stderr and launches() == []


def test_the_refusal_names_the_scope_and_its_source(hub, fake, tmp_path):
    # AC3
    env, set_state, _launches = fake
    ranked(hub[0], tmp_path)
    set_state([row("main", 0), row("spare", 0), row("shared", 0)])
    r = run(hub, "crow", "open", "--on-busy", "fail", "demo", env=env)
    assert r.returncode == 1 and "scope personal (registry)" in r.stderr
    r = run(hub, "crow", "open", "--on-busy", "fail", "--scope", "work", "demo", env=env)
    assert r.returncode == 1 and "scope work (override)" in r.stderr


def test_a_work_skill_from_the_hub_picks_by_work_scope(hub, fake, tmp_path):
    # AC2: the hub project (path = data home) running /weekly picks by the work rank
    env, set_state, launches = fake
    ranked(hub[0], tmp_path)
    reg = yaml.safe_load((hub[0] / "local/projects.yaml").read_text())
    reg["projects"].append({"name": "hubrepo", "scope": "personal", "path": str(hub[0]), "forge": "none"})
    (hub[0] / "local/projects.yaml").write_text(yaml.safe_dump(reg))
    set_state([row("main", 80, 13), row("spare"), row("shared")])
    r = run(hub, "crow", "term", "hubrepo", "/weekly", env=env)
    assert r.returncode == 0, r.stderr
    assert launches()[-1]["argv"][0] == "main" and "scope work (work skill)" in r.stderr
    r = run(hub, "crow", "term", "hubrepo", "tidy the runbooks", env=env)
    assert launches()[-1]["argv"][0] == "spare" and "scope personal" in r.stderr


@pytest.mark.parametrize("text,hit", [
    ("/weekly", True), ("/mgmt-weekly prep", True), ("run the review-threads skill on !12", True),
    ("prep the daily", False), ("weekly slides", True), ("skill review", True),
    ("tidy the runbooks", False), ("/reviewer", False), ("", False),
])
def test_work_skill_task(text, hit):
    assert crow_lib.work_skill_task(text) is hit


def test_launch_scope_sources():
    projects = [{"name": "demo", "scope": "personal", "path": "/p/demo"},
                {"name": "hub", "scope": "personal", "path": "/p/hub"}]
    assert crow_lib.launch_scope(projects, "demo") == ("personal", "registry")
    assert crow_lib.launch_scope(projects, "demo", override="personal") == ("personal", "registry")
    assert crow_lib.launch_scope(projects, "demo", override="work") == ("work", "override")
    assert crow_lib.launch_scope(projects, "demo", "/weekly") == ("personal", "registry")
    assert crow_lib.launch_scope(projects, "hub", "/weekly", hub_path="/p/hub") == ("work", "work skill")
    assert crow_lib.launch_scope(projects, "hub", "/weekly", override="hub") == ("hub", "override")
    assert crow_lib.launch_scope(projects, "nope") == ("", "")
    with pytest.raises(ValueError):
        crow_lib.launch_scope(projects, "demo", override="team")
    assert crow_lib.scope_label("work", "override") == "scope work (override)"
