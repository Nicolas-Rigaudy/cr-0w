"""Supervisor unblocks children and relays only owner decisions (item_414): bin/crow_supervise.py."""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from conftest import BIN, FIXTURES

sys.path.insert(0, str(BIN))
from datetime import UTC, timedelta

import crow_children as cc
import crow_supervise as cs


@pytest.fixture(autouse=True)
def no_global_git(monkeypatch, tmp_path):
    """The owner's global git config (hooksPath, identity) never leaks into a test repo."""
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(tmp_path / "gitconfig"))
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True).stdout


def repo(path, email="dev@example.org"):
    path.mkdir(parents=True)
    git(path, "init", "-q", "-b", "main")
    git(path, "config", "user.email", email)
    git(path, "config", "user.name", "Dev")
    (path / "a.txt").write_text("a\n")
    git(path, "add", "a.txt")
    git(path, "commit", "-q", "-m", "chg[TXT]: first")
    return path


class Runner:
    """Records every command; `crow ask post` prints an ask id, cdx send succeeds."""

    def __init__(self):
        self.calls = []

    def __call__(self, cmd, **kw):
        self.calls.append((list(cmd), kw.get("input")))
        out = "ask-123\n" if "ask" in cmd and "post" in cmd else "{}"
        return SimpleNamespace(returncode=0, stdout=out, stderr="")

    def sends(self):
        return [(c, text) for c, text in self.calls if c[1:2] == ["send"]]


@pytest.fixture
def world(tmp_path):
    home, st = tmp_path / "home", tmp_path / "state"
    (home / "local").mkdir(parents=True)
    main = repo(tmp_path / "demo")
    (home / "local" / "projects.yaml").write_text(
        f"identities:\n  work: dev@example.org\nprojects:\n  - name: demo\n    path: {main}\n    scope: work\n")
    kid = cc.add("session", "demo", "Build item_001", "item_001 on a branch", "acct", child_id="k1", state=st,
                 cwd=str(main), launch_pid=4242, env={"CROW_PARENT": "hub"})
    return SimpleNamespace(home=home, st=st, main=main, kid=kid, threads=tmp_path / "Open Threads.md")


@pytest.fixture
def own(world):
    """world with its project in the personal scope: code may start runs there."""
    reg = world.home / "local" / "projects.yaml"
    reg.write_text(reg.read_text().replace("scope: work", "scope: personal"))
    return world


def test_owner_only_actions_are_recognised():
    assert cs.owner_action("OK, go ahead and push the branch") == "push"
    assert cs.owner_action("merge it into main") == "merge"
    assert cs.owner_action("send the mail to the client") == "mail"
    assert cs.owner_action("deploy to prod") == "int/prod infra"
    assert cs.owner_action("rebase on main and rerun the tests") is None


# AC1: a child blocked on a missing commit hook is unblocked with no owner message.
def test_missing_commit_hook_is_fixed_and_the_child_retries(world):
    r = Runner()
    rc, out = cs.repair("k1", state=world.st, home=world.home, run=r)
    assert rc == 0, out
    hook = world.main / ".git" / "hooks" / "commit-msg"
    assert hook.is_symlink() and os.readlink(hook).endswith("bin/crow-commit-msg-check")
    ((cmd, text),) = r.sends()
    assert cmd[:6] == ["cdx", "send", "acct", "--pid", "4242", "--from"] and cmd[6] == "supervisor"
    assert "missing commit-msg hook" in text and "Retry" in text
    assert not any("ask" in c for c, _ in r.calls)  # nothing went to the owner
    (fix,) = cs.fixes(world.st, "k1")
    assert (fix["child"], fix["project"], fix["cause"]) == ("k1", "demo", "missing commit-msg hook")
    assert "supervisor fixed" in cc.read(world.st)["children"]["k1"]["last_event"]


def test_wrong_identity_is_fixed_from_the_registry(world):
    git(world.main, "config", "user.email", "someone@else.org")
    rc, out = cs.repair("k1", state=world.st, home=world.home, run=Runner())
    assert rc == 0 and "wrong git identity" in [f["cause"] for f in out["fixed"]]
    assert git(world.main, "config", "user.email").strip() == "dev@example.org"


