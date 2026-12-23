"""Mission runs (item_133): crow-core tick dispatches through crow-runs and reads the end with `state`."""
import importlib.machinery
import importlib.util
import json
import os
import pathlib
import sys
import types

import pytest
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_mission", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_mission", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)


@pytest.fixture
def fake(tmp_path, monkeypatch):
    """A fake cdx and accounts check: records every command, answers `cdx run` with `reply`."""
    calls, popen = [], []
    reply = {"out": json.dumps({"ok": True, "run_id": "abcdef0123456789"})}

    def run(cmd, **kw):
        calls.append({"cmd": list(cmd), "env": kw.get("env")})
        out = reply["out"] if cmd[:2] == ["cdx", "run"] else ""
        return types.SimpleNamespace(returncode=0, stdout=out, stderr="")
    monkeypatch.setattr(cr.subprocess, "run", run)
    monkeypatch.setattr(cr.subprocess, "Popen", lambda *a, **k: popen.append(a))
    monkeypatch.setattr(cr, "STATE", tmp_path / "state")
    monkeypatch.setattr(cr, "LEDGER", tmp_path / "state" / "runs.jsonl")
    monkeypatch.setattr(cr, "REG", {"projects": [{"name": "demo", "path": str(tmp_path)}]})
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "pick_account", lambda a: "acct")
    monkeypatch.setattr(crow_lib, "provider_of", lambda acct, status=None: "claude")
    monkeypatch.setattr(cr.crow_children, "used_5h", lambda acct: None)  # no real cdx status in tests
    monkeypatch.setattr(cr, "PROMPTS", tmp_path / "prompts")
    monkeypatch.delenv("CROW_LAUNCH_QUEUED", raising=False)
    return types.SimpleNamespace(calls=calls, popen=popen, reply=reply, tmp=tmp_path)


def args(**kw):
    base = {"project": "demo", "label": "research-x", "prompt_file": "/m/brief.md", "prompt": None,
            "kind": "review", "model": "opus", "power": "medium", "continue_run": None, "account": None,
            "isolate": False, "cwd": None, "permission": "review", "force": False, "budget": 5.0, "dry_run": False,
            "context": None, "logics": None, "resumes": None, "mission": "20261109-research-x", "timeout_min": 60,
            "json": True, "write_dir": None, "end_state": None, "no_queue": False}
    return types.SimpleNamespace(**{**base, **kw})


def test_mission_dispatch_prints_json_records_the_mission_and_skips_notify(fake, capsys):
    cr.dispatch(args())
    assert json.loads(capsys.readouterr().out) == {"ok": True, "run_id": "abcdef0123456789", "account": "acct"}
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["cmd"]
    assert cdx[2] == "acct" and "--prompt-file" in cdx and "/m/brief.md" in cdx
    assert cdx[cdx.index("--timeout-seconds") + 1] == "3600"
    assert cdx[cdx.index("--budget") + 1] == "5" and cdx[cdx.index("--permission") + 1] == "review"
    assert "--extra-args" in cdx  # the kind's sandbox allowlist rides along
    rec = json.loads(cr.LEDGER.read_text())
    assert rec["mission"] == "20261109-research-x" and rec["run_id"] == "abcdef0123456789"
    assert fake.popen == []  # no notify: the tick finishes mission runs


def test_mission_dispatch_failure_is_a_coded_json_error(fake, capsys):
    fake.reply["out"] = json.dumps({"ok": False, "error": {"code": "too_many_runs", "message": "2 running"}})
    with pytest.raises(SystemExit) as e:
        cr.dispatch(args())
    assert e.value.code == 1
    out = json.loads(capsys.readouterr().out)
    assert out["ok"] is False and out["error"]["code"] == "too_many_runs"
    assert not cr.LEDGER.exists()


def test_plain_dispatch_keeps_notify_and_text(fake, capsys):
    cr.dispatch(args(mission=None, json=False, timeout_min=None, kind="task", permission=None))
    out = capsys.readouterr().out
    assert out.startswith("dispatched abcdef01") and len(fake.popen) == 1
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["cmd"]
    assert cdx[cdx.index("--timeout-seconds") + 1] == str(crow_lib.kind_settings("build")["time_min"] * 60)


