"""Away mode: the switch, its end and report, what a core turn may run, wakes, repairs and parking."""
import json
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import conftest
import pytest
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_away as ca
import crow_queue
import crow_supervise as cs

NOW = datetime.now(UTC)


def run(home, script, *args, **kw):
    return conftest.run((home, home / "profiles"), script, *args, **kw)


@pytest.fixture
def home(tmp_path, monkeypatch):
    h = tmp_path / "home"
    (h / "local" / "state").mkdir(parents=True)
    rows = "".join(f"  - name: {n}\n    path: {tmp_path / n}\n    scope: {s}\n"
                   for n, s in (("demo", "personal"), ("side", "personal"), ("job", "work")))
    (h / "local" / "projects.yaml").write_text(f"identities:\n  personal: dev@example.org\nprojects:\n{rows}")
    for k in [k for k in os.environ if k.startswith("CROW_")]:
        monkeypatch.delenv(k)
    monkeypatch.setenv("CROW_HOME", str(h))
    return h


@pytest.fixture
def away(home):
    ca.turn_on(["demo"], 8, "terminal", home)
    return home


# -- the switch ------------------------------------------------------------------------------------

def test_it_covers_only_the_named_personal_projects_until_its_end(away):
    assert ca.covers("demo", away)
    assert not ca.covers("side", away) and not ca.covers("job", away) and not ca.covers("nope", away)
    assert not ca.covers("demo", away, now=NOW + timedelta(hours=9))


def test_a_project_that_becomes_work_is_no_longer_covered(away):
    reg = away / "local" / "projects.yaml"
    reg.write_text(reg.read_text().replace("scope: personal", "scope: work"))
    assert not ca.covers("demo", away)


@pytest.mark.parametrize("names,hours", [(["job"], 8), (["demo", "job"], 8), (["nope"], 8), ([], 8), (["demo"], 25), (["demo"], 0)])
def test_a_wrong_switch_is_refused(home, names, hours):
    with pytest.raises(ValueError):
        ca.turn_on(names, hours, "terminal", home)
    assert ca.active(home) is None


def test_it_is_never_extended(away):
    with pytest.raises(ValueError, match="already on record"):
        ca.turn_on(["demo"], 24, "terminal", away)


@pytest.mark.parametrize("change", [{"until": (NOW + timedelta(hours=40)).isoformat()}, {"until": "soon"}, {"projects": None}])
def test_a_tampered_state_is_off(away, change):
    f = ca.folder(away) / "mode.json"
    f.write_text(json.dumps({**json.loads(f.read_text()), **change}))
    assert ca.active(away) is None
    f.write_text("{")
    assert ca.active(away) is None


def test_span():
    assert (ca.span("8h"), ca.span("90m"), ca.span("24")) == (8, 1.5, 24)
    for bad in ("25h", "0", "-1h", "x", ""):
        with pytest.raises(ValueError):
            ca.span(bad)


def proc_tree(tmp_path, agent=None, environ=""):
    """100 (this command) < 50 (a shell or an agent) < 1."""
    for pid, ppid, cmd, env in ((100, 50, "python3\0crow-away", ""), (50, 1, agent or "fish", environ), (1, 0, "init", "")):
        d = tmp_path / "proc" / str(pid)
        d.mkdir(parents=True)
        (d / "cmdline").write_text(cmd + "\0")
        (d / "environ").write_text(env + "\0")
        (d / "comm").write_text("x\n")
        (d / "stat").write_text(f"{pid} (x) S {ppid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n")
        (d / "status").write_text(f"Name:\tx\nPid:\t{pid}\nPPid:\t{ppid}\n")
    return str(tmp_path / "proc")


def test_the_owner_turns_it_on_from_a_terminal_only(home, tmp_path):
    proc = proc_tree(tmp_path)
    assert ca.owner_here(home, {}, proc, 100, tty=True)[0] == "terminal"
    assert ca.owner_here(home, {}, proc, 100, tty=False)[0] is None
    assert ca.owner_here(home, {"CLAUDECODE": "1"}, proc, 100, tty=True)[0] is None