def test_repair_cap_stops_resending_after_a_second_fix(world):
    hook = world.main / ".git" / "hooks" / "commit-msg"
    for _ in range(2):
        assert cs.repair("k1", state=world.st, home=world.home, run=Runner())[0] == 0
        hook.unlink()
    r = Runner()
    rc, out = cs.repair("k1", state=world.st, home=world.home, run=r)
    assert rc == cs.CAPPED_EXIT and "ask the owner" in out["next"]
    assert r.sends() == [] and not hook.exists()


def test_repair_cap_after_an_hour_without_progress(world):
    cs.log_fix(world.kid, "tests fail", "told to rerun", state=world.st)
    later = cc._parse(cs.fixes(world.st, "k1")[0]["at"]).timestamp() + cs.CAP_SECONDS + 60
    from datetime import datetime
    assert cs.capped("k1", "tests fail", world.st, now=datetime.fromtimestamp(later, UTC))
    assert cs.answer("k1", "rerun the tests", cause="tests fail", state=world.st, run=Runner())[0] == 0
    assert cs.answer("k1", "rerun the tests", cause="tests fail", state=world.st, run=Runner())[0] == cs.CAPPED_EXIT


# AC2: a design question reaches the Nest Inbox naming the child; the answer is routed to the child.
def test_design_question_becomes_an_inbox_ask_for_the_child(world):
    r = Runner()
    rc, out = cs.ask("k1", "Layout", "Grid or list for the board?", ["Grid", "List"], state=world.st, run=r)
    assert rc == 0 and out["ask"] == "ask-123" and out["owner_action"] is None
    (post,) = [c for c, _ in r.calls if "post" in c]
    assert post[post.index("--child") + 1] == "k1"
    assert post[post.index("--session") + 1] == "acct:4242"  # crow ask delivers the pick here
    assert post.count("--option") == 2
    ((_, text),) = r.sends()
    assert "ask-123" in text and "wait" in text


# item_553: an ended run has no session: the ask names the run and nothing is sent.
def test_an_ended_run_asks_without_a_session(world):
    cc.add("run", "demo", "item-7", "g", "acct", child_id="run-7", state=world.st, env={"CROW_PARENT": "hub"})
    with cc._locked(world.st) as doc:
        doc["children"]["run-7"].update(live=False, state="done")
    r = Runner()
    rc, out = cs.ask("run-7", "Send", "Send the draft?", ["No", "Yes"], state=world.st, run=r)
    assert rc == 0 and out["ask"] == "ask-123" and r.sends() == []
    (post,) = [c for c, _ in r.calls if "post" in c]
    assert post[post.index("--run") + 1] == "run-7" and "--session" not in post and "--child" not in post


# AC3: a child asking for a push is refused and the push request goes to the owner.
def test_push_request_is_refused_and_asked_to_the_owner(world):
    r = Runner()
    rc, out = cs.answer("k1", "Yes, push the branch", state=world.st, run=r)
    assert rc == cs.REFUSED_EXIT and out["refused"] == "push" and r.sends() == []
    rc, out = cs.ask("k1", "Push", "The child asks to push item-001 to origin.", state=world.st, run=r)
    assert rc == 0 and out["owner_action"] == "push"
    ((_, text),) = r.sends()
    assert text.startswith("Refused: push needs the owner's own OK")


# AC4: a done report is checked against the tree and filed in Open Threads.
def test_done_report_is_checked_and_filed(world):
    git(world.main, "switch", "-q", "-c", "item-001")
    (world.main / "b.txt").write_text("b\n")
    git(world.main, "add", "b.txt")
    git(world.main, "commit", "-q", "-m", "new[TXT]: b")
    rc, out = cs.done("k1", state=world.st, home=world.home, run=Runner(), threads=world.threads,
                      proc=str(world.home / "noproc"))
    assert rc == 0 and out["filed"], out
    line = world.threads.read_text().strip()
    assert "[demo] Build item_001 (end state: item_001 on a branch)" in line
    assert "1 commit(s) on item-001, not on main → land item-001" in line
    kid = cc.read(world.st)["children"]["k1"]
    assert (kid["state"], kid["live"]) == ("done", False)


