"""The Desk feed keeps runs of the last 24h across midnight; day totals stay on the calendar day (item_459)."""
import importlib.machinery
import importlib.util
import os
from datetime import datetime, timedelta

import pytest

from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_window", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_window", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)


def iso(dt):
    return dt.astimezone().isoformat(timespec="seconds")


def test_window_reads_the_end_then_the_start():
    now = datetime.now().astimezone()
    ended = now - timedelta(minutes=25)
    started = now - timedelta(hours=30)
    assert abs(cr.in_window({"ended_at": iso(ended)}, {"started_at": iso(started)}) - ended.timestamp()) < 1
    assert abs(cr.in_window(None, {"started_at": iso(started)}) - started.timestamp()) < 1
    assert cr.in_window(None, {}) == 0


def test_run_started_yesterday_and_ended_after_midnight_stays_in_window():
    # AC0: at 00:15 a run that ended at 23:50 is 25 min old, well inside 24h.
    now = datetime.now().astimezone()
    r = {"ended_at": iso(now - timedelta(minutes=25))}
    rec = {"started_at": iso(now - timedelta(hours=2))}
    assert cr.in_window(r, rec) >= now.timestamp() - cr.FEED_WINDOW_S


def test_day_cost_counts_only_runs_that_ended_today():
    now = datetime.now().astimezone()
    rows = [{"cost_usd": 1.0, "ended_at": iso(now)}, {"cost_usd": 5.0, "ended_at": iso(now - timedelta(days=2))},
            {"cost_usd": None, "ended_at": iso(now)}]
    assert cr.day_cost(rows) == 1.0
    assert cr.day_cost(rows[1:]) is None


def test_collect_today_asks_cdx_for_a_rolling_window(monkeypatch):
    seen = []

    def stop(since, ttl=8):
        seen.append(since)
        raise RuntimeError("stop")
    monkeypatch.setattr(cr, "finished", stop)
    with pytest.raises(RuntimeError):
        cr.collect("today")
    with pytest.raises(RuntimeError):
        cr.collect("7d")
    assert seen == ["24h", "7d"]