@pytest.mark.parametrize("who,auto,ok", [("owner", False, True), ("other", False, False), ("wrap", False, False), ("owner", True, False)])
def test_the_butler_turns_it_on_only_on_the_owners_message(home, tmp_path, who, auto, ok):
    turn = home / "local" / "state" / "butler" / "main" / "turn"
    turn.parent.mkdir(parents=True)
    turn.write_text(who)
    if auto:
        turn.with_name("turn-auto").touch()
    proc = proc_tree(tmp_path, "claude", f"CROW_BUTLER_TURN={turn}")
    assert (ca.owner_here(home, {}, proc, 100, tty=False)[0] == "butler") is ok


@pytest.mark.parametrize("forge", [False, True])
def test_another_agent_session_cannot_turn_it_on(home, tmp_path, forge):
    turn = tmp_path / "turn"
    turn.write_text("owner")
    env = {"CROW_BUTLER_TURN": str(turn)} if forge else {}
    proc = proc_tree(tmp_path, "claude", f"CROW_BUTLER_TURN={turn}" if forge else "")
    assert ca.owner_here(home, env, proc, 100, tty=True)[0] is None


def test_the_cli_refuses_a_call_with_no_terminal(home):
    out = run(home, "crow-away", "on", "--project", "demo")
    assert out.returncode == 2 and "only the owner" in out.stderr
    assert ca.active(home) is None


def test_it_is_wired_in_crow(home):
    (home / "local" / "accounts.yaml").write_text(conftest.ACCOUNTS)
    out = subprocess.run([str(BIN / "crow"), "away"], capture_output=True, text=True, check=False)
    assert "Away mode is off" in out.stdout, out.stderr


# -- wake, repair, park ----------------------------------------------------------------------------

def test_a_branch_wakes_the_butler_twice_then_parks(away):
    how = "crow-supervise repair-branch"
    for n in range(ca.MAX_REPAIRS):
        assert ca.failed("demo", "fix-a", "tests are red", f"k{n}", how, away) == "wake"
        assert ca.failed("demo", "fix-a", "tests are red", f"k{n}", how, away) == "wake"  # the same failure once
        assert len(ca.wakes(away)) == n + 1
        ca.log("repair", away, project="demo", branch="fix-a", label=f"r{n}", text="x")
    assert ca.failed("demo", "fix-a", "still red", "k9", how, away) == "park"
    assert len(ca.wakes(away)) == ca.MAX_REPAIRS
    text = ca.wakes(away)[0].read_text()
    assert "tests are red" in text and how in text


def test_failures_outside_the_mode_change_nothing(away):
    assert ca.failed("side", "b", "c", "k", "h", away) is None
    assert ca.failed("job", "b", "c", "k", "h", away) is None
    ca.end("test", away)
    assert ca.failed("demo", "b", "c", "k", "h", away) is None


def test_a_new_period_does_not_reset_the_repairs(away):
    for n in range(2):
        ca.log("repair", away, project="demo", branch="b", label=str(n))
    ca.end("test", away)
    ca.turn_on(["demo"], 1, "terminal", away, now=NOW + timedelta(seconds=5))
    assert ca.left("demo", "b", away) == 0


OUT = {"project": "demo", "branch": "fix-a", "run_id": "r1", "ts": "t1", "step": "review", "reason": "a bug is left"}


def test_land_outcomes(away):
    assert ca.outcome({**OUT, "state": "landed", "commit": "abc"}, away) == "landed"
    assert ca.outcome({**OUT, "state": "drafted"}, away) is None
    assert ca.outcome({**OUT, "state": "needs"}, away) == "wake"
    assert ca.outcome({**OUT, "state": "needs", "project": "job"}, away) is None
    assert "land stage, review: a bug is left" in ca.wakes(away)[0].read_text()


class Runner:
    def __init__(self, tree="", rc=0):
        self.tree, self.rc, self.calls = tree, rc, []

    def __call__(self, cmd, **kw):
        self.calls.append(cmd)
        git = cmd[0] == "git"
        return SimpleNamespace(returncode=0 if git else self.rc, stdout=self.tree if git else "", stderr="no slot")