def test_state_of_a_live_a_done_and_a_limit_run(fake, monkeypatch):
    rows = {"aa11": {"run_id": "aa11", "ended_at": None},
            "bb22": {"run_id": "bb22", "ended_at": "t", "exit_code": 0},
            "cc33": {"run_id": "cc33", "ended_at": "t", "exit_code": 1}}
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: rows)
    monkeypatch.setattr(cr, "run_state", lambda r: "done" if r["exit_code"] == 0 else "limit")
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": "cc33", "account": "acct", "context": "day"}])
    monkeypatch.setattr(crow_lib, "account_state", lambda acct: {
        "accounts": [{"name": "acct", "reset_5h_at_iso": None}], "current_blocked": "5h", "auto_target": "spare"})
    monkeypatch.setattr(crow_lib, "minutes_to", lambda iso, now: 200)
    assert cr.run_end_state("aa11") == {"run_id": "aa11", "ended": False}
    done = cr.run_end_state("bb22")
    assert done["ended"] and done["state"] == "done" and done["exit_code"] == 0 and "policy" not in done
    lim = cr.run_end_state("cc")
    assert lim["state"] == "limit" and lim["policy"]["choice"] == "move" and lim["policy"]["target"] == "spare"


def test_state_of_a_budget_run_names_the_spend_and_the_budget(fake, monkeypatch):
    """item_486: the tick writes "over budget $5.02 of $5" from these two."""
    row = {"run_id": "dd44", "ended_at": "t", "exit_code": 125}
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {"dd44": row})
    monkeypatch.setattr(cr, "run_state", lambda r: "budget")
    monkeypatch.setattr(cr, "run_cost", lambda r: 5.02)
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": "dd44", "budget_usd": 5.0}])
    st = cr.run_end_state("dd44")
    assert st["state"] == "budget" and st["cost_usd"] == 5.02 and st["budget_usd"] == 5.0


def test_write_dir_leaves_plan_mode_and_allows_only_the_mission_folder(fake, capsys):
    """item_143 AC1: a read-only mission run edits its folder only; the review allowlist keeps the project read only."""
    import shlex
    from pathlib import Path
    mdir = fake.tmp / "missions" / "20261109-research-x"
    mdir.mkdir(parents=True)
    cr.dispatch(args(write_dir=str(mdir)))
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["cmd"]
    assert cdx[cdx.index("--permission") + 1] == "default"
    extra = shlex.split(cdx[cdx.index("--extra-args") + 1])
    assert len(cdx[cdx.index("--extra-args") + 1]) <= crow_lib.CDX_EXTRA_ARGS_MAX
    assert extra[extra.index("--add-dir") + 1] == os.path.realpath(mdir)
    allow = json.loads(Path(extra[extra.index("--settings") + 1]).read_text())["permissions"]["allow"]
    d = "/" + os.path.realpath(mdir)
    assert f"Edit({d}/**)" in allow and f"Write({d}/**)" in allow
    assert "Edit" not in allow and "Write" not in allow  # nothing else is writable
    assert json.loads(cr.LEDGER.read_text())["write_dir"] == os.path.realpath(mdir)


def test_notes_adds_the_vault_crow_folder_and_keeps_the_deny_list(fake, capsys, monkeypatch):
    """item_461 AC4: a research mission run writes its document to the vault crow folder with no prompt."""
    import shlex
    from pathlib import Path
    mdir, notes = fake.tmp / "missions" / "m", fake.tmp / "vault" / "crow"
    mdir.mkdir(parents=True)
    notes.mkdir(parents=True)
    monkeypatch.setattr(cr, "notes_dir", lambda: os.path.realpath(notes))
    cr.dispatch(args(write_dir=str(mdir), notes=True))
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["cmd"]
    extra = shlex.split(cdx[cdx.index("--extra-args") + 1])
    added = [extra[i + 1] for i, x in enumerate(extra) if x == "--add-dir"]
    assert added == [os.path.realpath(mdir), os.path.realpath(notes)]
    perms = json.loads(Path(extra[extra.index("--settings") + 1]).read_text())["permissions"]
    n = "/" + os.path.realpath(notes)
    assert f"Edit({n}/**)" in perms["allow"] and f"Write({n}/**)" in perms["allow"]
    assert "Edit" not in perms["allow"] and "Write" not in perms["allow"]
    assert perms["deny"] == crow_lib.run_deny()  # the shared risky list is untouched
    assert json.loads(cr.LEDGER.read_text())["notes"] is True