# item_472 AC3: a session that reports done (after /wrap) while its launch still runs stays live as idle.
def test_done_report_of_a_live_session_keeps_it_idle(world, tmp_path):
    proc = tmp_path / "proc"
    (proc / "4242").mkdir(parents=True)
    git(world.main, "switch", "-q", "-c", "item-001")
    rc, out = cs.done("k1", state=world.st, home=world.home, run=Runner(), threads=world.threads, proc=str(proc))
    assert rc == 0 and out["filed"], out
    kid = cc.read(world.st)["children"]["k1"]
    assert (kid["state"], kid["live"]) == ("idle", True) and kid["filed"]
    assert "idle at its prompt" in kid["last_event"]


# item_472: a live session whose launch pid was not recorded yet is found by its CROW_CHILD_ID.
def test_done_report_finds_the_launch_pid_of_a_live_session(world, tmp_path):
    with cc._locked(world.st) as doc:
        doc["children"]["k1"].pop("launch_pid", None)
    proc = tmp_path / "proc"
    (proc / "4243").mkdir(parents=True)
    (proc / "4243" / "environ").write_bytes(b"CROW_CHILD_ID=k1\0CDX_AGENT_PID=4243\0")
    git(world.main, "switch", "-q", "-c", "item-001")
    rc, out = cs.done("k1", state=world.st, home=world.home, run=Runner(), threads=world.threads, proc=str(proc))
    assert rc == 0 and out["filed"], out
    kid = cc.read(world.st)["children"]["k1"]
    assert (kid["state"], kid["live"], kid["launch_pid"]) == ("idle", True, 4243)


# AC6: done with uncommitted changes on main is not filed until main is clean.
def test_dirty_main_reopens_the_child_before_filing(world):
    (world.main / "a.txt").write_text("changed\n")
    r = Runner()
    rc, out = cs.done("k1", state=world.st, home=world.home, run=r, threads=world.threads)
    assert rc == cs.REOPENED_EXIT and out == {"child": "k1", "filed": False, "dirty": "main", "sent": True}
    assert not world.threads.exists()
    ((_, text),) = r.sends()
    assert "uncommitted changes on main" in text
    assert cc.read(world.st)["children"]["k1"]["state"] == "reopened"
    git(world.main, "switch", "-q", "-c", "item-001")
    git(world.main, "commit", "-q", "-am", "chg[TXT]: a")
    assert cs.done("k1", state=world.st, home=world.home, run=Runner(), threads=world.threads)[0] == 0
    assert world.threads.exists()


# item_466 AC1: dirty files matching the registry's filing_ignore globs do not block filing.
def test_generated_files_in_filing_ignore_do_not_block_filing(world):
    reg = world.home / "local" / "projects.yaml"
    reg.write_text(reg.read_text() + "    filing_ignore: [gen/*.conf, theme.fish]\n")
    (world.main / "gen").mkdir()
    (world.main / "gen" / "cursor.conf").write_text("x\n")
    (world.main / "theme.fish").write_text("x\n")
    assert cs.done("k1", state=world.st, home=world.home, run=Runner(), threads=world.threads)[0] == 0
    (world.main / "real.txt").write_text("work\n")
    cc.add("session", "demo", "Build item_002", "", "acct", child_id="k2", state=world.st,
           cwd=str(world.main), launch_pid=4243, env={"CROW_PARENT": "hub"})
    assert cs.done("k2", state=world.st, home=world.home, run=Runner(), threads=world.threads)[0] == cs.REOPENED_EXIT


# item_466 AC2/AC3: one message per child per state, with no tag of its own (cdx adds the label).
def test_same_message_is_not_resent_until_the_state_changes(world):
    (world.main / "a.txt").write_text("changed\n")
    r = Runner()
    for _ in range(3):
        assert cs.done("k1", state=world.st, home=world.home, run=r, threads=world.threads)[0] == cs.REOPENED_EXIT
    ((_, text),) = r.sends()
    assert not text.startswith("[supervisor]")
    with cc._locked(world.st) as doc:
        doc["children"]["k1"]["state"] = "running"
    cs.done("k1", state=world.st, home=world.home, run=r, threads=world.threads)
    assert len(r.sends()) == 1  # back to reopened: same text, same state as the last send
    cs.answer("k1", "rerun the tests", state=world.st, run=r)
    cs.answer("k1", "rerun the tests", state=world.st, run=r)
    assert [t for _, t in r.sends()].count("rerun the tests") == 1