def test_repair_branch_starts_two_runs_then_leaves_it_to_the_owner(away, tmp_path):
    r = Runner(f"worktree {tmp_path}/demo.wt/a\nHEAD abc\nbranch refs/heads/fix-a\n")

    def repair(text="read the log"):
        return ca.repair_branch("demo", "fix-a", text, away, r)
    assert repair()[0] == 2  # it did not fail
    for n in (1, 2):
        ca.outcome({**OUT, "state": "needs", "ts": n}, away)
        assert repair("")[0] == 1
        rc, out = repair()
        assert rc == 0, out
        cmd = r.calls[-1]
        assert cmd[1:3] == ["dispatch", "demo"] and cmd[cmd.index("--cwd") + 1] == f"{tmp_path}/demo.wt/a"
        prompt = Path(cmd[cmd.index("--prompt-file") + 1]).read_text()
        assert "a bug is left" in prompt and "read the log" in prompt
        assert repair()[0] == 2  # one at a time
        assert ca.repair_ended(out["label"], "done", f"run{n}", away, r) == "land"
        assert r.calls[-1][1:] == ["land", "fix-a", "--project", "demo"]
        assert ca.repair_ended(out["label"], "done", f"run{n}", away, r) is None  # once per run
    assert ca.outcome({**OUT, "state": "needs", "ts": 3}, away) == "park"
    assert repair()[0] == 75


def test_repair_branch_refuses_what_is_not_covered_or_has_no_worktree(away, tmp_path):
    assert ca.repair_branch("job", "x", "t", away, Runner())[0] == 2
    ca.outcome({**OUT, "state": "needs"}, away)
    assert ca.repair_branch("demo", "fix-a", "t", away, Runner())[0] == 1
    main = Runner(f"worktree {tmp_path}/demo\nbranch refs/heads/fix-a\n")
    assert ca.repair_branch("demo", "fix-a", "t", away, main)[0] == 1
    assert ca.repairs("demo", "fix-a", away) == []


def test_a_failed_repair_wakes_again_and_a_limit_does_not(away, tmp_path):
    ca.outcome({**OUT, "state": "needs"}, away)
    _, out = ca.repair_branch("demo", "fix-a", "t", away, Runner(f"worktree {tmp_path}/w\nbranch refs/heads/fix-a\n"))
    assert ca.repair_ended(out["label"], "limit", "r7", away) is None
    assert ca.repair_ended(out["label"], "failed", "r8", away) == "wake"


@pytest.fixture
def outlived(home, tmp_path):
    """A repair started in one period and still running in the next: (home, label, runner)."""
    ca.turn_on(["demo"], 8, "terminal", home, now=NOW - timedelta(hours=1))
    first = ca.active(home)["id"]
    ca.outcome({**OUT, "state": "needs"}, home)
    r = Runner(f"worktree {tmp_path}/w\nbranch refs/heads/fix-a\n")
    rc, out = ca.repair_branch("demo", "fix-a", "t", home, r)
    assert rc == 0
    ca.end("owner message", home)
    assert ca.repair_ended(out["label"], "done", "r9", home, r) is None  # off: nothing is taken
    ca.turn_on(["demo"], 8, "terminal", home)
    assert ca.active(home)["id"] != first
    return home, out["label"], r


@pytest.mark.parametrize("status,want,section", [("done", "land", "Repair under way"),
                                                 ("failed", "wake", "Failed, no repair started")])
def test_a_repair_that_outlives_its_period_is_taken_in_the_next(outlived, status, want, section):
    home, label, r = outlived
    assert ca.repair_ended(label, status, "r9", home, r) == want
    assert (r.calls[-1][1:] == ["land", "fix-a", "--project", "demo"]) == (status == "done")
    row = next(x for x in ca.rows(home, ca.active(home)["id"]) if x["kind"] == "repair-end")
    assert (row["run"], row["status"]) == ("r9", status)
    _, text = ca.end("owner message", home)
    assert f"{section} (1):\n- fix-a of demo" in text
    ca.turn_on(["demo"], 8, "terminal", home, now=NOW - timedelta(minutes=30))
    assert ca.repair_ended(label, status, "r9", home, r) is None  # once per run, over all periods


def test_a_repair_that_failed_while_off_stays_with_the_supervisor(outlived):
    home, label, r = outlived
    row = {"run_id": "r9", "label": label, "project": "demo"}
    cs.log_failure(row, cs.RED, "2 tests failed", {"r9"}, home / "local" / "state")
    assert ca.repair_ended(label, "failed", "r9", home, r) is None
    assert ca.wakes(home) == []