def test_a_web_run_writes_only_its_folder_and_research_and_gets_no_token(fake, capsys, monkeypatch):
    """item_492: a research run edits its mission folder and the vault Research folder, with a scrubbed env."""
    import shlex
    from pathlib import Path
    mdir, notes = fake.tmp / "missions" / "m", fake.tmp / "vault" / "crow"
    mdir.mkdir(parents=True)
    notes.mkdir(parents=True)
    monkeypatch.setattr(cr, "notes_dir", lambda: os.path.realpath(notes))
    secrets = ("GH_TOKEN", "GITLAB_TOKEN", "AWS_SECRET_ACCESS_KEY", "AWS_PROFILE", "CDX_TOKEN")
    for n in secrets:
        monkeypatch.setenv(n, "secret")
    cr.dispatch(args(kind="review", mission_kind="research", write_dir=str(mdir), notes=True))
    call = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])
    extra = shlex.split(call["cmd"][call["cmd"].index("--extra-args") + 1])
    research = os.path.join(os.path.realpath(notes), "Research")
    assert [extra[i + 1] for i, x in enumerate(extra) if x == "--add-dir"] == [os.path.realpath(mdir), research]
    assert "--strict-mcp-config" in extra and "--mcp-config" not in extra
    allow = json.loads(Path(extra[extra.index("--settings") + 1]).read_text())["permissions"]["allow"]
    edits = {r for r in allow if r.startswith(("Edit", "Write", "NotebookEdit"))}
    assert edits == {f"{t}(/{d}/**)" for t in ("Edit", "Write") for d in (os.path.realpath(mdir), research)}
    env = call["env"]
    assert not set(secrets) & set(env) and env["ENABLE_CLAUDEAI_MCP_SERVERS"] == "false"


def test_notes_without_a_vault_folder_is_refused(fake, capsys, monkeypatch):
    monkeypatch.setattr(cr, "notes_dir", lambda: None)
    with pytest.raises(SystemExit):
        cr.dispatch(args(write_dir=str(fake.tmp), notes=True))
    assert json.loads(capsys.readouterr().out)["error"]["code"] == "notes_missing"


def test_review_allowlist_runs_the_contract_check():
    assert "Bash(crow core contract check:*)" in crow_lib.sandbox_allow("review")


def test_write_dir_must_exist(fake, capsys):
    with pytest.raises(SystemExit):
        cr.dispatch(args(write_dir=str(fake.tmp / "nope")))
    assert json.loads(capsys.readouterr().out)["error"]["code"] == "write_dir_missing"


def test_write_dir_refused_on_codex(fake, capsys, monkeypatch, tmp_path):
    monkeypatch.setattr(crow_lib, "provider_of", lambda acct, status=None: "codex")
    with pytest.raises(SystemExit):
        cr.dispatch(args(write_dir=str(tmp_path)))
    assert json.loads(capsys.readouterr().out)["error"]["code"] == "write_dir_unsupported"


def test_review_kind_on_claude_shares_a_busy_cwd(fake, capsys, monkeypatch):
    monkeypatch.setattr(cr, "running_runs", lambda: [{"cwd": str(fake.tmp)}])
    cr.dispatch(args(permission=None, write_dir=str(fake.tmp)))
    assert json.loads(capsys.readouterr().out)["ok"] is True


# item_203: a dispatch with an end state links its run to the mission of the work.
def test_dispatch_with_an_end_state_records_its_linked_mission(fake, capsys, monkeypatch):
    seen = []
    monkeypatch.setattr(crow_lib, "ensure_mission", lambda *a: seen.append(a) or "20261113-build-demo-item-203")
    cr.dispatch(args(mission=None, json=False, kind="task", permission=None, logics="item_203", end_state="Commits."))
    assert seen == [("demo", "Commits.", "item_203", "research-x")]
    rec = json.loads(cr.LEDGER.read_text())
    assert rec["linked_mission"] == "20261113-build-demo-item-203" and "mission" not in rec
    assert len(fake.popen) == 1  # notify kept: no core run finishes it
    assert cr.run_mission(rec) == "20261113-build-demo-item-203"


def test_dispatch_without_an_end_state_or_with_a_tick_mission_links_nothing(fake, capsys, monkeypatch):
    seen = []
    monkeypatch.setattr(crow_lib, "ensure_mission", lambda *a: seen.append(a))
    cr.dispatch(args(mission=None, json=False, kind="task", permission=None))
    cr.dispatch(args(end_state="x"))  # the tick's own run keeps its mission
    assert seen == []
    recs = [json.loads(l) for l in cr.LEDGER.read_text().splitlines()]
    assert "linked_mission" not in recs[0] and "mission" not in recs[0]
    assert recs[1]["mission"] == "20261109-research-x" and "linked_mission" not in recs[1]