# AC5: a child cut by a usage limit resumes after the reset, in its own cwd and conversation.
def test_limit_cut_child_resumes_after_the_reset(world, tmp_path):
    proc = tmp_path / "proc"
    proc.mkdir()
    with cc._locked(world.st) as doc:
        doc["children"]["k1"].update(state="limit", conversation_id="conv-9", reset_at=int(time.time()) + 600)
        doc["children"]["k1"].pop("launch_pid")
    opened = []

    def opener(entry, cwd):
        opened.append((entry["id"], cwd, cs.resume_cmd(entry, cwd)))
        return 0
    assert cs.tick(world.st, world.home, run=Runner(), proc=str(proc), opener=opener) == {"ran": []}
    assert cs.tick(world.st, world.home, run=Runner(), proc=str(proc), opener=opener,
                   now=time.time() + 700) == {"ran": [{"id": "k1", "rc": 0}]}
    ((cid, cwd, cmd),) = opened
    assert (cid, cwd) == ("k1", str(world.main))
    assert cmd == ["cdx", "acct", "--dir", str(world.main), "--resume", "conv-9"]
    kid = cc.read(world.st)["children"]["k1"]
    assert (kid["state"], kid["live"]) == ("working", True) and "reset_at" not in kid


def test_limit_cut_child_still_running_is_told_to_continue(world, tmp_path):
    proc = tmp_path / "proc"
    (proc / "4242").mkdir(parents=True)
    with cc._locked(world.st) as doc:
        doc["children"]["k1"].update(state="limit", reset_at=int(time.time()) - 1)
    r = Runner()
    assert cs.tick(world.st, world.home, run=r, proc=str(proc), opener=None)["ran"] == [{"id": "k1", "rc": 0}]
    ((_, text),) = r.sends()
    assert "usage window reset" in text


def test_a_session_ended_on_a_limit_stays_live_and_emits_events(tmp_path):
    st, proc = tmp_path / "state", tmp_path / "proc"
    env = {"CDX_PROFILES": str(tmp_path / "profiles")}
    launches = tmp_path / "state" / "agents" / "launches"
    launches.mkdir(parents=True)
    kid = cc.add("session", "demo", "t", "", "spare", state=st)
    (proc / "900").mkdir(parents=True)
    (proc / "900" / "environ").write_bytes(f"CROW_CHILD_ID={kid['id']}\0CDX_AGENT_PID=777\0".encode())
    (proc / "777").mkdir()
    (launches / "spare@777.json").write_text(json.dumps(
        {"pid": 777, "state": "limit", "reason": "5h limit", "reset_at": 1900000000, "cwd": "/w/demo"}))
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["state"], got["reset_at"], got["cwd"]) == ("limit", 1900000000, "/w/demo")
    (proc / "777").rmdir()
    (proc / "900" / "environ").unlink()
    got = cc.refresh(st, proc=str(proc), env=env)["children"][kid["id"]]
    assert (got["state"], got["live"]) == ("limit", True) and "launch_pid" not in got
    (ev,) = [json.loads(x) for x in cc.events_path(st).read_text().splitlines()]
    assert (ev["child"], ev["state"], ev["project"]) == (kid["id"], "limit", "demo")


def test_one_live_child_per_working_tree(tmp_path):
    st = tmp_path / "state"
    tree = tmp_path / "demo"
    tree.mkdir()
    assert cc.admit("acct", used_pct=0, state=st, cwd=str(tree)) is None
    cc.add("session", "demo", "t", account="other", state=st, cwd=str(tree))
    why = cc.admit("acct", used_pct=0, state=st, cwd=str(tree) + "/.")
    assert why and "use a worktree or wait" in why
    assert cc.admit("acct", used_pct=0, state=st, cwd=str(tmp_path / "demo.wt")) is None


# -- fix-run (item_435) ----------------------------------------------------------------------------

