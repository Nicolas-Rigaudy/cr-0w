"""The limits of an account on the launch path of crow-runs dispatch (item_526)."""
import contextlib
import importlib.machinery
import importlib.util
import json
import sys
import types
from datetime import UTC, datetime, timedelta

import pytest
import yaml
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib

BOTH = {"work": 1, "personal": 1}
MAIN = {"name": "main", "policy": "use", "min_room": 10, "scopes": BOTH}
SPARE = {"name": "spare", "policy": "use", "min_room": 10, "scopes": {"work": 2, "personal": 2}}
HOME = {"name": "home", "policy": "use", "min_room": 10, "scopes": {"personal": 2}}
SHARED = {"name": "shared", "policy": "ask-first", "fallback": "auto", "min_room": 10, "scopes": {"work": 3, "personal": 3}}


@pytest.fixture
def hub(tmp_path, monkeypatch):
    """crow-runs on fake accounts: `go(...)` dispatches through the real argument parser and returns
    (exit code or None, stdout JSON, stderr, cdx run commands)."""
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    for k in ("CROW_LAUNCH_QUEUED", "CROW_BUILD_BUDGET", "CROW_TASK_BUDGET"):
        monkeypatch.delenv(k, raising=False)
    loader = importlib.machinery.SourceFileLoader("crow_runs_limits", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_limits", loader)
    cr = importlib.util.module_from_spec(spec)
    loader.exec_module(cr)
    repo = tmp_path / "repo"
    (repo / "logics/backlog").mkdir(parents=True)
    for n, size in ((1, "Low"), (2, "Medium"), (3, "High")):
        (repo / f"logics/backlog/item_00{n}_demo.md").write_text(f"## item_00{n}_demo - Demo\n> Complexity: {size}\n")
    h = types.SimpleNamespace(cr=cr, accts=[MAIN, SPARE], used={}, week={}, running=[], live=set(), scope="personal",
                              state=tmp_path / "state", calls=[])
    h.real_running = cr.running_runs
    h.week_reset = timedelta(days=5)
    now = datetime.now(UTC)

    def account_state(current=None, cached=False, scope=None):
        rows = {a["name"]: {"session_name": a["name"], "enabled": True, "auth_status": "authenticated",
                            "remaining_5h_pct": 100 - h.used.get(a["name"], 0),
                            "remaining_week_pct": h.week.get(a["name"], 90), "reset_5h_at": "later",
                            "reset_5h_at_iso": (now + timedelta(hours=3)).isoformat(), "reset_week_at": "later",
                            "reset_week_at_iso": (now + h.week_reset).isoformat()} for a in h.accts}
        return {**crow_lib.pick_accounts(h.accts, rows, current, now, scope), "limits": None}

    def cdx(cmd, **k):
        if list(cmd[:2]) == ["cdx", "run"]:
            h.calls.append(list(cmd))
            return types.SimpleNamespace(returncode=0, stdout=f'{{"ok": true, "run_id": "run-{len(h.calls)}"}}', stderr="")
        return types.SimpleNamespace(returncode=0, stdout="", stderr="")
    monkeypatch.setattr(cr.subprocess, "run", cdx)
    monkeypatch.setattr(cr.subprocess, "Popen", lambda *a, **k: None)
    for name, value in {"STATE": h.state, "LEDGER": h.state / "runs.jsonl", "PROMPTS": tmp_path / "prompts",
                        "running_runs": lambda: h.running, "finished_rows": lambda since, ttl=8: {}}.items():
        monkeypatch.setattr(cr, name, value)
    monkeypatch.setattr(crow_lib, "account_state", account_state)
    monkeypatch.setattr(crow_lib, "live_sessions", lambda: h.live)
    monkeypatch.setattr(crow_lib, "provider_of", lambda acct, status=None: "claude")

    def go(*extra, capsys):
        cr.REG = {"projects": [{"name": "demo", "path": str(repo), "scope": h.scope}]}
        h.calls.clear()
        monkeypatch.setattr(sys, "argv", ["crow-runs", "dispatch", "demo", "build it", "--prompt", "go", "--json", *extra])
        code = None
        try:
            cr.main()
        except SystemExit as e:
            code = e.code
        out = capsys.readouterr()
        return code, json.loads(out.out.strip().splitlines()[-1]), out.err, list(h.calls)
    h.go = go
    h.busy = lambda acct, n=2: [{"run_id": f"{acct}-{i}", "session": acct} for i in range(n)]
    h.last = lambda: json.loads((h.state / "runs.jsonl").read_text().splitlines()[-1])
    return h


def test_a_full_account_sends_the_run_to_the_next_one(hub, capsys):
    hub.running = hub.busy("main")
    code, out, _, calls = hub.go(capsys=capsys)
    assert code is None and out["account"] == "spare" and calls[0][2] == "spare"


def test_full_slots_never_move_a_run_to_the_fallback_account(hub, capsys):
    """`fallback: auto` takes unnamed work once the others are past their quota, whatever its policy says."""
    last = {**SPARE, "name": "last", "fallback": "auto", "scopes": {"work": 3, "personal": 3}}
    hub.accts, hub.running = [MAIN, SPARE, last], hub.busy("main") + hub.busy("spare")
    for used in ({}, {"main": 80, "spare": 89}, {"main": 100, "spare": 20}):
        hub.used = used
        code, out, _, calls = hub.go(capsys=capsys)
        assert code == 0 and out["queued"] and not calls, used
    hub.used = {"main": 95, "spare": 91}
    code, out, _, calls = hub.go(capsys=capsys)
    assert code is None and out["account"] == "last" and calls[0][2] == "last"
    hub.used = {}
    assert hub.go("--account", "last", capsys=capsys)[1]["account"] == "last"  # named: no wait for the others


def test_a_mission_started_now_prefers_room_then_goes_past_the_slots(hub, capsys):
    hub.running = hub.busy("main")
    assert hub.go("--mission", "m1", "--over-cap", capsys=capsys)[1]["account"] == "spare"
    hub.running = hub.busy("main") + hub.busy("spare")
    code, out, _, calls = hub.go("--mission", "m2", "--over-cap", capsys=capsys)
    assert code is None and out["account"] == "main" and len(calls) == 1
    code, out, _, calls = hub.go("--mission", "m3", capsys=capsys)
    assert code == 1 and out["error"]["code"] == "too_many_runs" and not calls


def test_every_account_full_queues_with_the_reason(hub, capsys):
    hub.running = hub.busy("main") + hub.busy("spare")
    code, out, _, calls = hub.go(capsys=capsys)
    assert code == 0 and out["queued"] and out["why"] == "main has 2 of 2 run slots busy" and not calls


def test_the_expected_cost_holds_a_run_back(hub, capsys):
    hub.accts, hub.used = [MAIN], {"main": 74}
    code, out, _, calls = hub.go("--logics", "item_003_demo", capsys=capsys)
    assert out["queued"] and "(min 10%)" in out["why"] and not calls  # a High item needs 18 points of the 26 left
    assert code == 0


def test_a_manual_now_launch_goes_past_a_soft_limit_and_is_logged(hub, capsys):
    """AC2, soft: a warning, the run starts, the ledger keeps what it went past."""
    hub.accts, hub.running = [MAIN], hub.busy("main")
    code, out, err, calls = hub.go("--when", "now", capsys=capsys)
    assert code is None and out["account"] == "main" and len(calls) == 1
    assert "started now past a limit: main has 2 of 2 run slots busy" in err
    assert hub.last()["override"] == ["slots"] and hub.last()["by"] == "manual"


def test_a_manual_now_launch_is_refused_by_a_hard_limit(hub, capsys):
    """AC2, hard: work on an account not cleared for it, with the accounts that fit."""
    hub.scope, hub.accts = "work", [MAIN, HOME]
    for extra in ((), ("--force",)):
        code, out, _, calls = hub.go("--when", "now", "--account", "home", *extra, capsys=capsys)
        assert code == 1 and out["error"]["code"] == "account_limit" and not calls
        assert "home is not cleared for work" in out["error"]["message"]
        assert "accounts that fit: main" in out["error"]["message"]


def test_auto_waits_even_with_now(hub, capsys):
    hub.accts, hub.running = [MAIN], hub.busy("main")
    code, out, _, calls = hub.go("--when", "now", "--by", "auto", capsys=capsys)
    assert code == 0 and out["queued"] and not calls


def test_an_ask_first_account_runs_only_what_names_it(hub, capsys):
    """AC3: with every other account full, blocked or at its limit, `fallback: auto` or not."""
    hub.accts, hub.running = [MAIN, SHARED], hub.busy("main")
    for extra in ((), ("--by", "auto"), ("--when", "now")):
        _, out, _, calls = hub.go(*extra, capsys=capsys)
        assert out.get("account") != "shared" and all(c[2] != "shared" for c in calls)
    hub.running, hub.used = [], {"main": 100}
    code, out, _, calls = hub.go(capsys=capsys)
    assert code == 1 and out["error"]["code"] == "no_allowed_account" and not calls
    code, out, _, calls = hub.go("--account", "shared", capsys=capsys)
    assert code is None and calls[0][2] == "shared"


def test_the_owner_reserve_moves_auto_runs_off_the_live_account(hub, capsys):
    hub.used, hub.live = {"main": 70}, {"main"}
    assert hub.go("--by", "auto", capsys=capsys)[1]["account"] == "spare"
    hub.accts = [MAIN]
    code, out, _, calls = hub.go("--by", "auto", capsys=capsys)
    assert code == 0 and "reserved for the owner's live session" in out["why"] and not calls
    assert hub.go(capsys=capsys)[1]["account"] == "main"  # a manual run may use the reserve


def test_the_day_share_holds_auto_runs_only(hub, capsys):
    hub.accts = [{**MAIN, "weekend": 1}]
    hub.state.mkdir()
    (hub.state / "runs.jsonl").write_text(json.dumps(
        {"run_id": "old", "account": "main", "by": "auto", "expected_usd": 48,
         "started_at": datetime.now().astimezone().isoformat()}) + "\n")  # 20 weekly points today
    code, out, _, calls = hub.go("--by", "auto", capsys=capsys)
    assert code == 0 and "weekly points auto work gets today" in out["why"] and not calls
    code, _, err, calls = hub.go("--when", "now", capsys=capsys)
    assert code is None and calls and "weekly points" in err


@pytest.mark.parametrize("ref, cap, size, cost", [("item_001_demo", "4", "low", 1.7), ("item_002_demo", "8", "medium", 2.5),
                                                  ("item_003_demo", "15", "high", 4.5)])
def test_the_budget_of_a_build_follows_its_complexity(hub, capsys, ref, cap, size, cost):
    _, _, _, calls = hub.go("--logics", ref, capsys=capsys)
    assert calls[0][calls[0].index("--budget") + 1] == cap
    assert (hub.last()["complexity"], hub.last()["expected_usd"]) == (size, cost)
    hub.running = []
    _, _, _, calls = hub.go("--logics", ref, "--budget", "3", "--force", capsys=capsys)
    assert calls[0][calls[0].index("--budget") + 1] == "3"


def test_two_launches_never_share_the_last_slot(hub):
    with hub.cr.launch_lock(), pytest.raises(SystemExit, match="dispatch lock"), hub.cr.launch_lock(wait_s=0.3):
        pass


@pytest.mark.parametrize("broken", ["cdx runs", "lock"])
def test_a_queued_launch_survives_a_failure_that_may_pass(hub, capsys, monkeypatch, broken):
    """`cdx runs` fails or another launch holds the lock: the drain keeps the entry, with the new reason."""
    cc = hub.cr.crow_children
    hub.go(capsys=capsys)  # the registry of the fixture
    entry = cc.enqueue("run", "demo", "main", ["crow-runs"], "full", state=hub.state)
    if broken == "cdx runs":
        monkeypatch.setattr(hub.cr, "running_runs", hub.real_running)  # the fake cdx answers nothing
        held, why = contextlib.nullcontext(), "`cdx runs --running --json` failed"
    else:
        lock = hub.cr.launch_lock
        monkeypatch.setattr(hub.cr, "launch_lock", lambda: lock(wait_s=0.3))
        held, why = lock(), "dispatch lock"

    def rerun(argv, env=None, **_):
        with monkeypatch.context() as m:
            m.setenv("CROW_LAUNCH_QUEUED", env["CROW_LAUNCH_QUEUED"])
            m.setattr(sys, "argv", ["crow-runs", "dispatch", "demo", "build it", "--prompt", "go", "--json"])
            with pytest.raises(SystemExit) as e:
                hub.cr.main()
        code = e.value.code
        return types.SimpleNamespace(returncode=code if isinstance(code, int) else 1, stdout="", stderr=capsys.readouterr().err)
    with held:
        assert cc.drain(hub.state, run=rerun) == [{"id": entry["id"], "rc": cc.QUEUED_EXIT}]
    (left,) = cc.queued(hub.state)
    assert left["id"] == entry["id"] and why in left["why"]
    monkeypatch.delenv("CROW_LAUNCH_QUEUED", raising=False)
    with pytest.raises(SystemExit, match="failed; cannot count"):  # outside the queue: a plain failure
        hub.real_running()


def test_crow_accounts_slots_and_json(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local/accounts.yaml").write_text(yaml.safe_dump({
        "default": "main", "limits": {"auto_share_pct": 50}, "accounts": [
            {**MAIN, "max_live": 3}, {**SPARE, "max_runs": 1}, SHARED, {"name": "x", "policy": "never"}]}))
    import os
    env = {**os.environ, "CROW_HOME": str(tmp_path), "PATH": "/usr/bin:/bin"}
    import subprocess

    def ask(cmd):
        r = subprocess.run([sys.executable, str(BIN / "crow-accounts"), cmd], check=True, capture_output=True, text=True, env=env)
        return json.loads(r.stdout)
    assert ask("slots") == {"max": 3, "accounts": {"main": 2, "spare": 1, "shared": 0}}
    got = ask("json")
    assert got["limits"]["auto_share_pct"] == 50 and got["accounts"][0]["max_live"] == 3


