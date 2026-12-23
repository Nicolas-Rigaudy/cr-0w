"""crow-runs summarize_tool: a tool call's own description wins over its raw command."""
import importlib.machinery
import importlib.util
import json
import pathlib

import pytest
from conftest import BIN
from test_crow_runs_unshipped import commit, git, repo  # noqa: F401 (repo is a fixture)


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def test_bash_description_wins(cr):
    inp = {"command": "cd /home/me/Projects/hub && git status", "description": "Show working tree status"}
    assert cr.summarize_tool("Bash", inp) == "Bash: Show working tree status"


def test_bare_command_is_shortened(cr):
    inp = {"command": "cd /home/me/Projects/hub/local; python3 /home/me/Projects/hub/bin/crow-usage --json\nmore"}
    assert cr.summarize_tool("Bash", inp) == "Bash: python3 …/crow-usage --json"


def test_other_tools_unchanged(cr):
    assert cr.summarize_tool("Edit", {"file_path": "/a/b.go"}) == "Edit: /a/b.go"
    assert cr.summarize_tool("Agent", {"description": "Find callers", "prompt": "long"}) == "Agent: Find callers"
    assert cr.summarize_tool("TodoWrite", {}) == "TodoWrite"


def _proc(root, pid, argv, exe, env="HOME=/h\0CDX_SESSION_NAME=acct\0"):
    d = root / str(pid)
    d.mkdir()
    (d / "cmdline").write_bytes("\0".join(argv).encode() + b"\0")
    (d / "environ").write_bytes(env.encode())
    (d / "exe").symlink_to(exe)
    (d / "cwd").symlink_to("/tmp")


def test_agent_procs_match_claude_and_codex(cr, tmp_path):
    _proc(tmp_path, 11, ["claude", "-p", "x"], "/usr/bin/claude")
    _proc(tmp_path, 12, ["/opt/codex", "exec", "x"], "/opt/codex")
    _proc(tmp_path, 13, ["python3", "x"], "/usr/bin/python3")
    got = {p["pid"]: p for p in cr.agent_procs(str(tmp_path))}
    assert {k: v["provider"] for k, v in got.items()} == {11: "claude", 12: "codex"}
    assert got[12]["account"] == "acct"


def test_is_headless_covers_p_print_and_exec(cr):
    assert cr.is_headless(["claude", "-p", "x"])
    assert cr.is_headless(["claude", "--print"])
    assert cr.is_headless(["codex", "exec", "x"])
    assert not cr.is_headless(["claude", "--resume", "id"])


def test_running_runs_come_from_cdx_running(cr, monkeypatch):
    calls = []

    def fake(*a, **k):
        calls.append(a)
        return '{"runs": [{"run_id": "a", "cwd": "/x"}]}'
    monkeypatch.setattr(cr, "sh", fake)
    assert [r["run_id"] for r in cr.running_runs()] == ["a"]
    assert calls == [("cdx", "runs", "--running", "--json")]


def test_report_prefers_the_final_message_from_cdx(cr, monkeypatch, tmp_path):
    out = tmp_path / "o.log"
    out.write_text("")
    row = {"run_id": "abc123", "ended_at": "t", "provider": "codex", "artifacts": {"stdout_path": str(out)}}
    monkeypatch.setattr(cr, "finished", lambda since: {"abc123": row})
    monkeypatch.setattr(cr, "sh", lambda *a, **k: '{"report": {"final_message": "Shipped: from cdx"}}')
    assert cr.report("abc") == "Shipped: from cdx"


def test_running_runs_fails_when_cdx_does(cr, monkeypatch):
    monkeypatch.setattr(cr, "sh", lambda *a, **k: "")
    with pytest.raises(SystemExit):
        cr.running_runs()