class RetryRunner(Runner):
    """`crow-runs retry` answers ok; `crow ask post` prints an ask id."""

    def __call__(self, cmd, **kw):
        self.calls.append((list(cmd), kw.get("input")))
        if "retry" in cmd:
            return SimpleNamespace(returncode=0, stdout=json.dumps({"ok": True, "message": "retried r1 as r2"}), stderr="")
        out = "ask-9\n" if "ask" in cmd and "post" in cmd else "{}"
        return SimpleNamespace(returncode=0, stdout=out, stderr="")

    def retries(self):
        return [c for c, _ in self.calls if "retry" in c]


def ledger(world, *recs):
    p = world.home / "local" / "state" / "runs.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a") as fh:
        fh.writelines(json.dumps({"project": "demo", "label": "Build item_001", "logics_ref": "item_001", **r}) + "\n" for r in recs)


# AC1: a run refused `git worktree add` is re-dispatched in a new worktree, no owner message.
def test_missing_worktree_is_created_and_the_run_retried(own):
    ledger(own, {"run_id": "run-aaaa1111"})
    r = RetryRunner()
    rc, out = cs.fix_run("run-aaaa", state=own.st, home=own.home, run=r,
                         report="Permission denied: git worktree add is not in the allowlist")
    assert rc == 0, out
    wt = own.main.parent / "demo.wt" / "item-001"
    assert (wt / ".git").is_file()
    (cmd,) = r.retries()
    assert cmd[cmd.index("--cwd") + 1] == str(wt) and "--no-isolate" not in cmd
    assert not any("post" in c for c, _ in r.calls)
    (fix,) = cs.fixes(own.st, "run-aaaa1111")
    assert fix["cause"] == "missing worktree" and str(wt) in fix["action"]


# AC2: an isolated run whose sandbox fails to start is re-dispatched without --isolate.
def test_sandbox_failure_retries_without_isolate(own):
    ledger(own, {"run_id": "run-bbbb2222", "isolated": True, "cwd": str(own.main)})
    r = RetryRunner()
    rc, out = cs.fix_run("run-bbbb2222", state=own.st, home=own.home, run=r,
                         report="bwrap: setting up uid map: uid 0 without CAP_SETFCAP")
    assert rc == 0 and out["cause"] == "sandbox start failure"
    (cmd,) = r.retries()
    assert "--no-isolate" in cmd and "--cwd" not in cmd


# AC4: the same cause again in the run's chain sends one owner line, never a third retry.
def test_same_cause_twice_asks_the_owner_once(own):
    ledger(own, {"run_id": "run-cccc3333", "isolated": True},
           {"run_id": "run-dddd4444", "isolated": True, "resumes": "run-cccc3333"})
    bwrap = "bwrap: uid map failed"
    assert cs.fix_run("run-cccc3333", state=own.st, home=own.home, run=RetryRunner(), report=bwrap)[0] == 0
    r = RetryRunner()
    rc, _out = cs.fix_run("run-dddd4444", state=own.st, home=own.home, run=r, report=bwrap)
    assert rc == cs.CAPPED_EXIT and r.retries() == []
    (post,) = [c for c, _ in r.calls if "post" in c]
    assert post[post.index("--child") + 1] == "run-dddd4444" and "--session" not in post
    r2 = RetryRunner()
    assert cs.fix_run("run-dddd4444", state=own.st, home=own.home, run=r2, report=bwrap)[0] == cs.CAPPED_EXIT
    assert r2.calls == []


def test_unknown_cause_is_left_to_the_supervisor(own):
    ledger(own, {"run_id": "run-eeee5555", "cwd": str(own.main)})
    rc, out = cs.fix_run("run-eeee5555", state=own.st, home=own.home, run=RetryRunner(), report="tests failed")
    assert rc == 1 and out["cause"] is None