def test_the_butler_parks_a_question_for_the_owner(away):
    assert ca.park("demo", "fix-a", "which colour?", away)["kind"] == "park"
    assert ca.repair_branch("demo", "fix-a", "t", away, Runner())[0] == 75
    with pytest.raises(ValueError):
        ca.park("job", "x", "y", away)


# -- the end ---------------------------------------------------------------------------------------

def test_the_end_reports_what_was_done_landed_and_parked(away):
    ca.log("action", away, text="crow dispatch demo tidy", project="demo")
    ca.outcome({**OUT, "state": "landed", "branch": "fix-b"}, away)
    ca.park("demo", "fix-a", "which colour?", away)
    ca.outcome({**OUT, "state": "needs", "branch": "fix-c"}, away)
    _, text = ca.end("owner message", away)
    for part in ("Landed (1):\n- fix-b of demo", "Parked for you (1):\n- fix-a of demo: which colour?",
                 "Failed, no repair started (1):\n- fix-c of demo", "Done (1):\n- crow dispatch demo tidy"):
        assert part in text
    assert ca.active(away) is None and ca.wakes(away) == []
    assert ca.end("again", away) == (None, "")
    kinds = [r["kind"] for r in ca.rows(away)]
    assert (kinds[0], kinds[-1]) == ("on", "off")


def test_the_report_shows_a_branch_repair_that_did_not_start(away, tmp_path):
    ca.outcome({**OUT, "state": "needs"}, away)
    r = Runner(f"worktree {tmp_path}/w\nbranch refs/heads/fix-a\n", rc=1)
    assert ca.repair_branch("demo", "fix-a", "t", away, r)[0] == 1
    _, text = ca.end("owner message", away)
    assert "under way" not in text
    assert "Failed, no repair started (1):\n- fix-a of demo: the repair did not start: no slot" in text


def test_an_expired_period_still_gives_its_report(home):
    ca.turn_on(["demo"], 1, "terminal", home, now=NOW - timedelta(hours=5))
    assert ca.active(home) is None
    out = run(home, "crow-away", "back")
    assert out.returncode == 0 and "Nothing was done" in out.stdout


# -- what a core turn may run ----------------------------------------------------------------------

@pytest.fixture
def ids(away):
    st = away / "local" / "state"
    st.joinpath("runs.jsonl").write_text(
        "".join(json.dumps({"run_id": r, "project": p}) + "\n" for r, p in (("rdemo1", "demo"), ("rjob1", "job"))))
    for p in ("demo", "job"):
        d = st / "missions" / f"m-{p}"
        d.mkdir(parents=True)
        (d / "events.jsonl").write_text(json.dumps({"type": "created", "data": {"project": p}}) + "\n")
    return away


def decide(home, tool, inp, who="other", auto=False):
    turn = home / "local" / "state" / "butler" / "main" / "turn"
    turn.parent.mkdir(parents=True, exist_ok=True)
    turn.write_text(who)
    if auto:
        turn.with_name("turn-auto").touch()
    if isinstance(inp, str):
        inp = {"command": inp}
    out = run(home, "crow-butler-guard", input=json.dumps({"tool_name": tool, "tool_input": inp}),
              env={"CROW_BUTLER_TURN": str(turn)})
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout.strip() else None


ALLOWED = ["crow dispatch demo tidy --prompt-file /tmp/p.md", "crow queue add demo --ref item_001 --when now",
           "crow land fix-a --project demo", "crow land drop fix-a --project demo", "crow runs stop rdemo1",
           "crow mission cancel m-demo", "crow mission steer m-demo 'go on'", "crow steer m-demo 'go on'",
           "crow-supervise repair-run --id rdemo1 --text 'read the log'", "crow-supervise done --id rdemo1",
           "crow-supervise repair-branch --project demo --branch a --text t", "crow-supervise tick",
           "crow queue list", "crow land status", "crow away status", "git log --oneline", "crow runs list | head -5"]