def test_final_command_reads_both_providers(tmp_path):
    import subprocess
    import sys

    from conftest import BIN, FIXTURES
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: []\n")
    for name, provider, want in (("run-claude.jsonl", "claude", "Shipped: claude report"),
                                 ("run-codex.jsonl", "codex", "Shipped: codex report")):
        out = subprocess.run([sys.executable, str(BIN / "crow-runs"), "final", str(FIXTURES / name), provider], check=False,
                             capture_output=True, text=True,
                             env={"CROW_HOME": str(tmp_path), "CROW_ACCOUNT": "main", "PATH": "/usr/bin:/bin"})
        assert out.stdout.strip() == want, out.stderr


def test_final_accepts_a_run_id(cr, monkeypatch):
    from conftest import FIXTURES
    row = {"run_id": "abc123", "provider": "codex", "artifacts": {"stdout_path": str(FIXTURES / "run-codex.jsonl")}}
    monkeypatch.setattr(cr, "finished_rows", lambda since: {"abc123": row})
    assert cr.final_of("abc") == "Shipped: codex report"


def test_final_refuses_an_unknown_id(cr, monkeypatch):
    monkeypatch.setattr(cr, "finished_rows", lambda since: {})
    with pytest.raises(SystemExit):
        cr.final_of("nope")


@pytest.mark.parametrize("ids", [[""], ["  "], ["abc", ""]])
def test_wait_refuses_an_empty_id(cr, monkeypatch, ids):
    cr.STATE.mkdir(parents=True, exist_ok=True)
    cr.LEDGER.write_text('{"run_id": "first", "project": "p", "label": "l"}\n')
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: pytest.fail("polled with an empty id"))
    monkeypatch.setattr(cr, "running_runs", lambda: pytest.fail("polled with an empty id"))
    with pytest.raises(SystemExit):
        cr.wait(ids, poll=0)
    with pytest.raises(SystemExit):
        cr.notify(ids, poll=0)


def test_wait_prints_each_finished_run(cr, monkeypatch, capsys):
    cr.STATE.mkdir(parents=True, exist_ok=True)
    cr.LEDGER.write_text('{"run_id": "first123", "project": "p", "label": "l"}\n')
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {"first123": {"exit_code": 0}})
    cr.wait(["first"], poll=0)
    assert capsys.readouterr().out.strip() == "done first123 p  l"


def test_list_marks_a_run_whose_worktree_is_gone(cr, monkeypatch, tmp_path):
    from datetime import datetime
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    gone = str(tmp_path / "repo.wt" / "removed")
    cr.STATE.mkdir(parents=True, exist_ok=True)
    cr.LEDGER.write_text(json.dumps({"run_id": "r1", "project": "p", "label": "l", "cwd": gone,
                                     "started_at": now, "start_sha": "abc"}) + "\n")
    row = {"run_id": "r1", "ended_at": now, "exit_code": 0, "cwd": gone, "duration_seconds": 5}
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {"r1": row, "r2": {**row, "run_id": "r2"}})
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    data = cr.collect("today", include_unledgered=True)
    assert [f["worktree_removed"] for f in data["finished"]] == [True, True]
    assert "worktree removed" in "\n".join(cr.render(data, color=False))


REG = {"projects": [{"name": "acme-platform-lambda", "path": "/x/lambda", "scope": "work"},
                    {"name": "demo-shell", "path": "/x/shell", "scope": "personal", "aliases": ["shell"]}]}


@pytest.mark.parametrize(("typo", "hint"), [("lambda", "acme-platform-lambda"), ("demo-shel", "demo-shell"),
                                            ("hbu", "hub")])
def test_unknown_project_suggests_the_closest_name(cr, monkeypatch, typo, hint):
    monkeypatch.setattr(cr, "REG", REG)
    with pytest.raises(SystemExit) as e:
        cr.project(typo)
    assert f"did you mean '{hint}'" in str(e.value.code)