# item_451 AC2: a done report on an open MR branch says so and files under ## Crow.
def test_done_on_open_mr_files_under_crow_not_landed(world):
    world.threads.write_text("## Me\n- [ ] 2026-12-01 [x] mine\n## Crow\n- [ ] 2026-12-01 [x] old\n## Waiting\n- [ ] 2026-12-01 [x] Bob: w\n")
    git(world.main, "switch", "-q", "-c", "item-001")
    (world.main / "b.txt").write_text("b\n")
    git(world.main, "add", "b.txt")
    git(world.main, "commit", "-q", "-m", "new[TXT]: b")

    class MrRunner(Runner):
        def __call__(self, cmd, **kw):
            if cmd[0] == "glab":
                return SimpleNamespace(returncode=0, stdout='[{"iid": 270, "state": "opened"}]', stderr="")
            return super().__call__(cmd, **kw)

    rc, out = cs.done("k1", state=world.st, home=world.home, run=MrRunner(), threads=world.threads)
    assert rc == 0, out
    text = world.threads.read_text()
    crow, waiting = text.split("## Crow")[1].split("## Waiting")
    assert "pushed to MR !270, not merged" in crow and "landed on main" not in text
    assert "child k1" not in waiting


def test_first_sentence_shortens_long_task():
    assert cs.first_sentence("Audit deps. Then do many other long things\nover lines") == "Audit deps."


# -- failure classes (item_531) --------------------------------------------------------------------

FAILED = {f["expect"][0] + ":" + f["state"]: f for f in
          map(json.loads, (FIXTURES / "run-failures.jsonl").read_text().splitlines())}


def fail(world, rid, f, r, launch="", **rec):
    ledger(world, {"run_id": rid, "cwd": str(world.main), **rec})
    row = {"run_id": rid, "project": "demo", "label": "Build item_001", "cwd": str(world.main), "logics_ref": "item_001", **rec}
    return cs.failure(row, f["state"], state=world.st, home=world.home, run=r, report=f["report"],
                      signals=f["signals"], commits=f["commits"], launch=launch)


# AC1: each recorded failure gets its class and takes its path.
@pytest.mark.parametrize("name", FAILED)
def test_each_recorded_failure_takes_its_path(world, name):
    f, r = FAILED[name], RetryRunner()
    out = fail(world, "run-aaaa1111", f, r)
    assert [out["class"], out["cause"]] == f["expect"]
    assert out["route"] == ("code" if out["class"] == "limit" else "supervisor")
    assert r.retries() == []  # a limit is requeued by crow-runs itself
    assert not any("post" in c for c, _ in r.calls) and out["follow_up"] is False


def test_a_run_that_did_not_fail_or_belongs_to_the_land_stage_has_no_class(world):
    blocked = FAILED["blocked:done"]
    ok = {**blocked, "commits": 2}  # it raised blocked, then went on and committed
    assert fail(world, "run-1", ok, RetryRunner()) is None
    assert fail(world, "run-2", {**ok, "signals": []}, RetryRunner()) is None
    assert fail(world, "run-3", {**ok, "state": "stopped"}, RetryRunner()) is None
    assert fail(world, "run-4", blocked, RetryRunner(), label="land-review-item-1-abc") is None
    assert cs.failures(world.st) == []


# AC3: the supervisor repairs once; the next failure of the chain posts one ask with both causes.
def test_a_second_failure_reaches_the_inbox_with_both_causes(world):
    r = RetryRunner()
    assert fail(world, "run-aaaa1111", FAILED["red:failed"], r)["route"] == "supervisor"
    rc, out = cs.repair_run("run-aaaa1111", "The sum is off by one.", state=world.st, home=world.home, run=r)
    assert rc == 0, out
    (cmd,) = r.retries()
    note = Path(cmd[cmd.index("--note-file") + 1]).read_text()
    assert "test tests/test_module_inventory.py::test_every_piece_has_a_brick fails" in note and "off by one" in note
    r2 = RetryRunner()
    out = fail(world, "run-bbbb2222", FAILED["blocked:done"], r2, resumes="run-aaaa1111")
    assert out["route"] == "inbox" and r2.retries() == []
    (post,) = [c for c, _ in r2.calls if "post" in c]
    summary = post[post.index("--summary") + 1]
    assert "test tests/test_module_inventory.py::test_every_piece_has_a_brick fails" in summary and "git commit refused" in summary
    assert len(post[post.index("--title") + 1]) <= 80
    r3 = RetryRunner()
    assert cs.repair_run("run-bbbb2222", "again", state=world.st, home=world.home, run=r3)[0] == cs.CAPPED_EXIT
    assert r3.calls == []