# ---------- crow-runs fit (item_527) ----------

@pytest.fixture
def fits(hub, monkeypatch, capsys):
    """Answers of `crow-runs fit` for the given items, {ref: answer}."""
    import io

    def ask(*items):
        hub.cr.REG = {"projects": [{"name": "demo", "path": str(hub.state.parent / "repo"), "scope": hub.scope},
                                   {"name": "other", "path": str(hub.state.parent / "none"), "scope": hub.scope}]}
        items = [{"project": "demo", "ref": f"item_00{i}_demo"} if isinstance(i, int) else i for i in items]
        monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps({"items": items})))
        monkeypatch.setattr(sys, "argv", ["crow-runs", "fit"])
        hub.cr.main()
        return {f["ref"]: f for f in json.loads(capsys.readouterr().out)["fits"]}
    return ask


def hours_left(fit):
    return (datetime.fromisoformat(fit["at"]) - datetime.now(UTC)).total_seconds() / 3600


def test_fit_skips_what_is_too_big_and_says_when_it_starts(hub, fits):
    hub.accts, hub.used = [MAIN], {"main": 74}  # High needs 18 points of the 26 left, Low 7
    out = fits(3, 1)
    assert out["item_001_demo"] == {"project": "demo", "ref": "item_001_demo", "ok": True, "account": "main"}
    high = out["item_003_demo"]
    assert not high["ok"] and "(min 10%)" in high["why"] and 2.9 < hours_left(high) < 3.1  # the 5h reset