def test_alias_and_hub_resolve(cr, monkeypatch):
    monkeypatch.setattr(cr, "REG", REG)
    assert cr.project("shell")["name"] == "demo-shell"
    assert cr.project("hub") == {"name": "hub", "path": str(cr.HOME), "scope": "personal"}
    hub = {"name": "my-hub", "path": str(cr.HOME), "scope": "personal"}
    monkeypatch.setattr(cr, "REG", {"projects": [*REG["projects"], hub]})
    assert cr.project("hub") is hub


def test_dispatch_hub_runs_in_the_hub(cr, monkeypatch, capsys):
    import argparse
    import subprocess
    monkeypatch.setattr(cr, "REG", REG)
    monkeypatch.setattr(cr, "pick_account", lambda a: "main")
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr.crow_lib, "provider_of", lambda acct, status=None: "claude")
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 0))
    a = argparse.Namespace(project="hub", label="t", prompt="do it", prompt_file=None, kind="task", power=None,
                           model=None, budget=None, context="day", dry_run=True, permission=None, force=False,
                           logics=None, resumes=None, cwd=None, account=None, isolate=False, continue_run=None,
                           write_dir=None, mission=None, end_state=None, timeout_min=None, json=False)
    cr.dispatch(a)
    cmd = capsys.readouterr().out.split()
    assert cmd[cmd.index("--cwd") + 1] == str(cr.HOME)
    assert cmd[cmd.index("--label") + 1] == "hub/t"


def test_dispatch_under_a_service_runs_in_its_own_scope(cr, monkeypatch, tmp_path):
    """Under crow-core (INVOCATION_ID set) the cdx worker and the notifier get their own scope: a core restart kills its cgroup."""
    import argparse
    import shutil
    import subprocess
    calls, spawned = [], []
    monkeypatch.setenv("INVOCATION_ID", "x")
    monkeypatch.setattr(shutil, "which", lambda name: "/usr/bin/" + name)
    monkeypatch.setattr(cr, "REG", REG)
    monkeypatch.setattr(cr, "pick_account", lambda a: "main")
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "sh", lambda *a, **k: "")
    monkeypatch.setattr(cr.crow_lib, "provider_of", lambda acct, status=None: "claude")
    monkeypatch.setattr(cr.crow_children, "used_5h", lambda acct: None)
    monkeypatch.setattr(cr, "STATE", tmp_path / "state")

    def run(cmd, *a, **k):
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout='{"ok": true, "run_id": "abc"}')
    monkeypatch.setattr(subprocess, "run", run)
    monkeypatch.setattr(subprocess, "Popen", lambda cmd, **k: spawned.append(cmd))
    a = argparse.Namespace(project="hub", label="t", prompt="do it", prompt_file=None, kind="task", power=None,
                           model=None, budget=None, context="day", dry_run=False, permission=None, force=False,
                           logics=None, resumes=None, cwd=None, account=None, isolate=False, continue_run=None,
                           write_dir=None, mission=None, end_state=None, timeout_min=None, json=True)
    cr.dispatch(a)
    cdx = next(c for c in calls if "cdx" in c and "run" in c)
    assert cdx[:5] == ["systemd-run", "--user", "--scope", "--quiet", "--collect"]
    assert spawned and spawned[0][0] == "systemd-run" and "notify" in spawned[0]


def test_dispatch_continue_run_passes_the_full_id(cr, monkeypatch, capsys):
    """`crow runs` shows 8-char ids; cdx only continues a run by its full id."""
    import argparse
    import subprocess
    full = "6e3838e9e7d3426b9b438ab5939099c3"
    monkeypatch.setattr(cr, "REG", REG)
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": full, "account": "main", "permission": "auto"}])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr.crow_lib, "provider_of", lambda acct, status=None: "claude")
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 0))
    a = argparse.Namespace(project="hub", label="t", prompt="go on", prompt_file=None, kind="task", power=None,
                           model=None, budget=None, context="day", dry_run=True, permission=None, force=False,
                           logics=None, resumes=None, cwd=None, account=None, isolate=False, continue_run="6e3838e9",
                           write_dir=None, mission=None, end_state=None, timeout_min=None, json=False)
    cr.dispatch(a)
    cmd = capsys.readouterr().out.split()
    assert cmd[cmd.index("--continue-run") + 1] == full


