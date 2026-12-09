"""crow-sweep (item_385): the no-model supervisor sweep. Fixtures stand in for cdx and crow-core:
no test reaches a live session."""
import importlib.machinery
import importlib.util
import json
import sys
import time
from datetime import datetime, timedelta

import pytest

from conftest import BIN, run

sys.path.insert(0, str(BIN))


def _load():
    loader = importlib.machinery.SourceFileLoader("crow_sweep", str(BIN / "crow-sweep"))
    spec = importlib.util.spec_from_loader("crow_sweep", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


sweep = _load()
NOW = time.time()


def _iso(seconds_ago):
    return datetime.fromtimestamp(NOW - seconds_ago).astimezone().isoformat(timespec="seconds")


# ---------- AC1: hours and schedule ----------

def test_hours_follow_the_hub_feed_format_and_give_a_30_minute_calendar():
    h = sweep.parse_hours("mon-fri 09:00-19:00")
    assert h == ({0, 1, 2, 3, 4}, 540, 1140)
    assert sweep.parse_hours("") == h and sweep.parse_hours("09:00-19:00") == h
    assert sweep.is_open(h, datetime(2026, 12, 9, 9, 0)) and not sweep.is_open(h, datetime(2026, 12, 9, 19, 0))
    assert not sweep.is_open(h, datetime(2026, 12, 12, 12, 0))  # a Saturday
    assert sweep.calendar(h) == "Mon..Fri *-*-* 09..18:00/30"
    assert sweep.calendar(sweep.parse_hours("all 08:00-09:00")) == "Mon..Sun *-*-* 08:00/30"
    assert sweep.calendar(sweep.parse_hours("sat-mon 10:00-12:30")) == "Mon,Sat..Sun *-*-* 10..12:00/30"
    for bad in ("mon-fri", "xyz 09:00-10:00", "mon 10:00-09:00"):
        with pytest.raises(ValueError):
            sweep.parse_hours(bad)
    assert sweep.hours_spec(env={"CROW_HUB_HOURS": "sat 10:00-11:00"}) == "sat 10:00-11:00"


def _fixtures(tmp_path, runs=(), inbox=()):
    d = tmp_path / "fx"
    d.mkdir(exist_ok=True)
    (d / "runs.json").write_text(json.dumps({"runs": list(runs)}))
    (d / "inbox.json").write_text(json.dumps(list(inbox)))
    return d


def _closed_now():
    return sweep.DAY_NAMES[(datetime.now().weekday() + 1) % 7] + " 00:00-24:00"


def test_run_outside_work_hours_skips_and_writes_nothing(hub, tmp_path):
    fx = _fixtures(tmp_path, runs=[{"run_id": "deadbeef0001", "status": "running", "pid": 999999999}])
    r = run(hub, "crow-sweep", "run", env={"CROW_HUB_HOURS": _closed_now(), "CROW_SWEEP_FIXTURES": str(fx)})
    assert r.returncode == 0 and r.stdout.strip() == "skipped: outside work hours"
    assert not (hub[0] / "local" / "state" / "sweep-findings.jsonl").exists()


# ---------- AC2: one finding per case ----------

def test_killed_and_stalled_runs_give_one_finding_each():
    rows = [
        {"run_id": "aaaa1111bbbb", "status": "running", "pid": 41, "project": "cr-0w", "label": "item_1"},
        {"run_id": "cccc2222dddd", "status": "running", "pid": 42, "stalled": True, "stall_reason": "no output for 20m"},
        {"run_id": "eeee3333ffff", "status": "running", "pid": 43},
        {"run_id": "9999", "status": "done", "pid": 41},
    ]
    out = sweep.run_findings(rows, alive=lambda pid: pid != 41)
    assert [(f["kind"], f["key"]) for f in out] == [("dead", "dead:aaaa1111bbbb"), ("stalled", "stalled:cccc2222dddd")]
    assert "cr-0w: item_1" in out[0]["text"] and "no output for 20m" in out[1]["text"]


def test_green_unmerged_and_red_own_mrs_give_one_finding_each():
    base = {"role": "AUTHOR", "project": "web", "repo": "o/web", "draft": False, "threads_open": 0, "head": "abc"}
    rows = [
        {**base, "ref": "#1", "title": "green", "pipeline": "passed", "updated": _iso(30 * 3600), "scope": "personal"},
        {**base, "ref": "#2", "title": "fresh", "pipeline": "passed", "updated": _iso(3600)},
        {**base, "ref": "#3", "title": "red", "pipeline": "failed", "updated": _iso(60)},
        {**base, "ref": "#4", "title": "talk", "pipeline": "passed", "threads_open": 2, "updated": _iso(90000)},
        {**base, "ref": "#5", "title": "draft", "pipeline": "failed", "draft": True},
        {**base, "ref": "#6", "title": "review", "pipeline": "failed", "role": "REVIEWER"},
    ]
    out = sweep.mr_findings(rows, NOW)
    assert [(f["kind"], f["key"]) for f in out] == [("green-unmerged", "green:o/web#1:abc"), ("red", "red:o/web#3:abc")]
    assert "Merge it (personal repo)" in out[0]["text"] and "30h" in out[0]["text"]


def test_waiting_inbox_and_routine_alerts():
    items = [
        {"id": "i1", "blocking": True, "state": "open", "created": _iso(3 * 3600), "ask": "Pick a theme", "project": "nest"},
        {"id": "i2", "blocking": True, "state": "open", "created": _iso(600), "ask": "too new"},
        {"id": "i3", "blocking": False, "state": "open", "created": _iso(9 * 3600), "ask": "not blocking"},
        {"id": "i4", "blocking": True, "state": "answered", "created": _iso(9 * 3600), "ask": "done"},
    ]
    out = sweep.inbox_findings(items, NOW)
    assert [f["key"] for f in out] == ["waiting:i1"] and "3h" in out[0]["text"]
    alerts = [{"job": "brief", "status": "stale", "late_min": 75, "last": {"ended": "t1", "next_due": "2026-12-09T08:00"}},
              {"job": "mrs", "status": "failed", "late_min": None, "last": {"ended": "t2", "summary": "boom"}}]
    out = sweep.receipt_findings(alerts)
    assert [f["kind"] for f in out] == ["routine-stale", "routine-failed"] and "1h15 late" in out[0]["text"]


def test_deliver_sends_a_finding_once_while_it_lasts(tmp_path):
    f1 = {"key": "dead:a", "kind": "dead", "project": "p", "text": "one"}
    f2 = {"key": "red:b", "kind": "red", "project": "q", "text": "two"}
    assert sweep.deliver([f1], tmp_path, NOW) == [f1]
    assert sweep.deliver([f1, f2], tmp_path, NOW) == [f2]
    assert sweep.deliver([f2], tmp_path, NOW) == []
    assert sweep.deliver([f1, f2], tmp_path, NOW) == [f1]  # gone then back: reported again
    lines = [json.loads(l) for l in (tmp_path / "sweep-findings.jsonl").read_text().splitlines()]
    assert [l["key"] for l in lines] == ["dead:a", "red:b", "dead:a"]
    assert set(lines[0]) >= {"key", "project", "text", "at"}  # the hub feed's sweep line format


# ---------- AC3: a receipt per pass, silence when nothing is found ----------

def test_exec_pass_writes_one_receipt_and_nothing_when_clean(hub, tmp_path):
    state = hub[0] / "local" / "state"
    env = {"CROW_HUB_HOURS": "all 00:00-24:00", "CROW_SWEEP_FIXTURES": str(_fixtures(tmp_path))}
    r = run(hub, "crow-routine", "exec", "sweep", "--", str(BIN / "crow-sweep"), "run", env=env)
    assert r.returncode == 0, r.stderr
    recs = [json.loads(l) for l in (state / "receipts.jsonl").read_text().splitlines()]
    assert [(x["job"], x["result"], x["summary"]) for x in recs] == [("sweep", "ok", "no new finding, 0 open")]
    assert not (state / "sweep-findings.jsonl").exists()

    env["CROW_SWEEP_FIXTURES"] = str(_fixtures(tmp_path, runs=[{"run_id": "deadbeef0001", "status": "running", "pid": 999999999}]))
    run(hub, "crow-routine", "exec", "sweep", "--", str(BIN / "crow-sweep"), "run", env=env)
    run(hub, "crow-routine", "exec", "sweep", "--", str(BIN / "crow-sweep"), "run", env=env)
    recs = [json.loads(l) for l in (state / "receipts.jsonl").read_text().splitlines()]
    assert [x["summary"] for x in recs[1:]] == ["1 new finding (dead), 1 open", "no new finding, 1 open"]
    found = (state / "sweep-findings.jsonl").read_text().splitlines()
    assert len(found) == 1 and json.loads(found[0])["key"] == "dead:deadbeef0001"


def test_dry_run_lists_and_writes_nothing(hub, tmp_path):
    fx = _fixtures(tmp_path, runs=[{"run_id": "deadbeef0001", "status": "running", "pid": 999999999}])
    r = run(hub, "crow-sweep", "run", "--json", "--dry-run", "--force", env={"CROW_SWEEP_FIXTURES": str(fx)})
    assert json.loads(r.stdout)["new"] == ["dead:deadbeef0001"]
    assert not (hub[0] / "local" / "state" / "sweep.json").exists()