ASKED = ["crow dispatch job tidy --prompt-file /tmp/p.md", "crow dispatch side tidy --prompt x",
         "crow dispatch demo x --scope work", "crow dispatch demo x --sc=work", "crow dispatch demo x --force",
         "crow dispatch --cwd /x demo l", "crow queue add job --ref item_001", "crow queue add --job weekly",
         "crow dispatch demo x --cw /tmp/other", "crow queue add demo --job weekly", "crow land fix-a --project demo --project job",
         "crow land fix-a --project demo --proj=job", "crow-supervise done --id rdemo1 --id rjob1",
         "crow mission new --project demo --scope work --goal x", "crow queue drop nope", "crow land fix-a --project job", "crow land fix-a", "crow land on demo", "crow land off demo",
         "crow runs stop rjob1", "crow runs stop rdemo1 rjob1", "crow mission cancel m-job", "crow steer m-job x",
         "crow handoff job --task x", "crow-supervise repair-run --id rjob1 --text x",
         "crow-supervise repair-branch --project job --branch a --text t",
         "git push origin main", "crow dispatch demo x && git push", "glab mr create --fill", "glab api -X POST projects/1/notes",
         "crow accounts", "crow core restart", "terraform apply", "crow dispatch demo $(cat /x)",
         "crow dispatch demo x > /tmp/y", "rm -rf /x"]


@pytest.mark.parametrize("cmd", ALLOWED)
def test_a_core_turn_runs_it_with_no_tap(ids, cmd):
    assert decide(ids, "Bash", cmd) == "allow"


@pytest.mark.parametrize("cmd", ASKED)
def test_a_core_turn_still_asks(ids, cmd):
    assert decide(ids, "Bash", cmd) == "ask"


def test_a_dispatch_folder_must_belong_to_the_named_project(ids, tmp_path):
    for folder, want in (("demo", "allow"), ("demo.wt/fix-a", "allow"), ("job", "ask"), ("demo.wt/../job", "ask")):
        assert decide(ids, "Bash", f"crow dispatch demo x --cwd {tmp_path}/{folder} --prompt y") == want
        assert decide(ids, "mcp__core__dispatch_run", {"project": "demo", "cwd": f"{tmp_path}/{folder}"}) == want


def test_a_merge_of_a_work_repo_stays_refused(ids):
    assert decide(ids, "Bash", "glab mr merge 42") == "deny"


def test_queue_drop_follows_the_project_of_the_entry(ids):
    st = ids / "local" / "state"
    mine, work = (crow_queue.add(p, prompt="x", state=st)["id"] for p in ("demo", "job"))
    assert decide(ids, "Bash", f"crow queue drop {mine}") == "allow"
    assert decide(ids, "Bash", f"crow queue drop {work}") == "ask"


@pytest.mark.parametrize("cmd", ["crow dispatch demo tidy --prompt x --scope personal", "crow queue add demo --ref item_001"])
def test_actions_are_logged_and_reads_are_not(ids, cmd):
    decide(ids, "Bash", "crow runs list")
    assert [r for r in ca.rows(ids) if r["kind"] == "action"] == []
    decide(ids, "Bash", cmd)
    assert [r["text"] for r in ca.rows(ids) if r["kind"] == "action"] == [cmd]


def test_an_action_that_cannot_be_logged_asks(ids):
    log = ca.folder(ids) / "log.jsonl"
    log.unlink()
    log.mkdir()
    assert decide(ids, "Bash", "crow dispatch demo tidy --prompt x") == "ask"


def test_with_the_mode_off_the_same_calls_ask(ids):
    ca.end("test", ids)
    for cmd in ("crow queue add demo --ref item_001", "crow land fix-a --project demo", "crow-supervise done --id rdemo1"):
        assert decide(ids, "Bash", cmd) == "ask"


@pytest.mark.parametrize("tool,inp,want", [
    ("dispatch_run", {"project": "demo"}, "allow"), ("dispatch_run", {"project": "job"}, "ask"),
    ("mission_cancel", {"mission_id": "m-demo"}, "allow"), ("mission_steer", {"mission_id": "m-job", "text": "x"}, "ask"),
    ("run_stop", {"run": "rdemo1"}, "allow"), ("run_stop", {"run": "rjob1"}, "ask"), ("brief", {}, None)])
