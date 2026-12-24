"""crow-routine run --account: the service command runs once in its own unit with CROW_ACCOUNT set."""
import json
import os
import subprocess

from conftest import run

UNIT = ("# /u/crow-retro.service\\n[Service]\\nType=oneshot\\nEnvironment=PATH=/usr/bin:/bin\\n"
        "ExecStart=/x/bin/crow-retro run \"two words\"\\nWorkingDirectory=!/home/user\\n")


def _stubs(tmp_path, active=False):
    d = tmp_path / "stubs"
    d.mkdir()
    log = tmp_path / "calls"
    (d / "systemctl").write_text(f"""#!/bin/sh
echo "systemctl $*" >> {log}
case "$2" in
  list-unit-files) echo "crow-retro.timer enabled enabled" ;;
  is-active) exit {0 if active else 3} ;;
  cat) printf '{UNIT}' ;;
esac
""")
    (d / "systemd-run").write_text(f"#!/bin/sh\necho \"systemd-run $*\" >> {log}\n")
    for f in d.iterdir():
        f.chmod(0o755)
    return {"PATH": f"{d}:{os.environ['PATH']}"}, log


def _routine(hub, env, *args):
    r = run(hub, "crow-routine", *args, env=env)
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_run_with_account_starts_the_command_with_crow_account(hub, tmp_path):
    env, log = _stubs(tmp_path)
    assert _routine(hub, env, "run", "retro", "--account", "main") == {"ok": True, "message": "started retro on main"}
    sr = next(l for l in log.read_text().splitlines() if l.startswith("systemd-run"))
    assert "--setenv=CROW_ACCOUNT=main" in sr and "--setenv=PATH=/usr/bin:/bin" in sr
    assert "--working-directory=/home/user" in sr and sr.endswith("/x/bin/crow-retro run two words")
    assert "start" not in log.read_text()


def test_run_with_account_refuses_a_never_account_and_a_busy_routine(hub, tmp_path):
    env, log = _stubs(tmp_path)
    r = _routine(hub, env, "run", "retro", "--account", "mate")
    assert not r["ok"] and r["error"]["code"] == "account_refused"
    assert _routine(hub, env, "run", "retro", "--account", "a b")["error"]["code"] == "bad_account"
    (tmp_path / "busy").mkdir()
    env, log = _stubs(tmp_path / "busy", active=True)
    assert _routine(hub, env, "run", "retro", "--account", "main")["error"]["code"] == "busy"
    assert "systemd-run" not in log.read_text()


def test_run_without_account_keeps_systemctl_start(hub, tmp_path):
    env, log = _stubs(tmp_path)
    assert _routine(hub, env, "run", "crow-retro.timer")["ok"]
    assert "systemctl --user start --no-block crow-retro.service" in log.read_text()


# ---- item_234 / item_384: add, lock, exec retries, receipts, check ----

import importlib.machinery
import importlib.util
import time

from conftest import BIN


def _sched_stubs(tmp_path, paused=()):
    d = tmp_path / "sstubs"
    d.mkdir(exist_ok=True)
    log = tmp_path / "scalls"
    rows = "".join(f"crow-{n}.timer {'disabled' if n in paused else 'enabled'} enabled\\n" for n in ("probe", "other"))
    (d / "systemctl").write_text(f"""#!/bin/sh
echo "systemctl $*" >> {log}
case "$2" in list-unit-files) printf '{rows}' ;; esac
""")
    (d / "systemd-run").write_text(f"#!/bin/sh\necho \"systemd-run $*\" >> {log}\n")
    (d / "systemd-analyze").write_text("#!/bin/sh\nexit 0\n")
    (d / "notify-send").write_text(f"#!/bin/sh\necho \"notify $*\" >> {log}\n")
    for f in d.iterdir():
        f.chmod(0o755)
    units = tmp_path / "units"
    env = {"PATH": f"{d}:{os.environ['PATH']}", "CROW_SYSTEMD_DIR": str(units), "CROW_ROUTINE_BACKEND": "systemd"}
    return env, log, units


def _receipts(hub):
    p = hub[0] / "local" / "state" / "receipts.jsonl"
    return [json.loads(l) for l in p.read_text().splitlines()] if p.exists() else []


def test_add_writes_marked_units_and_definition(hub, tmp_path):
    env, log, units = _sched_stubs(tmp_path)
    r = _routine(hub, env, "add", "probe", "--at", "09:30", "--days", "Mon..Fri", "--retry", "30m,60m",
                 "--jitter", "5m", "--", "/bin/echo", "100%", "$HOME")
    assert r["ok"] and r["message"].startswith("added probe, next start ")
    timer, service = (units / "crow-probe.timer").read_text(), (units / "crow-probe.service").read_text()
    assert "OnCalendar=Mon..Fri *-*-* 09:30:00" in timer and "Persistent=true" in timer
    assert "RandomizedDelaySec=300s" in timer and "crow-routine rm removes it" in service
    assert "SuccessExitStatus=75" in service
    assert "crow-routine exec probe -- /bin/echo 100%% '$$HOME'" in service
    d = json.loads((hub[0] / "local" / "state" / "routines" / "probe.json").read_text())
    assert d["retry"] == [1800, 3600] and d["grace"] == 1800 + 300 and d["lock"] == "probe"
    assert "enable --now crow-probe.timer" in log.read_text()
    assert not _routine(hub, env, "add", "probe", "--every", "1m", "--at", "09:00", "--", "x")["ok"]
    assert _routine(hub, env, "add", "core", "--every", "1m", "--", "x")["error"]["code"] == "bad_name"