def test_fit_under_a_fifth_of_the_window_takes_low_items_only(hub, fits):
    hub.accts, hub.used = [{**MAIN, "min_room": 0}], {"main": 75}
    hub.running = [{"run_id": "r1", "session": "main"}]
    out = fits(1, 2)
    assert out["item_001_demo"]["ok"] and "only Low items" in out["item_002_demo"]["why"]


def test_fit_waits_for_the_run_that_frees_a_slot(hub, fits):
    hub.accts, hub.running = [MAIN], hub.busy("main")
    now = datetime.now(UTC)
    hub.running[0]["started_at"], hub.running[1]["started_at"] = ((now - timedelta(minutes=m)).isoformat() for m in (30, 5))
    fit = fits(1)["item_001_demo"]
    assert "2 of 2 run slots busy" in fit["why"] and 0.2 < hours_left(fit) < 0.3  # 45 minutes from the first start


def test_fit_keeps_two_runs_of_a_repo_on_separate_files(hub, fits):
    backlog = hub.state.parent / "repo/logics/backlog"
    (backlog / "item_009_run.md").write_text("## item_009_run - Run\n> Touches: tools/core, docs\n")
    hub.state.mkdir(exist_ok=True)

    def runs(**rec):
        rec = {"run_id": "r1", "project": "demo", "kind": "build", "account": "main", **rec}
        (hub.state / "runs.jsonl").write_text(json.dumps(rec) + "\n")
        hub.running = [{"run_id": "r1", "session": "main"}]
    apart = {"project": "demo", "ref": "item_001_demo", "touches": ["bin"]}
    same = {"project": "demo", "ref": "item_002_demo", "touches": ["tools"]}
    runs(logics_ref="item_009_run")
    out = fits(apart, same, 3, {"project": "other", "ref": "item_004_x"})
    assert out["item_001_demo"]["ok"] and out["item_004_x"]["ok"]
    assert "same files as item_009_run" in out["item_002_demo"]["why"] and out["item_002_demo"]["at"]
    assert not out["item_003_demo"]["ok"]  # no Touches line: any file
    runs(label="by hand")
    assert not fits(apart)["item_001_demo"]["ok"]  # a build without an item: any file
    assert fits(apart)["item_001_demo"]["clash"]  # the matcher looks past it
    runs(label="a plan", no_commit=True)
    assert fits(apart, same)["item_002_demo"]["ok"]  # commits nothing
    runs(kind="review", permission="review")
    assert fits(apart, same)["item_002_demo"]["ok"]