def _codex_log(path, *texts):
    lines = [{"type": "item.completed", "item": {"id": f"i{n}", "type": "agent_message", "text": t}}
             for n, t in enumerate(texts)]
    path.write_text("\n".join(json.dumps(x) for x in lines) + "\n")


@pytest.mark.parametrize(("texts", "want"), [
    (("Shipped:\n- a\n- b\nLeft: none", "Done."), "Shipped:\n- a\n- b\nLeft: none"),
    (("Report\n- a\n- b", "All set."), "Report\n- a\n- b"),
    (("one line",), "one line"),
])
def test_codex_report_skips_a_one_line_postscript(cr, monkeypatch, tmp_path, texts, want):
    out = tmp_path / "o.log"
    _codex_log(out, *texts)
    row = {"run_id": "abc123", "ended_at": "t", "provider": "codex", "artifacts": {"stdout_path": str(out)}}
    monkeypatch.setattr(cr, "finished", lambda since: {"abc123": row})
    monkeypatch.setattr(cr, "sh", lambda *a, **k: json.dumps({"report": {"final_message": texts[-1]}}))
    monkeypatch.setattr(cr, "mark_seen", lambda *a: None)
    assert cr.report("abc") == want


def _codex_report(cr, monkeypatch, out, cwd, last):
    row = {"run_id": "abc123", "ended_at": "t", "provider": "codex", "cwd": str(cwd),
           "artifacts": {"stdout_path": str(out)}}
    monkeypatch.setattr(cr, "finished", lambda since: {"abc123": row})
    monkeypatch.setattr(cr, "sh", lambda *a, **k: json.dumps({"report": {"final_message": last}}))
    monkeypatch.setattr(cr, "mark_seen", lambda *a: None)
    return cr.report("abc")


def test_codex_stopped_before_final_message_reads_the_report_file(cr, monkeypatch, tmp_path):
    """item_230 bug 2: the run wrote its report to a file, then stopped on a one-line message."""
    rep = tmp_path / "wt" / "reports" / "night.md"
    rep.parent.mkdir(parents=True)
    rep.write_text("Shipped:\n- a\n- b\nLeft: none\n")
    out = tmp_path / "o.log"
    _codex_log(out, "Writing the report now.", "Now checking the last test.")
    with out.open("a") as fh:
        fh.write(json.dumps({"type": "item.completed", "item": {"id": "f", "type": "file_change",
                             "changes": [{"path": "reports/night.md", "kind": "add"}]}}) + "\n")
    got = _codex_report(cr, monkeypatch, out, tmp_path / "wt", "Now checking the last test.")
    assert got.startswith(f"Report file: {rep}\n")
    assert "Shipped:\n- a\n- b" in got


def test_codex_report_file_named_in_a_message(cr, monkeypatch, tmp_path):
    rep = tmp_path / "run-report.md"
    rep.write_text("Summary\n- done\n")
    out = tmp_path / "o.log"
    _codex_log(out, f"Full report in {rep}.", "Stopping here.")
    got = _codex_report(cr, monkeypatch, out, tmp_path, "Stopping here.")
    assert got == f"Report file: {rep}\n\nSummary\n- done\n"


def test_codex_without_report_file_keeps_the_last_message(cr, monkeypatch, tmp_path):
    out = tmp_path / "o.log"
    _codex_log(out, "Edited notes.md.", "Stopping here.")
    (tmp_path / "notes.md").write_text("plain notes\n")
    assert _codex_report(cr, monkeypatch, out, tmp_path, "Stopping here.") == "Stopping here."