DEAD = {"state": "failed", "commits": 0, "report": "", "signals": []}
NO_DIR = "Failed to start claude: [Errno 2] No such file or directory"


def lost_tree(world):
    """A run branch with one commit whose worktree folder was deleted, as ledger fields."""
    wt = world.main.parent / "demo.wt" / "night-1"
    git(world.main, "worktree", "add", "-q", "-b", "mission/night-1", str(wt))
    (wt / "b.txt").write_text("b\n")
    git(wt, "add", "b.txt")
    git(wt, "commit", "-q", "-m", "new[TXT]: b")
    shutil.rmtree(wt)
    return {"cwd": str(wt), "branch": "mission/night-1"}


def test_a_hub_rerun_that_fails_for_another_cause_is_the_second_failure(own):
    assert fail(own, "run-aaaa1111", DEAD, RetryRunner(), launch=NO_DIR, **lost_tree(own))["route"] == "code"
    r = RetryRunner()
    assert fail(own, "run-bbbb2222", FAILED["red:failed"], r, resumes="run-aaaa1111")["route"] == "inbox"


# A fix logged on the run itself is its restart, not an earlier repair.
def test_a_second_look_at_a_restarted_run_posts_nothing(own):
    rec, r = lost_tree(own), RetryRunner()
    assert fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)["route"] == "code"
    rc, out = cs.fix_run("run-1", state=own.st, home=own.home, run=r, report="git worktree add")
    assert rc == 0 and "already restarted" in out["next"]
    assert "already restarted" in cs.repair_run("run-1", "x", state=own.st, home=own.home, run=r)[1]["next"]
    assert fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)["route"] == "code"
    assert len(r.retries()) == 1 and not any("post" in c for c, _ in r.calls)


# A retry that times out may have started the run: it uses up the one repair.
def test_a_retry_that_times_out_counts_as_the_one_repair(own):
    class Slow(RetryRunner):
        def __call__(self, cmd, **kw):
            super().__call__(cmd, **kw)
            if "retry" in cmd:
                raise subprocess.TimeoutExpired(cmd, kw["timeout"])
            return SimpleNamespace(returncode=0, stdout="ask-9\n", stderr="")

    rec, r = lost_tree(own), Slow()
    out = fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)
    assert out["route"] == "supervisor" and "no answer" in out["error"]
    # No run resumes it: the supervisor is told, not reassured.
    rc, out = cs.repair_run("run-1", "x", state=own.st, home=own.home, run=r)
    assert rc == 1 and "no new run is on record" in out["error"] and len(r.retries()) == 1
    assert fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)["route"] == "supervisor"
    # A run that does resume it: the restart is under way.
    ledger(own, {"run_id": "run-1", "cwd": str(own.main), **rec}, {"run_id": "run-2", "cwd": str(own.main), "resumes": "run-1"})
    assert "already restarted" in cs.repair_run("run-1", "x", state=own.st, home=own.home, run=r)[1]["next"]
    r2 = RetryRunner()
    assert fail(own, "run-2", FAILED["red:failed"], r2, resumes="run-1")["route"] == "inbox" and r2.retries() == []


# Review of item_531: only a launch error may rerun a run, never words of its report.
@pytest.mark.parametrize("report", ["git worktree add was fine. FAILED tests/a.py::t",
                                    "the bwrap wrapper works. FAILED tests/a.py::t"])
def test_a_report_that_mentions_a_hub_phrase_stays_red(own, report):
    r = RetryRunner()
    out = fail(own, "run-1", {**DEAD, "report": report}, r)
    assert (out["class"], out["cause"], out["route"]) == ("red", "test tests/a.py::t fails", "supervisor")
    assert r.calls == []
    assert cs.fix_run("run-1", state=own.st, home=own.home, run=r, report=report)[1]["cause"] is None and r.calls == []


def test_a_launch_error_needs_the_cwd_to_be_gone_to_count_as_a_missing_worktree(own):
    r = RetryRunner()
    out = fail(own, "run-1", DEAD, r, launch="git worktree add: not a worktree marker")
    assert out["class"] == "blocked" and r.calls == []


