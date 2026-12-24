"""Limits of an account (item_526): each one refuses a start and names its reason."""
import json
import sys
from datetime import UTC, datetime, timedelta

import pytest
import yaml
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_limits as L

POINTS = {"h5": 0.25, "wk": 2.5}
TUE = datetime(2026, 12, 15, 9, 0, tzinfo=UTC)
RESET = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)  # the Monday after


def acct(name="main", **kw):
    return {"name": name, "policy": "use", "used_5h_pct": 10, "scopes": {"work": 1, "personal": 1}, **kw}


def codes(found):
    return [f["code"] for f in found]


def one(found, code):
    return next(f["reason"] for f in found if f["code"] == code)


@pytest.mark.parametrize("account, kw, code, says", [
    (acct(policy="never"), {}, "never", "main is never used"),
    (acct(scopes={"personal": 1}), {"scope": "work"}, "scope", "main is not cleared for work"),
    (acct("shared", policy="ask-first"), {}, "ask_first", "shared is ask-first"),
    (acct(), {"running": [0, 0]}, "slots", "main has 2 of 2 run slots busy"),
    (acct(max_runs=1), {"running": [0]}, "slots", "main has 1 of 1 run slots busy"),
    (acct(used_5h_pct=76), {}, "window", "main is at 76% of its 5h window (max 75%)"),
    (acct(used_5h_pct=70), {"expected": 2.5, "running": [2.5]}, "room", "main would keep 10%"),
    (acct(used_5h_pct=70), {"expected": 2.5, "by": "auto", "live": True}, "reserve", "25% is reserved for the owner"),
    (acct(), {"expected": 2.5, "by": "auto", "share": (13.8, 13)}, "day_share", "13.0 of the 13.8 weekly points"),
])
def test_each_limit_refuses_with_its_reason(account, kw, code, says):
    if code == "room":
        account["min_room"] = 15
    found = L.check(account, points=POINTS, **kw)
    assert says in one(found, code)
    assert L.verdict(found, kw.get("by", "manual"), "next")[0] == ("refuse" if code in L.HARD else "wait")


def test_a_free_account_starts():
    assert L.verdict(L.check(acct(), scope="work", points=POINTS, expected=2.5)) == ("start", [])


@pytest.mark.parametrize("account, kw, does", [
    (acct(), {"running": [0, 0]}, "warn"),
    (acct(used_5h_pct=90), {}, "warn"),
    (acct(), {"expected": 2.5, "share": (1, 1)}, "warn"),
    (acct(policy="never"), {}, "refuse"),
    (acct(scopes={"personal": 1}), {"scope": "work"}, "refuse"),
    (acct(policy="ask-first"), {}, "refuse"),
])
def test_manual_now_is_warned_by_soft_limits_and_refused_by_hard_ones(account, kw, does):
    assert L.verdict(L.check(account, points=POINTS, **kw), "manual", "now")[0] == does


def test_auto_never_overrides_a_soft_limit():
    found = L.check(acct(), running=[0, 0], by="auto")
    assert L.verdict(found, "auto", "now")[0] == "wait"


def test_the_reserve_and_the_day_share_never_hold_a_manual_launch():
    found = L.check(acct(used_5h_pct=70), live=True, expected=1, points=POINTS, share=(1, 1))
    assert codes(found) == ["day_share"]
    assert L.verdict(found, "manual", "next") == ("start", [])


def test_an_ask_first_account_runs_only_when_named():
    shared = acct("shared", policy="ask-first", max_runs=0)
    assert L.slots(shared) == 0
    assert L.slots(shared, named=True) == 2
    assert codes(L.check(shared, by="auto")) == ["ask_first"]
    assert L.check(shared, named=True) == []


def test_zero_run_slots_mean_what_the_example_says():
    """`max_runs: 0`: 0 unless named on the ask-first account of the example, no run at all on a `use` one."""
    example = yaml.safe_load((BIN.parent / "docs/accounts.example.yaml").read_text())
    (shared,) = [a for a in example["accounts"] if a["policy"] == "ask-first"]
    assert shared["max_runs"] == 0
    cfg = L.settings(example["limits"])
    assert (L.slots(shared, cfg), L.slots(shared, cfg, named=True)) == (0, cfg["max_runs"])
    assert L.slots(acct(max_runs=0), cfg, named=True) == 0
    assert codes(L.check(acct(max_runs=0), named=True)) == ["slots"]


def test_pool_counts_every_account_but_ask_first():
    assert L.pool([acct(), acct("b", max_runs=3), acct("shared", policy="ask-first"), acct("x", policy="never")]) == 5