def test_rm_refuses_foreign_units_and_removes_its_own(hub, tmp_path):
    env, _log, units = _sched_stubs(tmp_path)
    _routine(hub, env, "add", "probe", "--every", "10m", "--", "/bin/true")
    assert "OnUnitActiveSec=600s" in (units / "crow-probe.timer").read_text()
    (units / "crow-other.timer").write_text("[Timer]\nOnCalendar=daily\n")
    assert _routine(hub, env, "rm", "other")["error"]["code"] == "not_ours"
    assert _routine(hub, env, "rm", "crow-probe.timer") == {"ok": True, "message": "removed probe"}
    assert not (units / "crow-probe.timer").exists() and (units / "crow-other.timer").exists()
    assert _receipts(hub)[-1]["summary"] == "routine removed"


def test_lock_lets_one_holder_run_and_turns_the_second_away(hub, tmp_path):
    env, _, _ = _sched_stubs(tmp_path)
    flag = tmp_path / "go"
    holder = subprocess.Popen([str(BIN / "crow-routine"), "lock", "job", "--", "sh", "-c",
                               f"touch {flag}; sleep 5"], env={**os.environ, **env, "CROW_HOME": str(hub[0])})
    try:
        for _ in range(100):
            if flag.exists():
                break
            time.sleep(0.05)
        r = run(hub, "crow-routine", "lock", "job", "--", "true", env=env)
        assert r.returncode == 75 and f"locked by {holder.pid}" in r.stderr
        r = run(hub, "crow-routine", "exec", "probe", "--", "true", env={**env})
        assert r.returncode == 0
        (hub[0] / "local" / "state" / "routines").mkdir(parents=True, exist_ok=True)
        (hub[0] / "local" / "state" / "routines" / "probe.json").write_text(json.dumps(
            {"name": "probe", "schedule": {"every": 600}, "cmd": ["true"], "retry": [], "grace": 60, "lock": "job"}))
        r = run(hub, "crow-routine", "exec", "probe", "--", "true", env=env)
        assert r.returncode == 75
        assert _receipts(hub)[-1]["result"] == "skipped" and _receipts(hub)[-1]["summary"] == f"locked by {holder.pid}"
    finally:
        holder.kill()
        holder.wait()
    assert run(hub, "crow-routine", "lock", "job", "--", "true", env=env).returncode == 0


def test_exec_writes_ok_and_skipped_receipts(hub, tmp_path):
    env, _, _ = _sched_stubs(tmp_path)
    _routine(hub, env, "add", "probe", "--every", "10m", "--", "x")
    run(hub, "crow-routine", "exec", "probe", "--", "sh", "-c", "echo working; echo 3 new items", env=env)
    run(hub, "crow-routine", "exec", "probe", "--", "sh", "-c", "echo 'skipped: nothing to do'", env=env)
    ok, sk = _receipts(hub)[-2:]
    assert (ok["result"], ok["summary"], ok["kind"], ok["attempt"]) == ("ok", "3 new items", "routine", 1)
    assert (sk["result"], sk["summary"]) == ("skipped", "nothing to do")
    assert 590 <= time.mktime(time.strptime(ok["next_due"][:19], "%Y-%m-%dT%H:%M:%S")) - time.time() <= 610


def test_exec_retries_then_reports_the_final_failure(hub, tmp_path):
    env, log, _ = _sched_stubs(tmp_path)
    _routine(hub, env, "add", "probe", "--every", "10m", "--retry", "30m,60m", "--", "x")
    fail = ["--", "sh", "-c", "echo boom; exit 3"]
    for attempt in ("1", "2", "3"):
        r = run(hub, "crow-routine", "exec", "probe", "--attempt", attempt, *fail, env=env)
        assert r.returncode == 3
    runs = [l for l in log.read_text().splitlines() if l.startswith("systemd-run")]
    assert len(runs) == 2 and "--on-active=1800" in runs[0] and "--on-active=3600" in runs[1]
    assert "exec probe --attempt 2 -- sh -c" in runs[0] and "exec probe --attempt 3 --" in runs[1]
    r1, r2, r3 = _receipts(hub)[-3:]
    assert r1["result"] == r2["result"] == r3["result"] == "fail"
    assert r1["retry_at"] and not r1.get("final") and r3["final"]
    assert r3["summary"] == "failed after 3 attempts: boom"
    assert "notify -a crow -u critical Routine failed: probe" in log.read_text()
    r = run(hub, "crow-routine", "check", env=env)
    assert r.returncode == 1 and "failed probe: failed after 3 attempts: boom" in r.stdout