def test_rows_carry_the_mission_and_branch(fake, monkeypatch):
    start = "2999-01-01T00:00:00+00:00"
    recs = [{"run_id": "r1", "project": "demo", "label": "a", "cwd": "/w", "started_at": start,
             "branch": "missions-auto", "linked_mission": "m-linked"},
            {"run_id": "r2", "project": "demo", "label": "b", "cwd": "/w", "started_at": start,
             "branch": "", "mission": "m-tick"}]
    monkeypatch.setattr(cr, "ledger", lambda: recs)
    monkeypatch.setattr(cr, "finished", lambda since: {})
    monkeypatch.setattr(cr, "agent_procs", list)
    monkeypatch.setattr(cr, "commits_since", lambda *a: [])
    monkeypatch.setattr(cr, "project_usage", lambda: {"today": [], "sessions": {}})
    rows = {r["run_id"]: r for r in cr.collect(since=None)["finished"]}
    assert (rows["r1"]["mission"], rows["r1"]["branch"]) == ("m-linked", "missions-auto")
    assert (rows["r2"]["mission"], rows["r2"]["branch"]) == ("m-tick", None)


def test_session_mission_comes_from_the_handoff_note(tmp_path):
    t = tmp_path / "s.jsonl"

    def write(*events):
        t.write_text("".join(json.dumps(e) + "\n" for e in events))

    def user(content, **kw):
        return {"type": "user", "message": {"content": content}, **kw}

    note = "Missions auto\n\nLogics: item_203\nMission: 20261113-build-demo-item-203\n\nHub rules..."
    write(user("Caveat", isMeta=True), user([{"type": "text", "text": note}]), user("Mission: other"))
    assert cr.transcript_mission(t) == "20261113-build-demo-item-203"
    write(user("no handoff"), user("Mission: x"))
    assert cr.transcript_mission(t) is None  # only the first prompt counts
    assert cr.transcript_mission(tmp_path / "missing.jsonl") is None


def test_session_branch_comes_from_its_transcript(tmp_path):
    t = tmp_path / "s.jsonl"
    events = [
        {"type": "user", "gitBranch": "main", "message": {"content": "go"}},
        {"type": "assistant", "gitBranch": "missions-auto", "message": {"content": [{"type": "text", "text": "ok"}]}},
    ]
    t.write_text("".join(json.dumps(e) + "\n" for e in events))
    assert cr.read_transcript(t)["branch"] == "missions-auto"  # the latest event's branch
    assert cr.read_transcript(tmp_path / "missing.jsonl")["branch"] is None


def test_over_cap_skips_the_slots_and_keeps_the_cwd_guard(fake, capsys, monkeypatch):
    """item_272: a mission the owner starts now runs past the cap, never over a busy tree."""
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": f"r{i}", "session": "acct"} for i in range(2)])
    with pytest.raises(SystemExit):
        cr.dispatch(args())
    err = json.loads(capsys.readouterr().out)["error"]
    assert err == {"code": "too_many_runs", "message": "acct has 2 of 2 run slots busy"}
    cr.dispatch(args(over_cap=True))
    assert any(c["cmd"][:2] == ["cdx", "run"] for c in fake.calls)
    monkeypatch.setattr(cr, "running_runs", lambda: [{"cwd": str(fake.tmp)}])
    with pytest.raises(SystemExit):
        cr.dispatch(args(over_cap=True, kind="task", permission=None))
    assert "cwd_busy" in capsys.readouterr().out


# item_411 AC1: a dispatch appears in the children registry with its parent, task and end state.
def test_dispatch_registers_a_child_with_parent_task_and_end_state(fake, capsys, monkeypatch):
    monkeypatch.setattr(crow_lib, "ensure_mission", lambda *a: "20261209-demo")
    monkeypatch.setenv("CROW_PARENT", "hub@42")
    brief = fake.tmp / "brief.md"
    brief.write_text("\n# Build the widget\n\nDetails.\n")
    cr.dispatch(args(mission=None, json=False, kind="task", permission=None, prompt_file=str(brief),
                     logics="item_9", end_state="Commits on a branch."))
    (kid,) = json.loads((fake.tmp / "state" / "children.json").read_text())["children"].values()
    assert kid["id"] == "abcdef0123456789" and kid["kind"] == "run" and kid["parent"] == "hub@42"
    assert kid["task"] == "Build the widget" and kid["end_state"] == "Commits on a branch."
    assert kid["logics"] == "item_9" and kid["account"] == "acct"