def test_missing_quota_leaves_its_limits_out():
    assert L.check(acct(used_5h_pct=None), expected=9, live=True, by="auto") == []


# ---------- day share ----------

def share(week_left=65, spent_today=0, spent_before=5, now=TUE, weekend=0, **kw):
    return L.day_share(week_left, spent_today, spent_before, RESET, now, weekend, **kw)


def test_day_share_of_the_note():
    assert share() == pytest.approx(55 / 4)  # Tuesday, 55% left for auto, no weekend, Monday morning reset


def test_day_share_is_held_by_what_the_week_has_left():
    assert share(week_left=30) == pytest.approx(20 / 4)


def test_unused_share_goes_to_the_next_days():
    assert share(now=TUE + timedelta(days=1)) == pytest.approx(55 / 3)


def test_todays_spend_does_not_shrink_todays_share():
    assert share(week_left=60, spent_today=5) == pytest.approx(share())


def test_a_weekend_day_has_its_weight():
    assert share(weekend=0.3) == pytest.approx(55 / 4.6)
    assert share(now=TUE + timedelta(days=4), weekend=0.3) == pytest.approx(55 / 2)
    for day in (4, 5):  # Saturday and Sunday before the Monday reset: nothing comes later, weight 0 still gives nothing
        assert share(now=TUE + timedelta(days=day), weekend=0) == 0
    assert share(week_left=50, spent_before=5, now=TUE + timedelta(days=5), weekend=0.3) == 40  # the last active day


def test_the_last_active_day_may_spend_all_above_the_floor():
    assert share(week_left=80, spent_before=50, now=TUE + timedelta(days=3)) == 70


def test_an_afternoon_reset_counts_its_day():
    late = RESET.replace(hour=15)
    assert L.day_share(65, 0, 5, late, TUE, 0) == pytest.approx(55 / 5)


def test_auto_spend_splits_today_and_counts_the_start_day():
    rows = [{"account": "main", "by": "auto", "started": TUE - timedelta(hours=1), "usd": 5},
            {"account": "main", "by": "auto", "started": TUE - timedelta(hours=11), "usd": 2.5},
            {"account": "main", "by": "manual", "started": TUE, "usd": 50},
            {"account": "b", "by": "auto", "started": TUE, "usd": 50},
            {"account": "main", "by": "auto", "started": TUE - timedelta(days=9), "usd": 50}]
    assert L.auto_spend(rows, "main", POINTS, RESET, TUE) == (2, 1)


def test_weekend_weight_by_scope_then_learned_then_own():
    assert L.weekend_weight(acct()) == 0.3
    assert L.weekend_weight(acct(scopes={"work": 1})) == 0
    assert L.weekend_weight(acct(), learned=0.6) == 0.6
    assert L.weekend_weight(acct(weekend=1), learned=0.6) == 1


def test_weekend_weight_is_learned_after_two_weeks_without_auto_use():
    start = datetime(2026, 11, 30, 12, tzinfo=UTC)  # a Monday
    samples, left = [], 1000.0
    for d in range(21):
        day = start + timedelta(days=d)
        samples.append({"t": day.timestamp(), "a": "main", "wk": left})
        left -= 5 if day.weekday() >= 5 else 10
        samples.append({"t": (day + timedelta(hours=6)).timestamp(), "a": "main", "wk": left})
    rows = [{"account": "main", "by": "manual", "started": start, "usd": 1}]
    assert L.learned_weekend(samples, rows, "main", POINTS, start + timedelta(days=10)) is None
    now = start + timedelta(days=21)
    assert L.learned_weekend(samples, rows, "main", POINTS, now) == 0.5
    sat = start + timedelta(days=5)
    auto = [{"account": "main", "by": "auto", "started": sat + timedelta(days=7 * i), "usd": 12.5} for i in range(3)]
    assert L.learned_weekend(samples, rows + auto, "main", POINTS, now) == 0.25


# ---------- size, cost, settings ----------

def test_complexity_budget_and_points(tmp_path):
    d = tmp_path / "logics" / "backlog"
    d.mkdir(parents=True)
    for n, c in ((1, "Medium"), (2, "small"), (3, "Large"), (4, "odd")):
        (d / f"item_00{n}_x.md").write_text(f"## item_00{n}_x - X\n> Complexity: {c}\n")
    size = [L.complexity(tmp_path, f"item_00{n}_x") for n in range(1, 6)]
    assert size == ["medium", "low", "high", None, None]
    assert [L.budget(s) for s in size] == [8, 4, 15, None, None]
    assert L.budget("high", 10) == 10
    assert L.usd_per_point("main", tmp_path) == L.USD_PER_POINT
    (tmp_path / "quota-points.json").write_text(json.dumps({"accounts": {
        "main": {"h5": {"usd_per_point": 0.3}}, "b": {"h5": {"usd_per_point": 0.2}, "wk": {"usd_per_point": 2}}}}))
    assert L.usd_per_point("main", tmp_path) == {"h5": 0.3, "wk": 2}
    assert L.usd_per_point("new", tmp_path) == {"h5": 0.25, "wk": 2}