def test_headless_session_without_id_is_listed_as_setup(cr, monkeypatch, tmp_path):
    """item_240: a Nest session stuck on a first-run dialog has no session id yet; a plain helper is dropped."""
    proc = {"provider": "claude", "argv": ["claude"], "cwd": str(tmp_path), "home": str(tmp_path / "home"),
            "account": "rk1", "started": 0}
    procs = [{**proc, "pid": 11}, {**proc, "pid": 12}, {**proc, "pid": 13}]
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": procs)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: {})
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", lambda: {11: "crow-lazytf-101010", 12: "work"})
    monkeypatch.setattr(cr.crow_term, "tmux_session_for", lambda pid, panes: panes.get(pid))
    agents = cr.collect("today")["agents"]
    assert [(a["pid"], a["state"], a["tmux"]) for a in agents] == [(11, "setup", "crow-lazytf-101010")]


def test_keep_prompt_copies_a_temp_prompt(cr, tmp_path):
    f = tmp_path / "p.md"
    f.write_text("do the thing")
    a = type("A", (), {"prompt_file": str(f), "prompt": None})()
    kept = cr.keep_prompt("abcd1234", a)
    f.unlink()
    assert pathlib.Path(kept).read_text() == "do the thing"


def test_retry_args_rebuild_the_run(cr, tmp_path):
    p = tmp_path / "kept.md"
    p.write_text("x")
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_file": "/gone.md", "prompt_copy": str(p),
           "account": "spare", "kind": "task", "context": "day", "cwd": str(tmp_path), "logics_ref": "item_1"}
    args, why = cr.retry_args(rec)
    assert why == ""
    assert args[:5] == ["dispatch", "hub", "fix", "--prompt-file", str(p)]
    for pair in (["--resumes", "abcd1234ef"], ["--account", "spare"], ["--cwd", str(tmp_path)], ["--logics", "item_1"]):
        i = args.index(pair[0])
        assert args[i:i + 2] == pair


def test_retry_args_keep_the_budget(cr, tmp_path):
    p = tmp_path / "kept.md"
    p.write_text("x")
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_copy": str(p), "budget_usd": 22.5}
    args, _ = cr.retry_args(rec)
    assert args[args.index("--budget") + 1] == "22.5"
    assert "--budget" not in cr.retry_args({**rec, "budget_usd": None})[0]


def test_a_restart_keeps_the_origin_of_the_run(cr, tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "project", lambda name: {"path": "/src/hub"})
    p = tmp_path / "kept.md"
    p.write_text("x")
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_copy": str(p), "budget_usd": 5.0}
    for build in (cr.retry_args, cr.continue_args):
        for origin, asked, want in (("auto", None, "auto"), ("manual", None, "manual"), (None, None, "manual"),
                                    ("auto", "manual", "manual")):
            args, _ = build({**rec, "by": origin}, by=asked)
            assert args.count("--by") == 1 and args[args.index("--by") + 1] == want


def test_the_restart_commands_pass_the_origin_to_dispatch(cr, tmp_path, monkeypatch, capsys):
    p = tmp_path / "kept.md"
    p.write_text("x")
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_copy": str(p), "budget_usd": 5.0, "by": "auto"}
    monkeypatch.setattr(cr, "project", lambda name: {"path": "/src/hub"})
    monkeypatch.setattr(cr, "ledger", lambda: [rec])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished", lambda since: {"abcd1234ef": rec})
    monkeypatch.setattr(cr, "run_state", lambda r: "budget")
    calls = []

    def run(cmd, **kw):
        calls.append(cmd)
        return cr.subprocess.CompletedProcess(cmd, 0, '{"ok": true, "run_id": "beef5678"}', "")
    monkeypatch.setattr(cr.subprocess, "run", run)
    for verb in ("retry", "continue"):
        for extra, want in (([], "auto"), (["--by", "manual"], "manual")):
            monkeypatch.setattr(cr.sys, "argv", ["crow-runs", verb, "abcd", "--json", *extra])
            with pytest.raises(SystemExit) as e:
                cr.main()
            assert e.value.code == 0
            assert calls[-1][calls[-1].index("--by") + 1] == want
    capsys.readouterr()