def test_a_no_commit_run_says_so_in_its_record_and_may_not_commit(hub, capsys):
    calls = hub.go("--no-commit", capsys=capsys)[3]
    assert hub.last()["no_commit"] is True and "build-shared" in " ".join(calls[0])  # its settings deny git commit
    assert "--no-commit" in hub.cr.kind_args(hub.last())  # a retry keeps it
    hub.go(capsys=capsys)
    assert "no_commit" not in hub.last()


def test_fit_waits_for_the_day_auto_work_gets_a_share_again(hub, fits):
    hub.accts, hub.week = [MAIN], {"main": 10}  # the week is at its floor
    fit = fits(1)["item_001_demo"]
    assert "weekly points" in fit["why"] and datetime.fromisoformat(fit["at"]).hour == 0


def test_an_auto_launch_that_may_not_queue_says_no_room(hub, capsys):
    hub.running = hub.busy("main") + hub.busy("spare")
    code, out, _, calls = hub.go("--by", "auto", "--no-queue", capsys=capsys)
    assert code == 1 and out["error"]["code"] == "no_room" and not calls


def test_a_mech_item_runs_on_sonnet_with_the_budget_of_its_size(hub, capsys):
    calls = hub.go("--by", "auto", "--profile", "mech", "--logics", "item_001_demo", capsys=capsys)[3]
    cmd = calls[0]
    assert "sonnet" in cmd[cmd.index("--model") + 1] and float(cmd[cmd.index("--budget") + 1]) == 4