def test_core_tools_follow_the_project(ids, tool, inp, want):
    assert decide(ids, f"mcp__core__{tool}", inp) == want


@pytest.mark.parametrize("tool", ["mcp__m365__send_mail", "mcp__teams__post", "mcp__jira__createIssue", "WebFetch"])
def test_mail_teams_and_jira_still_ask(ids, tool):
    assert decide(ids, tool, {}) == "ask"


def test_no_core_turn_turns_it_on_or_edits_its_state(ids):
    for cmd in ("crow away on --project demo", "bin/crow-away on --for 24h", "crow away --project demo on", "bash -c 'crow away on'"):
        assert decide(ids, "Bash", cmd) == "deny"
        assert decide(ids, "Bash", cmd, "wrap") == "deny"
    for who in ("owner", "other"):
        for f in ("away/mode.json", "away/log.jsonl", "butler/main/turn"):
            assert decide(ids, "Write", {"file_path": str(ids / "local" / "state" / f)}, who) == "deny"


@pytest.mark.parametrize("cmd", [
    "crow away --cause 'a b' on", "crow away --cause ';' on", "crow away --for=8h 'on'", "crow away \\\n on",
    "crow away status\ncrow away on", "crow away status; crow away on", "crow away off & crow away on",
    "timeout 5 crow away on", "bash -c \"crow away --project 'demo' on\"", "bash -c 'crow away status; crow away on'",
    "crow away park --project demo --branch a --cause \"$(crow away on)\"",
    "crow away park --project demo --branch a --cause \"`crow away on`\"",
    "crow away $(echo on)", "echo it's; crow away on"])
def test_a_wrapped_or_chained_away_on_is_refused(ids, cmd):
    assert decide(ids, "Bash", cmd) == "deny"


@pytest.mark.parametrize("cause", ["waits on the owner", "on hold: pick a colour", "on", "the owner runs crow away on"])
def test_a_park_cause_may_say_on(ids, cause):
    park = f"park --project demo --branch fix-a --cause '{cause}'"
    assert decide(ids, "Bash", f"crow away {park}") == "allow"
    assert decide(ids, "Bash", f"crow away {park.replace('demo', 'job')}") == "ask"
    assert decide(ids, "Bash", f"crow away --cause '{cause}' --project demo --branch fix-a park") == "ask"


def test_notes_are_free_and_settings_ask(ids):
    assert decide(ids, "Write", {"file_path": str(ids / "local" / "notes.md")}) is None
    for f in ("accounts.yaml", "projects.yaml", "state/runs.jsonl"):
        assert decide(ids, "Write", {"file_path": str(ids / "local" / f)}) == "ask"
        assert decide(ids, "Write", {"file_path": str(ids / "local" / f)}, "owner") is None
    assert decide(ids, "Edit", {"file_path": str(ids / "bin" / "crow-butler-guard")}) == "deny"


def test_a_turn_a_background_command_opened_is_not_the_owners(ids):
    assert decide(ids, "Bash", "npm install", "owner") is None
    assert decide(ids, "Bash", "npm install", "owner", auto=True) == "ask"


# -- a run's second failure (crow_supervise) -------------------------------------------------------

class Retry(Runner):
    ok = post_ok = True

    def __call__(self, cmd, **kw):
        self.calls.append(cmd)
        said = {"ok": self.ok, "message": "retried" if self.ok else "checkout busy"}
        out = json.dumps(said) if "retry" in cmd else "ask-1\n" if "post" in cmd else "{}"
        return SimpleNamespace(returncode=int("post" in cmd and not self.post_ok), stdout=out, stderr="")

    def of(self, word):
        return [c for c in self.calls if word in c]


def red(home, rid, r, **rec):
    row = {"run_id": rid, "project": "demo", "label": "Build it", "branch": "fix-r", "cwd": str(home), **rec}
    with open(home / "local" / "state" / "runs.jsonl", "a") as fh:
        fh.write(json.dumps(row) + "\n")
    return cs.failure(row, "failed", state=home / "local" / "state", home=home, run=r, report="2 tests failed", signals=[], commits=0)