def test_check_flags_a_job_past_next_due_plus_grace(hub, tmp_path):
    env, _, _ = _sched_stubs(tmp_path, paused=("probe",))
    past = lambda s: time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(time.time() - s))
    run(hub, "crow-routine", "receipt", "probe", "--result", "ok", "--next-due", past(3600), "--grace", "10m",
        env=env)
    run(hub, "crow-routine", "receipt", "other", "--result", "ok", "--next-due", "+1h", env=env)
    r = run(hub, "crow-routine", "check", env=env)
    assert r.returncode == 1
    assert r.stdout.startswith("stale probe: due ") and "1h00 late (timer paused)" in r.stdout
    assert "other" not in r.stdout
    al = json.loads(run(hub, "crow-routine", "check", "--json", env=env).stdout)
    assert [(a["job"], a["status"], a["paused"]) for a in al] == [("probe", "stale", True)]
    run(hub, "crow-routine", "receipt", "probe", "--result", "ok", "--next-due", "+10m", env=env)
    r = run(hub, "crow-routine", "check", env=env)
    assert r.returncode == 0 and r.stdout.strip() == "all jobs on time"


def test_since_filters_by_time_and_receipt_rejects_bad_results(hub, tmp_path):
    env, _, _ = _sched_stubs(tmp_path)
    p = hub[0] / "local" / "state" / "receipts.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"job": "old", "result": "ok", "ended": "2020-01-01T08:00:00+00:00"}) + "\n")
    run(hub, "crow-routine", "receipt", "new", "--result", "ok", "--summary", "fresh", env=env)
    recs = json.loads(run(hub, "crow-routine", "since", "1h", "--json", env=env).stdout)
    assert [r["job"] for r in recs] == ["new"]
    assert "old" in run(hub, "crow-routine", "since", "2019-12-31", env=env).stdout
    assert run(hub, "crow-routine", "receipt", "x", "--result", "great", env=env).returncode


def _load(name, path):
    loader = importlib.machinery.SourceFileLoader(name, str(path))
    spec = importlib.util.spec_from_loader(name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def test_wsl_task_wakes_the_machine_and_weekdays_map(monkeypatch):
    monkeypatch.syspath_prepend(str(BIN))
    cr = _load("crow_routine_mod", BIN / "crow-routine")
    xml = cr.task_xml({"name": "probe", "schedule": {"at": "09:30", "days": "Mon,Wed", "jitter": 600},
                       "cmd": ["/bin/echo", "a&b"]}, start=0)
    assert "<WakeToRun>true</WakeToRun>" in xml and "<StartWhenAvailable>true</StartWhenAvailable>" in xml
    assert "<Monday /><Wednesday />" in xml and "T09:30:00</StartBoundary><RandomDelay>PT10M" in xml
    assert "a&amp;b" in xml and "<MultipleInstancesPolicy>IgnoreNew" in xml
    assert "<Interval>PT10M</Interval>" in cr.task_xml({"name": "p", "schedule": {"every": 600}, "cmd": ["x"]})


def test_run_receipt_is_written_once_per_run(hub, monkeypatch):
    monkeypatch.syspath_prepend(str(BIN))
    monkeypatch.setenv("CROW_HOME", str(hub[0]))
    runs = _load("crow_runs_mod", BIN / "crow-runs")
    rec = {"project": "cr-0w", "label": "night-1"}
    row = {"exit_code": 0, "started_at": "2026-12-08T01:00:00+01:00", "ended_at": "2026-12-08T02:00:00+01:00"}
    runs.receipt_run("abc123", rec, row, "done")
    runs.receipt_run("abc123", rec, row, "done")
    runs.receipt_run("def456", rec, dict(row, exit_code=1), "failed")
    got = [(r["job"], r["result"], r["kind"], r["run_id"]) for r in _receipts(hub)]
    assert got == [("run:cr-0w/night-1", "ok", "run", "abc123"), ("run:cr-0w/night-1", "fail", "run", "def456")]


def test_a_paused_routine_does_not_fire_from_a_retry(hub, tmp_path):
    env, log, _ = _sched_stubs(tmp_path)
    _routine(hub, env, "add", "probe", "--every", "10m", "--retry", "30m", "--", "x")
    assert _routine(hub, env, "pause", "probe")["ok"]
    calls = log.read_text()
    assert "disable --now crow-probe.timer" in calls and "stop crow-probe-retry[0-9]*.timer" in calls
    env, log, _ = _sched_stubs(tmp_path, paused=("probe",))
    r = run(hub, "crow-routine", "exec", "probe", "--", "sh", "-c", "echo boom; exit 3", env=env)
    assert r.returncode == 3 and "systemd-run" not in log.read_text()
    last = _receipts(hub)[-1]
    assert last["final"] and "retry_at" not in last and last["summary"] == "boom (paused: no retry)"