# ---------- reset sweep (item_528) ----------

def ledger_rows(hub, *rows):
    hub.state.mkdir(exist_ok=True)
    (hub.state / "runs.jsonl").write_text("".join(json.dumps({"project": "demo", "label": "x", **r}) + "\n" for r in rows))


def spent(usd, account="main"):
    """An auto run of this week that used up the day share."""
    return {"run_id": "old", "account": account, "by": "auto", "expected_usd": usd,
            "started_at": datetime.now(UTC).isoformat()}


@pytest.mark.parametrize("hours, starts", [(72, False), (23, True)])
def test_the_sweep_window_lifts_the_day_share_and_adds_a_slot(hub, fits, hours, starts):
    hub.accts, hub.week, hub.week_reset = [{**MAIN, "weekend": 1}], {"main": 40}, timedelta(hours=hours)
    ledger_rows(hub, spent(200))  # far past the 60% share
    out = fits(1)["item_001_demo"]
    assert out["ok"] is starts and (starts or "weekly points" in out["why"])
    ledger_rows(hub)
    hub.running = hub.busy("main")
    assert fits(1)["item_001_demo"]["ok"] is starts
    hub.running = hub.busy("main", 3)
    assert "3 of" in fits(1)["item_001_demo"]["why"]


def test_a_sweep_keeps_the_floor_the_scope_and_a_tenth_for_the_owner(hub, fits):
    hub.accts, hub.week_reset = [MAIN], timedelta(hours=5)
    hub.live, hub.used = {"main"}, {"main": 74}
    assert fits(1)["item_001_demo"]["ok"]  # 19% stays free: under 25, over 10
    hub.week_reset = timedelta(days=5)
    assert "25% is reserved" in fits(1)["item_001_demo"]["why"]
    hub.live, hub.used, hub.week_reset = set(), {}, timedelta(hours=5)
    hub.week = {"main": 10.5}
    assert "weekly points" in fits(1)["item_001_demo"]["why"]
    hub.week, hub.scope, hub.accts = {}, "work", [HOME]
    assert not fits(1)["item_001_demo"]["ok"]