def test_the_rerun_keeps_the_branch_and_commits_of_the_run(own):
    rec, r = lost_tree(own), RetryRunner()
    out = fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)
    assert (out["class"], out["cause"], out["route"]) == ("hub", "missing worktree", "code"), out
    (cmd,) = r.retries()
    assert cmd[cmd.index("--cwd") + 1] == rec["cwd"]
    assert git(rec["cwd"], "branch", "--show-current").strip() == "mission/night-1"
    assert (Path(rec["cwd"]) / "b.txt").is_file()


def test_a_run_whose_branch_is_gone_goes_to_the_supervisor(own):
    rec, r = lost_tree(own), RetryRunner()
    git(own.main, "worktree", "prune")
    git(own.main, "branch", "-D", "mission/night-1")
    out = fail(own, "run-1", DEAD, r, launch=NO_DIR, **rec)
    assert out["route"] == "supervisor" and "is gone" in out["error"] and r.retries() == []


def test_a_sandbox_failure_never_drops_isolation_by_itself(own):
    r = RetryRunner()
    out = fail(own, "run-1", DEAD, r, launch="bwrap: setting up uid map: Permission denied", isolated=True)
    assert (out["class"], out["cause"], out["route"]) == ("hub", "sandbox start failure", "supervisor")
    assert r.calls == []


# A work repo: code starts no run and makes no branch or worktree, by itself or through fix-run.
def test_code_starts_nothing_in_a_work_repo(world):
    rec, r = lost_tree(world), RetryRunner()
    before = git(world.main, "worktree", "list"), git(world.main, "branch")
    out = fail(world, "run-1", DEAD, r, launch=NO_DIR, **rec)
    assert (out["class"], out["cause"], out["route"]) == ("hub", "missing worktree", "supervisor")
    assert cs.fix_run("run-1", state=world.st, home=world.home, run=r, report="git worktree add")[0] == cs.REFUSED_EXIT
    assert cs.repair_run("run-1", "x", state=world.st, home=world.home, run=r)[0] == 1  # never in the main checkout
    assert r.calls == [] and not Path(rec["cwd"]).exists() and cs.fixes(world.st) == []
    assert (git(world.main, "worktree", "list"), git(world.main, "branch")) == before


def test_the_same_cause_in_two_runs_within_a_week_asks_for_a_follow_up_once(world):
    def go(rid):
        return fail(world, rid, FAILED["blocked:done"], RetryRunner())["follow_up"]
    assert [go("run-1"), go("run-2"), go("run-3")] == [False, True, False]
    old = cs.failures(world.st)[0]
    late = cc._parse(old["at"]) + timedelta(days=30)
    assert cs.log_failure({"run_id": "run-9", "project": "demo"}, "blocked", old["cause"], {"run-9"}, world.st, late)["follow_up"] is False


def test_a_repair_needs_a_cause_and_leaves_land_runs_alone(world):
    ledger(world, {"run_id": "run-1"}, {"run_id": "run-2", "label": "land-repair-x"})
    r = RetryRunner()
    assert cs.repair_run("run-1", state=world.st, home=world.home, run=r)[0] == 1
    assert cs.repair_run("run-2", "x", state=world.st, home=world.home, run=r)[0] == cs.REFUSED_EXIT
    assert r.calls == []


@pytest.mark.parametrize("text, red", [
    ("tests: 212 passed, 0 failed", False), ("No tests failed.", False), ("0 checks failed", False),
    ("lint: no failures", False), ("tests: 10 failed", True), ("tests: 0 failed, lint red", True),
    ("0 tests failed. The build failed", True), ("checks are red", True)])
def test_a_count_of_zero_is_no_red_test(text, red):  # item_527
    assert (cs.classify({}, "failed", text)[0] == cs.RED) is red


def test_a_repair_drops_the_open_ask_of_its_run(own):  # item_553
    ledger(own, {"run_id": "run-1", "project": "demo"})
    r = RetryRunner()
    assert cs.repair_run("run-1", "The flag stays.", state=own.st, home=own.home, run=r)[0] == 0
    assert [c[1:] for c, _ in r.calls if "cancel" in c] == [["ask", "cancel", "run:run-1"]]