def test_retry_args_take_a_picked_account(cr, tmp_path):
    p = tmp_path / "kept.md"
    p.write_text("x")
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_copy": str(p), "account": "spare"}
    args, _ = cr.retry_args(rec, "other")
    i = args.index("--account")
    assert args[i:i + 2] == ["--account", "other"] and args.count("--account") == 1


def test_retry_args_move_the_run_out_of_the_sandbox_and_tree(cr, tmp_path):
    p = tmp_path / "kept.md"
    p.write_text("x")
    wt = tmp_path / "wt"
    wt.mkdir()
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "prompt_copy": str(p), "isolated": True,
           "cwd": str(tmp_path)}
    assert "--isolate" in cr.retry_args(rec)[0]
    args, _ = cr.retry_args(rec, cwd=str(wt), isolate=False)
    assert "--isolate" not in args and args[args.index("--cwd") + 1] == str(wt)


def test_continue_args_raise_the_budget_on_the_same_conversation(cr, tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "project", lambda name: {"path": "/src/hub"})
    rec = {"run_id": "abcd1234ef", "project": "hub", "label": "fix", "account": "spare", "kind": "task",
           "budget_usd": 25.0, "cwd": str(tmp_path), "logics_ref": "item_1"}
    args, why = cr.continue_args(rec)
    assert why == ""
    for pair in (["--continue-run", "abcd1234ef"], ["--resumes", "abcd1234ef"], ["--budget", "50"],
                 ["--account", "spare"], ["--cwd", str(tmp_path)], ["--logics", "item_1"]):
        i = args.index(pair[0])
        assert args[i:i + 2] == pair
    assert "--cwd" not in cr.continue_args({**rec, "cwd": "/src/hub"})[0]
    assert cr.continue_args({**rec, "budget_usd": None}) == (None, "no budget on record to raise")


def test_continue_refuses_a_run_that_broke(cr, monkeypatch, capsys):
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": "abcd1234ef", "project": "hub", "label": "fix", "budget_usd": 5.0}])
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "finished", lambda since: {"abcd1234ef": {"run_id": "abcd1234ef"}})
    monkeypatch.setattr(cr, "run_state", lambda r: "failed")
    started = []
    monkeypatch.setattr(cr.subprocess, "run", lambda *a, **k: started.append(a))
    with pytest.raises(SystemExit) as e:
        cr.continue_run("abcd", True)
    assert e.value.code == 1 and not started
    assert "it ended failed, not on its budget" in capsys.readouterr().out


def test_retry_args_refuse_without_prompt(cr):
    args, why = cr.retry_args({"run_id": "x", "project": "hub", "label": "l", "prompt_file": "/gone.md"})
    assert args is None and "no prompt" in why


def test_pinned_run_never_moves_on_a_limit(cr):
    assert cr.move_target({"pinned": True}, "other") is None
    assert cr.move_target({}, "other") == "other"


def _ledger(cr, tmp_path, recs):
    from datetime import datetime
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    cr.STATE.mkdir(parents=True, exist_ok=True)
    base = {"project": "p", "cwd": str(tmp_path), "started_at": now}
    cr.LEDGER.write_text("".join(json.dumps(base | r) + "\n" for r in recs))
    return now


def _collect(cr, monkeypatch, rows):
    monkeypatch.setattr(cr, "finished_rows", lambda since, ttl=8: rows)
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "agent_procs", lambda proc="/proc": [])
    return cr.collect("today")