def test_a_free_reset_opens_only_its_account_until_it_expires(hub, fits):
    def main(hours=None):
        end = {} if hours is None else {"free_reset_until": (datetime.now(UTC) + timedelta(hours=hours)).isoformat()}
        hub.accts = [{**MAIN, "weekend": 1, **end}]
        return fits(1)["item_001_demo"]["ok"]
    ledger_rows(hub, spent(200))
    hub.week = {"main": 60}
    assert not main()        # no entry: the day share holds
    assert main(72)          # days before the weekly reset
    assert not main(-0.1)    # expired
    hub.accts = [{**MAIN, "weekend": 1}, {**SPARE, "free_reset_until": (datetime.now(UTC) + timedelta(hours=72)).isoformat()}]
    assert fits(1)["item_001_demo"]["account"] == "spare"


def test_a_sweep_reaches_the_fallback_account(hub, fits):
    last = {**SPARE, "name": "last", "fallback": "auto"}
    hub.accts, hub.running = [MAIN, last], hub.busy("main")
    assert not fits(1)["item_001_demo"]["ok"]
    hub.accts = [MAIN, {**last, "free_reset_until": (datetime.now(UTC) + timedelta(hours=9)).isoformat()}]
    assert fits(1)["item_001_demo"]["account"] == "last"
    hub.accts[1]["max_week_pct"] = 5  # its own cap still holds
    assert not fits(1)["item_001_demo"]["ok"]


