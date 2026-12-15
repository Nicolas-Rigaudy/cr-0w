"""Account picks trust only fresh quota (item_342): stale readings are refreshed or skipped with the reason,
auth_locked is reported, and displays carry freshness next to each figure."""
import importlib.machinery
import importlib.util
import sys
from datetime import UTC, datetime, timedelta

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
ACCTS = [{"name": "main", "policy": "use"}, {"name": "spare", "policy": "use"}]


def row(name, left=80, fresh=True, reason=None, **extra):
    r = {"session_name": name, "enabled": True, "auth_status": "authenticated", "remaining_5h_pct": left,
         "remaining_week_pct": left, "reset_5h_at": "Dec 9 15:00", "quota_fresh": fresh, **extra}
    if reason:
        r["quota_reason"] = reason
    return r


def test_freshness_states_from_cdx_fields():
    assert crow_lib.quota_freshness(row("a")) == ("fresh", None)
    assert crow_lib.quota_freshness(row("a", fresh=False, reason="5h measurement is 12 min old")) == \
        ("stale", "5h measurement is 12 min old")
    locked = row("a", fresh=False, reason="5h window unavailable",
                 quota_windows={"5h": {"availability": "unavailable", "reason": "auth_locked"}})
    assert crow_lib.quota_freshness(locked)[0] == "auth_locked"
    assert crow_lib.quota_freshness(row("a", fresh=False, reason="5h measurement is 20 min old", active=True))[0] == "auth_locked"
    assert crow_lib.quota_freshness(row("a", fresh=None)) == ("unknown", "no quota windows")
    assert crow_lib.quota_freshness(row("a", left=None, fresh=False, reason="Quota unavailable")) == ("unknown", "Quota unavailable")
    assert crow_lib.quota_freshness(None) == ("unknown", "unknown to cdx")


def test_old_cdx_falls_back_to_reading_age_against_the_limit():
    old = {"session_name": "a", "remaining_5h_pct": 50, "updated_at": (NOW - timedelta(minutes=15)).isoformat()}
    assert crow_lib.quota_freshness(old, NOW, 600) == ("stale", "reading is 15 min old")
    assert crow_lib.quota_freshness(old, NOW, 1200) == ("fresh", None)
    assert crow_lib.quota_freshness({"session_name": "a", "remaining_5h_pct": 50}, NOW)[0] == "unknown"


def pick(rows):
    st = crow_lib.pick_accounts(ACCTS, rows, None, NOW)
    return crow_lib.launch_pick(st, set(), "main")


def test_stale_top_account_is_skipped_with_its_reason():
    """AC1: the top-ranked account's reading is stale and could not be refreshed: skipped, reason given."""
    rows = {"main": row("main", 90, fresh=False, reason="5h measurement is 12 min old"), "spare": row("spare", 40)}
    p = pick(rows)
    assert p["account"] == "spare"
    assert {"name": "main", "why": "quota stale: 5h measurement is 12 min old"} in p["skipped"]
    assert p["quota_note"] is None


def test_stale_top_account_is_refreshed_before_the_pick():
    """AC1: refresh_stale re-measures it (cdx status --fresh); a fresh result is picked and says so."""
    rows = {"main": row("main", 90, fresh=False, reason="5h measurement is 12 min old"), "spare": row("spare", 40)}
    calls = []

    def fetch(mode):
        calls.append(mode)
        return {"main": row("main", 85), "spare": row("spare", 40)}, 600
    rows, _limit = crow_lib.refresh_stale(rows, ["main", "spare"], fetch=fetch)
    assert calls == ["fresh"] and rows["main"]["crow_refreshed"] and "crow_refreshed" not in rows["spare"]
    p = pick(rows)
    assert (p["account"], p["room"], p["quota_note"]) == ("main", 85, "quota refreshed before the pick")


def test_fresh_and_auth_locked_rows_are_not_refreshed():
    locked = row("main", 90, fresh=False, reason="5h measurement is 30 min old", active=True)
    rows = {"main": locked, "spare": row("spare", 40)}

    def fetch(mode):
        raise AssertionError("no refresh expected")
    assert crow_lib.refresh_stale(rows, ["main", "spare"], fetch=fetch)[0] is rows


def test_auth_locked_stays_pickable_and_the_pick_says_so():
    """AC3: a pick on an old reading never goes unsaid."""
    rows = {"main": row("main", 90, fresh=False, reason="5h measurement is 30 min old", active=True)}
    p = pick(rows)
    assert p["account"] == "main"
    assert p["quota_note"] == "quota auth_locked: 5h measurement is 30 min old, a live session holds the account"


def test_rows_without_freshness_fields_pick_as_before():
    rows = {"main": {"session_name": "main", "enabled": True, "remaining_5h_pct": 70, "remaining_week_pct": 70}}
    p = pick(rows)
    assert (p["account"], p["quota_note"]) == ("main", None)


def load_usage():
    loader = importlib.machinery.SourceFileLoader("crow_usage_fresh", str(BIN / "crow-usage"))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def test_usage_limits_carry_freshness_and_the_line_shows_it():
    """AC2: crow usage shows the state and reason next to the figures."""
    usage = load_usage()
    lims = usage.limit_rows([dict(row("main", 60, fresh=False, reason="5h measurement is 12 min old"), provider="claude"),
                             dict(row("spare", 40), provider="claude")], None)
    assert [(l["freshness"], l["freshness_reason"]) for l in lims] == \
        [("stale", "5h measurement is 12 min old"), ("fresh", None)]
    assert usage.limit_line(lims[0]).endswith("[stale: 5h measurement is 12 min old]")
    assert "[" not in usage.limit_line(lims[1])