def test_settings_keep_the_default_of_a_bad_value():
    got = L.settings({"max_runs": "3", "auto_share_pct": 50, "weekend": {"work": 2, "personal": 0.5}})
    assert (got["max_runs"], got["auto_share_pct"], got["weekend"]) == (2, 50, {"work": 0, "personal": 0.5})
    assert L.settings(None) == L.DEFAULTS


def test_under_a_fifth_of_the_window_only_low_items_start():  # item_527
    def size(s, **kw):
        kw = {"used_5h_pct": 75, "min_room": 0, **kw}
        return codes(L.check(acct(**kw), size=s, by="auto", running=[2.5], points=POINTS))
    assert "size" in size("medium") and "size" in size("high")
    assert "size" not in size("low") and "size" not in size(None) and "size" not in size("medium", used_5h_pct=20)
    assert "size" not in codes(L.check(acct(used_5h_pct=75), size="high", running=[2.5], points=POINTS))  # a manual launch


# ---------- reset sweep (item_528) ----------

def sweeping(now, need=0, left=60, **kw):
    return L.sweep(acct(remaining_week_pct=left, reset_week_at_iso=RESET.isoformat(), **kw), now, need)


def test_the_sweep_starts_and_ends_with_the_window():
    """AC1"""
    minute = timedelta(minutes=1)
    assert sweeping(RESET - L.SWEEP_TIME - minute) is None
    assert sweeping(RESET - L.SWEEP_TIME) == {"kind": "weekly", "until": RESET, "left": 60}
    assert sweeping(RESET - minute)
    assert sweeping(RESET) is None
    assert sweeping(RESET - minute, left=10) is None          # nothing above min_room
    assert sweeping(RESET - minute, need=50) is None          # the owner needs it today
    assert sweeping(RESET - minute, policy="never") is None


def test_a_free_reset_sweeps_until_its_time():
    end = RESET - timedelta(days=2)
    free = {"free_reset_until": end.isoformat()}
    assert sweeping(TUE) is None
    assert sweeping(TUE, need=99, **free)["until"] == end
    assert sweeping(end, **free) is None
    assert sweeping(TUE, left=10, **free) is None
    late = {"free_reset_until": (RESET + timedelta(days=2)).isoformat()}
    assert [sweeping(t, **late)["kind"] for t in (TUE, RESET - timedelta(hours=1), RESET)] == ["free_reset", "weekly", "free_reset"]


def test_the_sweep_share_goes_down_to_the_floor():
    assert L.sweep_share(40, 5, [2.5], POINTS, 10) == 34  # 40 left + 5 used today - 1 for the run going - 10
    assert L.sweep_share(8, 0, [], POINTS, 10) == 0


def test_a_sweep_adds_a_slot_but_opens_no_closed_account():
    assert (L.slots(acct()), L.slots(acct(), sweep=True)) == (2, 3)
    assert L.slots(acct(max_runs=0), sweep=True) == 0
    shared = acct("shared", policy="ask-first", max_runs=0)
    assert (L.slots(shared, sweep=True), L.slots(shared, named=True, sweep=True)) == (0, 3)
    assert "ask_first" in codes(L.check(shared, sweep=True))


def test_the_owner_need_is_a_usual_day_less_today():
    def at(days, wk):
        return {"t": (TUE - timedelta(days=days)).timestamp(), "a": "main", "wk": wk}
    samples = [at(1.2, 90), at(1, 80), at(0.1, 78)]  # 10 points on Monday, 2 today
    assert L.owner_need(samples, [], "main", POINTS, TUE) == 0
    samples = [at(1.2, 90), at(1, 60), at(0.1, 58)]  # 30 over 5 weekdays, 2 today
    assert L.owner_need(samples, [], "main", POINTS, TUE) == 4


@pytest.mark.parametrize("raw, ok", [
    ("2026-12-27T09:00:00+01:00", True), (datetime(2026, 12, 27, 9), True), ("2026-12-27 09:00", True),
    ("2026-12-27", False), (datetime(2026, 12, 27).date(), False), ("soon, I think", False), (None, False), (5, False)])
def test_a_free_reset_needs_a_date_and_a_time(raw, ok):
    got = L.moment(raw)
    assert (got is not None) is ok and (not ok or got.tzinfo)