# item_413 AC4: an account with its run slots busy, or past 75% of its 5h window, queues the launch.
@pytest.mark.parametrize("live, pct", [(2, 10.0), (0, 80.0)])
def test_a_full_account_queues_the_dispatch(fake, capsys, monkeypatch, live, pct):
    st = fake.tmp / "state"
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": f"live-{i}", "session": "acct"} for i in range(live)])
    monkeypatch.setattr(cr.crow_children, "used_5h", lambda acct: pct)
    brief = fake.tmp / "brief.md"
    brief.write_text("# Task\n")
    monkeypatch.setattr(cr.sys, "argv", ["crow-runs", "dispatch", "demo", "x", "--prompt-file", str(brief)])
    with pytest.raises(SystemExit) as e:
        cr.dispatch(args(mission=None, kind="task", permission=None, prompt_file=str(brief)))
    assert e.value.code == 0
    out = json.loads(capsys.readouterr().out)
    assert out["queued"] is True
    assert not any(c["cmd"][:2] == ["cdx", "run"] for c in fake.calls)
    (q,) = cr.crow_children.queued(st)
    assert q["id"] == out["queue_id"] and q["account"] == "acct"
    kept = q["argv"][q["argv"].index("--prompt-file") + 1]
    assert kept != str(brief) and pathlib.Path(kept).read_text() == "# Task\n"
    # A drain re-run that is still refused stays queued.
    monkeypatch.setenv("CROW_LAUNCH_QUEUED", q["id"])
    with pytest.raises(SystemExit) as e:
        cr.dispatch(args(mission=None, kind="task", permission=None, prompt_file=str(brief)))
    assert e.value.code == cr.crow_children.QUEUED_EXIT
    assert len(cr.crow_children.queued(st)) == 1


# item_525: a drained launch keeps its queue marker to itself. A notifier that inherits it would drop its own
# requeue after a usage limit: "still queued" for an entry that has left the queue.
def test_a_drained_launch_hides_its_queue_marker_from_the_run_and_its_notifier(fake, capsys, monkeypatch):
    envs = []
    monkeypatch.setattr(cr.subprocess, "Popen", lambda *a, **k: envs.append(k["env"]))
    monkeypatch.setenv("CROW_LAUNCH_QUEUED", "q-1")
    brief = fake.tmp / "brief.md"
    brief.write_text("# Task\n")
    cr.dispatch(args(mission=None, kind="task", permission=None, prompt_file=str(brief)))
    assert json.loads(capsys.readouterr().out)["ok"] is True
    envs.append(next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["env"])
    assert len(envs) == 2
    for env in envs:
        assert "CROW_LAUNCH_QUEUED" not in env and env["PATH"]


# item_431 AC1: a run that only reads the checkout starts while another run holds it.
def test_a_shared_checkout_run_starts_beside_a_run_holding_the_checkout(fake, capsys, monkeypatch):
    monkeypatch.setattr(cr, "running_runs", lambda: [{"cwd": str(fake.tmp), "run_id": "busy"}])
    cr.dispatch(args(mission=None, kind="task", permission=None, shared_checkout=True))
    assert json.loads(capsys.readouterr().out)["ok"] is True
    rec = json.loads(cr.LEDGER.read_text().splitlines()[-1])
    assert rec["checkout"] == "shared"
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])
    assert cdx["env"][crow_lib.SHARED_ENV] == "1"  # the pre-commit guard sees it
    # A ritual run shares the checkout by default.
    fake.calls.clear()
    cr.dispatch(args(mission=None, kind="ritual", permission=None))
    assert json.loads(capsys.readouterr().out)["ok"] is True
    # The shared run does not hold the checkout either: a task run may start beside it.
    monkeypatch.setattr(cr, "running_runs", lambda: [{"cwd": str(fake.tmp), "run_id": "abcdef0123456789"}])
    cr.dispatch(args(mission=None, kind="task", permission=None))
    assert json.loads(capsys.readouterr().out)["ok"] is True