def test_failed_run_superseded_by_a_done_run_stays_in_history(cr, monkeypatch, tmp_path):
    now = _ledger(cr, tmp_path, [{"run_id": "a1", "label": "fix x"}, {"run_id": "b2", "label": "fix x again"}])
    rows = {"a1": {"run_id": "a1", "ended_at": now, "exit_code": 1}, "b2": {"run_id": "b2", "ended_at": now, "exit_code": 0}}
    data = _collect(cr, monkeypatch, rows)
    got = {f["run_id"]: f for f in data["finished"]}
    assert got["a1"]["superseded_by"] == "b2" and got["b2"]["superseded_by"] is None
    assert "superseded by b2" in "\n".join(cr.render(data, color=False))


def test_run_superseded_by_a_failed_run_stays_hidden(cr, monkeypatch, tmp_path):
    now = _ledger(cr, tmp_path, [{"run_id": "a1", "label": "fix"}, {"run_id": "b2", "label": "retry", "resumes": "a1"}])
    rows = {"a1": {"run_id": "a1", "ended_at": now, "exit_code": 1}, "b2": {"run_id": "b2", "ended_at": now, "exit_code": 1}}
    assert [f["run_id"] for f in _collect(cr, monkeypatch, rows)["finished"]] == ["b2"]


def test_dismiss_marks_one_finished_run(cr, monkeypatch, tmp_path, capsys):
    now = _ledger(cr, tmp_path, [{"run_id": "4881e267aa", "label": "fix"}, {"run_id": "aeb8be47bb", "label": "other"}])
    rows = {k: {"run_id": k, "ended_at": now, "exit_code": 1} for k in ("4881e267aa", "aeb8be47bb")}
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: rows)
    monkeypatch.setattr(cr, "running_runs", list)
    with pytest.raises(SystemExit) as e:
        cr.dismiss("4881", as_json=True)
    assert e.value.code == 0
    assert json.loads(capsys.readouterr().out)["target"] == "4881e267aa"
    assert cr.dismissed_ids() == {"4881e267aa"}
    got = {f["run_id"]: f["dismissed"] for f in _collect(cr, monkeypatch, rows)["finished"]}
    assert got == {"4881e267aa": True, "aeb8be47bb": False}


@pytest.mark.parametrize("prefix", ["", "zz", "4"])
def test_dismiss_refuses_no_single_match(cr, monkeypatch, tmp_path, prefix):
    _ledger(cr, tmp_path, [{"run_id": "4881e267aa", "label": "a"}, {"run_id": "4aeb8be4bb", "label": "b"}])
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "running_runs", list)
    assert cr.dismiss_run(prefix)[0] == 1
    assert cr.dismissed_ids() == set()


def test_dismiss_refuses_a_running_run(cr, monkeypatch, tmp_path):
    _ledger(cr, tmp_path, [{"run_id": "4881e267aa", "label": "a"}])
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {})
    monkeypatch.setattr(cr, "running_runs", lambda: [{"run_id": "4881e267aa"}])
    code, _, msg = cr.dismiss_run("4881")
    assert code == 1 and "still running" in msg


# A run that ends blocked writes its class and path on its event (item_531); a repair's note leads the prompt.
def test_an_ended_run_logs_its_failure_class(cr, monkeypatch):
    cr.STATE.mkdir(parents=True, exist_ok=True)
    cr.LEDGER.write_text('{"run_id": "r1", "project": "p", "label": "l"}\n')
    cr.SIGNALS.write_text(json.dumps({"run_id": "r1", "index": 1, "level": "blocked", "text": "commit refused"}) + "\n")
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {"r1": {"run_id": "r1", "exit_code": 0}})
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "signals_sweep", lambda rows: None)
    monkeypatch.setattr(cr.subprocess, "run", lambda *a, **k: None)
    cr.notify(["r1"], poll=0)
    data = json.loads(cr.EVENTS.read_text().splitlines()[-1])["data"]
    assert (data["class"], data["cause"], data["route"]) == ("blocked", "commit refused", "supervisor")