def test_an_ask_first_account_takes_only_the_items_that_name_it(hub, fits):
    hub.accts, hub.running, hub.week_reset = [MAIN, SHARED], hub.busy("main", 3), timedelta(hours=5)
    named = {"project": "demo", "ref": "item_002_demo", "account": "shared"}
    out = fits(1, named)
    assert not out["item_001_demo"]["ok"] and out["item_002_demo"]["account"] == "shared"
    hub.used = {"shared": 100}
    assert not fits(named)["item_002_demo"]["ok"]


@pytest.fixture
def sweeps(hub, monkeypatch, capsys):
    def ask(*extra):
        hub.cr.REG = {"projects": []}
        monkeypatch.setattr(sys, "argv", ["crow-runs", "sweeps", *extra])
        hub.cr.main()
        return {s["account"]: s for s in json.loads(capsys.readouterr().out)["sweeps"]}
    return ask


def test_sweeps_offers_an_unused_ask_first_account_in_the_last_12_hours(hub, sweeps):
    hub.accts, hub.week_reset = [MAIN, SHARED], timedelta(days=2)
    assert sweeps() == {}
    hub.week_reset = timedelta(hours=13)
    out = sweeps()
    assert out["main"]["slots"] == 1 and not out["main"]["ask"]
    assert out["shared"]["slots"] == 3 and not out["shared"]["ask"]
    hub.week_reset = timedelta(hours=11)
    out = sweeps()
    assert out["shared"]["ask"] and out["shared"]["kind"] == "weekly" and not out["main"]["ask"]
    hub.live = {"shared"}
    assert not sweeps()["shared"]["ask"]
    hub.live, hub.week = set(), {"shared": 10}
    assert "shared" not in sweeps()
    assert not (hub.state / "autopilot").exists()


def test_the_sweep_log_counts_tokens_and_landed_items(hub, sweeps, monkeypatch):
    now = datetime.now(UTC)
    hub.accts, hub.week_reset = [MAIN], timedelta(hours=5)
    sweeps("--log")
    keep, log = hub.state / "autopilot/sweeps-open.json", hub.state / "autopilot/sweeps.jsonl"
    going = json.loads(keep.read_text())
    assert len(going) == 1 and going[0]["account"] == "main" and not log.exists()
    sweeps("--log")
    assert len(json.loads(keep.read_text())) == 1
    going[0].update({"from": (now - timedelta(hours=9)).isoformat(), "until": (now - timedelta(hours=3)).isoformat()})
    keep.write_text(json.dumps(going))
    at = [(now - timedelta(hours=h)).isoformat() for h in (8, 7, 10)]
    ledger_rows(hub, *({"run_id": f"r{i}", "account": "main", "by": "auto", "started_at": t, "logics_ref": f"item_00{i}"}
                       for i, t in enumerate(at)))
    monkeypatch.setattr(hub.cr, "finished_rows", lambda since, ttl=8: {
        f"r{i}": {"run_id": f"r{i}", "ended_at": at[i], "cost_usd": 1.5, "usage": {"total_tokens": 100}} for i in range(3)})
    (hub.state / "autopilot/landings.jsonl").write_text("".join(
        json.dumps({"run_id": r, "state": s}) + "\n" for r, s in (("r0", "landed"), ("r1", "failed"), ("r2", "landed"))))
    hub.week_reset = timedelta(days=6)
    hub.running = [{"run_id": "r1", "session": "main"}]
    sweeps("--log")
    assert not log.exists()  # one of its runs still goes
    hub.running = []
    sweeps("--log")
    sweeps("--log")
    lines = [json.loads(x) for x in log.read_text().splitlines()]
    assert len(lines) == 1 and json.loads(keep.read_text()) == []
    assert (lines[0]["runs"], lines[0]["tokens"], lines[0]["usd"], lines[0]["landed"]) == (2, 200, 3.0, ["item_000"])
    assert lines[0]["items_landed"] == 1