# item_431 AC2: a shared run may not commit (Claude deny rules and the pre-commit hook).
def test_a_shared_checkout_run_is_refused_a_commit(tmp_path):
    deny = crow_lib.sandbox_settings("task", shared=True)["permissions"]["deny"]
    assert "Bash(git commit:*)" in deny and "Bash(rtk git commit:*)" in deny
    assert "Bash(git commit:*)" not in crow_lib.sandbox_settings("task")["permissions"]["deny"]
    repo = tmp_path / "r"
    repo.mkdir()
    env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t",
           "GIT_COMMITTER_EMAIL": "t@t"}
    import subprocess
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    os.symlink(BIN / "crow-precommit-check", repo / ".git" / "hooks" / "pre-commit")
    (repo / "f").write_text("x\n")
    subprocess.run(["git", "-C", str(repo), "add", "f"], check=True)
    r = subprocess.run(["git", "-C", str(repo), "commit", "-qm", "new[TXT]: f"], capture_output=True, text=True, check=False,
                       env={**env, crow_lib.SHARED_ENV: "1"})
    assert r.returncode != 0 and "shares the checkout" in r.stderr
    r = subprocess.run(["git", "-C", str(repo), "commit", "-qm", "new[TXT]: f"], capture_output=True, text=True, check=False,
                       env={k: v for k, v in env.items() if k != crow_lib.SHARED_ENV})
    assert r.returncode == 0, r.stderr


def test_a_mission_worktree_run_starts_in_its_own_worktree(fake, capsys, monkeypatch):
    made = []
    real = cr.subprocess.run

    def run(cmd, **kw):
        if cmd[:4] == ["git", "-C", str(fake.tmp), "worktree"]:
            os.makedirs(cmd[cmd.index("-b") + 2] if "-b" in cmd else cmd[4])
            made.append(cmd)
        if cmd[:4] == ["git", "-C", str(fake.tmp), "rev-parse"]:
            return types.SimpleNamespace(returncode=1, stdout="", stderr="")
        return real(cmd, **kw)
    monkeypatch.setattr(cr.subprocess, "run", run)
    (fake.tmp / ".git").mkdir()  # a repo project
    cr.dispatch(args(kind="task", permission=None, worktree="20261214-plan-x"))
    assert json.loads(capsys.readouterr().out)["ok"] is True
    wt = f"{fake.tmp}.wt/20261214-plan-x"
    assert made and made[0][-4:] == ["-b", "mission/20261214-plan-x", wt, "main"]
    cdx = next(c for c in fake.calls if c["cmd"][:2] == ["cdx", "run"])["cmd"]
    assert cdx[cdx.index("--cwd") + 1] == os.path.realpath(wt)
    # A second run of the same mission reuses the worktree.
    made.clear()
    cr.dispatch(args(kind="task", permission=None, worktree="20261214-plan-x"))
    assert not made


def test_account_outside_the_policy_is_a_coded_refusal(fake, monkeypatch, capsys):
    """item_280: an account the dispatch policy refuses starts nothing; the tick gets no_allowed_account."""
    real = cr.subprocess.run

    def run(cmd, **kw):
        if "require" in cmd:
            return types.SimpleNamespace(returncode=1, stdout="",
                                         stderr="crow: account 'acct' is not allowed (policy never, see local/accounts.yaml)")
        return real(cmd, **kw)
    monkeypatch.setattr(cr.subprocess, "run", run)
    with pytest.raises(SystemExit):
        cr.dispatch(args())
    out = json.loads(capsys.readouterr().out)
    assert out["error"]["code"] == "no_allowed_account" and "policy never" in out["error"]["message"]
    assert not any(c["cmd"][:2] == ["cdx", "run"] for c in fake.calls) and not cr.LEDGER.exists()


def test_no_free_allowed_account_is_a_coded_refusal(monkeypatch, capsys):
    """item_280: the default out and no account crow may use alone: the mission stays queued with the reason."""
    monkeypatch.setattr(cr, "REG", {"projects": [{"name": "demo", "path": "/x"}]})
    monkeypatch.setattr(crow_lib, "account_state", lambda *a, **k: {
        "accounts": [{"name": cr.ACCOUNT, "current": True}], "current_blocked": "5h 100%",
        "auto_target": None, "recommended": "spare"})
    with pytest.raises(SystemExit):
        cr.pick_account(args())
    out = json.loads(capsys.readouterr().out)
    assert out["error"]["code"] == "no_allowed_account" and "needs the owner's OK" in out["error"]["message"]