@pytest.mark.parametrize("own", [False, True])
def test_commits_of_other_sessions_on_main_do_not_hide_a_blocked_run(cr, monkeypatch, repo, tmp_path, own):  # noqa: F811
    import subprocess
    from datetime import UTC, datetime, timedelta
    now, real, talk = datetime.now(UTC), subprocess.run, tmp_path / "sid1.jsonl"
    rec = {"run_id": "r1", "project": "p", "label": "l", "cwd": str(repo), "branch": "main",
           "start_sha": git(repo, "rev-parse", "HEAD"), "started_at": (now - timedelta(hours=1)).isoformat()}
    commit(repo, "other-session")
    command = "git log -3"
    if own:
        wt = tmp_path / "repo.wt-item-1"
        git(repo, "worktree", "add", "-q", "-b", "item-1", str(wt))
        commit(wt, "work")
        command = f"cd {wt} && git commit -qm work"
    talk.write_text(json.dumps({"cwd": str(repo), "message": {"content": [
        {"type": "tool_use", "name": "Bash", "input": {"command": command}}]}}) + "\n")
    cr.STATE.mkdir(parents=True, exist_ok=True)
    cr.LEDGER.write_text(json.dumps(rec) + "\n")
    cr.SIGNALS.write_text(json.dumps({"run_id": "r1", "index": 1, "level": "blocked", "text": "commit refused"}) + "\n")
    row = {"run_id": "r1", "exit_code": 0, "conversation_id": "sid1", "ended_at": (now + timedelta(hours=1)).isoformat()}
    monkeypatch.setattr(cr, "finished", lambda since, ttl=8: {"r1": row})
    monkeypatch.setattr(cr, "running_runs", list)
    monkeypatch.setattr(cr, "signals_sweep", lambda rows: None)
    monkeypatch.setattr(cr.crow_lib, "find_transcripts", lambda sid, **k: [("a", str(talk))])
    monkeypatch.setattr(cr.subprocess, "run", lambda cmd, *a, **k: None if cmd[0] == "notify-send" else real(cmd, *a, **k))
    cr.notify(["r1"], poll=0)
    data = json.loads(cr.EVENTS.read_text().splitlines()[-1])["data"]
    assert data.get("class") == (None if own else "blocked")
    assert data.get("branch") == ("item-1" if own else None)


def test_a_launch_error_is_only_that_of_an_agent_that_never_started(cr, monkeypatch, tmp_path):
    out, err = tmp_path / "o.log", tmp_path / "e.log"
    out.write_text("")
    err.write_text("bwrap: setting up uid map: Permission denied\n")
    row = {"run_id": "r1", "error": {"message": "Provider process exited with a non-zero status."},
           "artifacts": {"stdout_path": str(out), "stderr_path": str(err)}}
    monkeypatch.setattr(cr, "run_transcript", lambda row: None)
    assert "bwrap" in cr.launch_error(row) and "non-zero" in cr.launch_error(row)
    out.write_text('{"type": "result", "result": "git worktree add was fine"}')
    assert cr.launch_error(row) == ""
    out.write_text("")
    monkeypatch.setattr(cr, "run_transcript", lambda row: tmp_path / "t.jsonl")
    assert cr.launch_error(row) == "" and cr.launch_error({}) == ""


def test_retry_args_put_the_repair_note_ahead_of_the_prompt(cr, tmp_path):
    prompt, note = tmp_path / "p.md", tmp_path / "n.md"
    prompt.write_text("the task")
    note.write_text("REPAIR NOTE\n")
    args, _ = cr.retry_args({"run_id": "r1", "project": "p", "label": "l", "prompt_file": str(prompt)}, note=str(note))
    f = args[args.index("--prompt-file") + 1]
    assert pathlib.Path(f).read_text() == "REPAIR NOTE\nthe task" and prompt.read_text() == "the task"