def test_a_second_failure_wakes_the_butler_who_repairs_twice_then_it_is_parked(away, monkeypatch):
    r, st = Retry(), away / "local" / "state"

    def repair(rid):
        return cs.repair_run(rid, "look at the fixture", state=st, home=away, run=r)
    red(away, "run-1", r)
    assert repair("run-1")[0] == 0  # the normal repair
    for n in (2, 3):
        red(away, f"run-{n}", r, resumes=f"run-{n - 1}")
        assert len(ca.wakes(away)) == n - 1 and r.of("post") == []
        monkeypatch.setenv("CROW_BUTLER_TURN", "x")
        assert repair(f"run-{n}")[0] == 0
        assert len(ca.repairs("demo", "fix-r", away)) == n - 1
        monkeypatch.delenv("CROW_BUTLER_TURN")
    assert [c[-1] for c in r.of("cancel")] == ["run:run-1", "run:run-2", "run:run-3"]  # no open ask can start it twice
    red(away, "run-4", r, resumes="run-3")
    assert len(r.of("post")) == 1  # parked: the owner finds it in the Inbox
    assert [x["cause"] for x in ca.rows(away) if x["kind"] == "park"]
    monkeypatch.setenv("CROW_BUTLER_TURN", "x")
    assert repair("run-4")[0] == cs.CAPPED_EXIT


def test_a_refused_run_repair_can_be_tried_again_then_is_parked(away, monkeypatch):
    r, st = Retry(), away / "local" / "state"
    red(away, "run-1", r)
    cs.repair_run("run-1", "a", state=st, home=away, run=r)
    red(away, "run-2", r, resumes="run-1")
    monkeypatch.setenv("CROW_BUTLER_TURN", "x")
    r.ok = False
    rc, out = cs.repair_run("run-2", "b", state=st, home=away, run=r)
    assert rc == 1 and "checkout busy" in out["error"] and r.of("post") == []
    text = ca.report(ca.active(away), away)
    assert "under way" not in text
    assert "Failed, no repair started (1):\n- fix-r of demo: the repair did not start: checkout busy" in text
    r.post_ok = False  # an ask that could not be posted is posted by the next call
    assert cs.repair_run("run-2", "c", state=st, home=away, run=r)[0] == 1
    r.post_ok = True
    assert cs.repair_run("run-2", "d", state=st, home=away, run=r)[0] == cs.CAPPED_EXIT
    assert len(r.of("retry")) == 3 and len(r.of("post")) == 2
    assert [x["kind"] for x in ca.rows(away)][-1] == "park"
    assert "checkout busy" in ca.report(ca.active(away), away).split("Parked for you (1):")[1]


def test_a_refused_run_repair_starts_on_the_next_try(away, monkeypatch):
    r, st = Retry(), away / "local" / "state"
    red(away, "run-1", r)
    cs.repair_run("run-1", "a", state=st, home=away, run=r)
    red(away, "run-2", r, resumes="run-1")
    monkeypatch.setenv("CROW_BUTLER_TURN", "x")
    r.ok = False
    assert cs.repair_run("run-2", "b", state=st, home=away, run=r)[0] == 1
    r.ok = True
    rc, out = cs.repair_run("run-2", "c", state=st, home=away, run=r)
    assert rc == 0 and out["retry"] == "retried"
    assert "Repair under way (1):\n- fix-r of demo" in ca.report(ca.active(away), away)


def test_only_the_butler_with_new_instructions_gets_past_the_cap(away, monkeypatch):
    r, st = Retry(), away / "local" / "state"
    red(away, "run-1", r)
    cs.repair_run("run-1", "a", state=st, home=away, run=r)
    red(away, "run-2", r, resumes="run-1")
    n = len(r.of("retry"))
    cs.repair_run("run-2", "b", state=st, home=away, run=r)  # the supervisor
    monkeypatch.setenv("CROW_BUTLER_TURN", "x")
    cs.repair_run("run-2", "", state=st, home=away, run=r)
    assert len(r.of("retry")) == n and ca.repairs("demo", "fix-r", away) == []


def test_without_away_mode_a_second_failure_asks_the_owner(home):
    r, st = Retry(), home / "local" / "state"
    red(home, "run-1", r)
    cs.repair_run("run-1", "a", state=st, home=home, run=r)
    red(home, "run-2", r, resumes="run-1")
    assert len(r.of("post")) == 1 and not (st / "away").exists()
