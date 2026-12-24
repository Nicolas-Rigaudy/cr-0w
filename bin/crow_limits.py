"""The limits that decide whether an account can take a run (item_526).

`check` lists what speaks against a start, `verdict` says what that means for who asked. No I/O in either:
crow-runs dispatch gathers the figures, tests pass them in.

  code        limit                                                          binds
  never       account policy never                                           everyone, hard
  scope       work on an account with no work rank in accounts.yaml          everyone, hard
  ask_first   an ask-first account the launch does not name                  everyone, hard
  slots       runs already going on the account (max_runs)                   soft
  window      5h window use past max_pct                                     soft
  room        5h window left once this run and the ones going are paid       soft
  reserve     the same, above the owner reserve while a live session runs    auto only
  size        under low_only_pct of the 5h window left only Low items start   auto only
  day_share   what auto work may still spend of the week today               auto; a warning on a manual Now

Reset sweep (item_528): in the last 24 hours before the weekly reset, or until a free reset of `free_resets`
expires, `sweep` opens the account down to min_room: the day share lifts, the reserve drops to
sweep_reserve_pct and there is one run slot more. The other limits stay.

A soft limit makes a launch wait. A manual Now launch starts anyway, with a warning, and the ledger keeps the
overridden codes. A hard limit refuses, --force included.

Values: `max_runs`, `max_live` and `weekend` per account, `limits:` at the top of local/accounts.yaml
(docs/accounts.example.yaml). Quota figures are percent points; dollars become points with the
dollars per point crow-item-cost learns (<state>/quota-points.json).
"""
import json
import os
import re
from datetime import datetime, timedelta
from statistics import median

DEFAULTS = {
    "max_runs": 2,            # run slots of a normal account, and of an ask-first one a launch names
    "max_live": 2,            # live sessions before a warning
    "max_pct": 75,            # 5h window use past which no run starts
    "min_room": 10,           # 5h and weekly floor of an account that sets none
    "low_only_pct": 20,       # 5h room under which auto work starts Low items only
    "owner_reserve_pct": 25,  # 5h window kept free of auto work next to a live session
    "sweep_reserve_pct": 10,  # the same during a reset sweep
    "auto_share_pct": 60,     # part of the week auto work may use
    "weekend": {"work": 0, "personal": 0.3},  # weight of a Saturday or Sunday, a weekday is 1
}
SWEEP_TIME = timedelta(hours=24)      # a reset sweep opens this long before the weekly reset
SWEEP_ASK_TIME = timedelta(hours=12)  # an ask-first account is offered this long before the end
LEARN_DAYS = 14  # days of tagged runs before the weekend weight comes from use
CAPS = {"low": 4.0, "medium": 8.0, "high": 15.0}
# Median cost of the build runs landed by 2026-12-23 (9 Low, 44 Medium, 5 High).
EXPECTED = {"low": 1.7, "medium": 2.5, "high": 4.5}
USD_PER_POINT = {"h5": 0.25, "wk": 2.4}  # until quota-points.json has a figure
SIZES = {"small": "low", "large": "high"}
HARD = ("never", "scope", "ask_first")


def number(v, low=0, high=None):
    """v when it is a plain number in range, else None."""
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and v >= low and (high is None or v <= high)
    return v if ok else None


def settings(raw=None):
    """DEFAULTS with the valid values of the `limits:` map of accounts.yaml on top."""
    raw = raw if isinstance(raw, dict) else {}
    out = {**DEFAULTS, "weekend": dict(DEFAULTS["weekend"])}
    for k in ("max_runs", "max_live"):
        if isinstance(raw.get(k), int) and number(raw[k]) is not None:
            out[k] = raw[k]
    for k in ("max_pct", "min_room", "low_only_pct", "owner_reserve_pct", "sweep_reserve_pct", "auto_share_pct"):
        if number(raw.get(k), 0, 100) is not None:
            out[k] = raw[k]
    week = raw.get("weekend")
    for k in out["weekend"]:
        if isinstance(week, dict) and number(week.get(k), 0, 1) is not None:
            out["weekend"][k] = week[k]
    return out


def slots(acct, cfg=DEFAULTS, named=False, sweep=False):
    """Run slots of an account: its max_runs, else 2. An ask-first account has 0 unless the launch names it: `max_runs: 0`
    there says the same as leaving it out, and a launch that names it gets the shared default. On a `use` account 0 is 0.
    sweep: one more while a reset sweep is on."""
    if acct.get("policy") == "never" or (acct.get("policy") == "ask-first" and not named):
        return 0
    n = acct.get("max_runs")
    if n is None or (n == 0 and acct.get("policy") == "ask-first"):
        n = cfg["max_runs"]
    return n + 1 if sweep and n else n


def pool(accts, cfg=DEFAULTS):
    """Run slots of every account together, without the ask-first ones."""
    return sum(slots(a, cfg) for a in accts)


# ---------- size and cost of an item ----------

def complexity(repo, ref):
    """low, medium or high from a backlog item's `> Complexity:` line, None when it has none."""
    m = re.match(r"item_(\d+)", ref or "")
    if not m:
        return None
    from pathlib import Path
    for f in sorted(Path(repo, "logics", "backlog").glob(f"item_{m.group(1)}_*.md")):
        try:
            head = f.read_text(encoding="utf-8")[:3000]
        except (OSError, UnicodeDecodeError):
            continue
        c = re.search(r"^> Complexity:\s*(\w+)", head, re.MULTILINE)
        size = c and SIZES.get(c.group(1).lower(), c.group(1).lower())
        if size in CAPS:
            return size
    return None


def budget(size, kind_budget=None):
    """Dollar cap of a build of that size, never over the budget of its kind. None: the kind decides."""
    if size not in CAPS:
        return None
    return min(CAPS[size], kind_budget) if kind_budget else CAPS[size]


def usd_per_point(account, state):
    """{"h5", "wk"}: dollars one quota point is worth on the account, learned by crow-item-cost.
    An account without figures takes the median of the others."""
    try:
        with open(os.path.join(state, "quota-points.json"), encoding="utf-8") as fh:
            accts = json.load(fh).get("accounts") or {}
    except (OSError, ValueError, AttributeError):
        accts = {}

    def of(row, meter):
        return number(((row or {}).get(meter) or {}).get("usd_per_point"), 0.001)
    out = {}
    for meter, fallback in USD_PER_POINT.items():
        others = [v for v in (of(r, meter) for r in accts.values()) if v]
        out[meter] = of(accts.get(account), meter) or (median(others) if others else fallback)
    return out


# ---------- the auto share of the week ----------

def weekend_weight(acct, cfg=DEFAULTS, learned=None):
    """Weight of a weekend day: the account's own `weekend`, else the learned one, else by scope.
    An account that also takes personal work keeps the personal weight."""
    own = number(acct.get("weekend"), 0, 1)
    if own is not None:
        return own
    if learned is not None:
        return learned
    scopes = acct.get("scopes") or {}
    return cfg["weekend"]["work" if scopes and "personal" not in scopes else "personal"]


def day_share(week_left, spent_today, spent_before, reset, now, weekend, cfg=DEFAULTS, floor=10):
    """Weekly points auto work may use today, today's use included.

    The auto part of the week left, times today's weight over the weights of the days left. A day the
    reset falls on counts when the reset is in its afternoon. What a day leaves goes to the next ones.
    On the last active day everything above the floor may go. A day of weight 0 gets nothing, the last ones included."""
    above = max(week_left + spent_today - floor, 0)
    left = min(max(cfg["auto_share_pct"] - spent_before, 0), above)
    reset = reset.astimezone(now.tzinfo)
    last = reset.date() if reset.hour >= 12 else reset.date() - timedelta(days=1)
    today = now.date()

    def weight(d):
        return weekend if d.weekday() >= 5 else 1
    if not weight(today):
        return 0
    later = sum(weight(today + timedelta(days=i)) for i in range(1, (last - today).days + 1))
    if not later:
        return above
    return left * weight(today) / (weight(today) + later)


def auto_spend(rows, account, points, reset, now):
    """(today, earlier this week): weekly points the account's auto runs used. rows: {account, by, started, usd};
    a run counts on the day it started."""
    start = reset - timedelta(days=7)
    today = before = 0.0
    for r in rows:
        if r.get("account") != account or r.get("by") != "auto" or not (start <= r["started"] <= now):
            continue
        cost = (r.get("usd") or 0) / points["wk"]
        if r["started"].astimezone(now.tzinfo).date() == now.date():
            today += cost
        else:
            before += cost
    return today, before


def learned_weekend(samples, rows, account, points, now):
    """Weekend weight from the owner's own use: weekly points a weekend day over a weekday, 0 to 1.
    None before LEARN_DAYS of runs that say who asked (`by`), the start of the log.
    samples: {t, a, wk} readings of the week left (limit-samples.jsonl)."""
    tagged = [r["started"] for r in rows if r.get("by")]
    if not tagged or now - min(tagged) < timedelta(days=LEARN_DAYS):
        return None
    first = max(min(tagged), now - timedelta(days=2 * LEARN_DAYS)).astimezone(now.tzinfo).date() + timedelta(days=1)
    days = owner_days(samples, rows, account, points, first, now)
    days.pop(now.date(), None)
    week = [v for d, v in days.items() if d.weekday() < 5]
    ends = [v for d, v in days.items() if d.weekday() >= 5]
    if not ends or not sum(week):
        return None
    return round(min((sum(ends) / len(ends)) / (sum(week) / len(week)), 1), 2)


def owner_days(samples, rows, account, points, first, now):
    """{day: weekly points the owner's own work used} from first to today: the drops of the week left, less the auto runs."""
    days = {first + timedelta(days=i): 0.0 for i in range((now.date() - first).days + 1)}
    prev = None
    for s in sorted((s for s in samples if s.get("a") == account and number(s.get("wk")) is not None and s.get("t")),
                    key=lambda s: s["t"]):
        day = datetime.fromtimestamp(s["t"], now.tzinfo).date()
        if prev is not None and s["wk"] < prev and day in days:
            days[day] += prev - s["wk"]
        prev = s["wk"]
    for r in rows:
        day = r["started"].astimezone(now.tzinfo).date()
        if r.get("account") == account and r.get("by") == "auto" and day in days:
            days[day] = max(days[day] - (r.get("usd") or 0) / points["wk"], 0)
    return days


# ---------- the reset sweep ----------

def moment(v):
    """An aware datetime from a yaml value or ISO text, local time without an offset. None without a time of day."""
    if isinstance(v, str) and len(v.strip()) > 10:
        try:
            v = datetime.fromisoformat(v.strip())
        except ValueError:
            return None
    if not isinstance(v, datetime):
        return None
    return v if v.tzinfo else v.astimezone()


def floor_of(acct, cfg=DEFAULTS):
    """Percent of a window that stays free on the account."""
    return cfg["min_room"] if acct.get("min_room") is None else acct["min_room"]


def owner_need(samples, rows, account, points, now):
    """Weekly points the owner's own work should still take today: the mean of last week's days of the same kind
    (weekday or weekend), less what today took."""
    days = owner_days(samples, rows, account, points, now.date() - timedelta(days=7), now)
    today = days.pop(now.date())
    same = [v for d, v in days.items() if (d.weekday() >= 5) == (now.weekday() >= 5)]
    return max(sum(same) / len(same) - today, 0)


def sweep(acct, now, need=0, cfg=DEFAULTS):
    """{kind, until, left} while a reset sweep is on, the one that ends first; else None.

    weekly: the reset is less than SWEEP_TIME away and the week left is above the floor plus need (owner_need).
    free_reset: the account has a free reset the owner can still use by hand, and room above the floor."""
    left = acct.get("remaining_week_pct")
    if left is None or acct.get("policy") == "never":
        return None
    above = left - floor_of(acct, cfg)
    week, free = moment(acct.get("reset_week_at_iso")), moment(acct.get("free_reset_until"))
    out = []
    if week and now < week <= now + SWEEP_TIME and above > need:
        out.append({"kind": "weekly", "until": week, "left": left})
    if free and now < free and above > 0:
        out.append({"kind": "free_reset", "until": free, "left": left})
    return min(out, key=lambda s: s["until"], default=None)


def sweep_share(week_left, spent_today, running, points, floor):
    """day_share during a sweep: all that is above the floor once the runs going (dollars each) are paid."""
    return max(week_left + spent_today - sum(running) / points["wk"] - floor, 0)


# ---------- the check ----------

def check(acct, *, scope=None, named=False, by="manual", running=(), live=False, expected=0.0, points=None, share=None,
          size=None, sweep=False, cfg=DEFAULTS):
    """What speaks against a run on acct: [{code, hard, reason}].

    acct: a pick_accounts row (policy, scopes, max_runs, min_room, used_5h_pct). running: expected dollars of each
    run going on it. live: an owner session runs there. expected: dollars of the new run. points: usd_per_point().
    size: Complexity of the item the run builds, None for a run without one.
    sweep: a reset sweep is on.
    share: (points auto work may use today, points it used), None when unknown. A limit whose reading is
    missing is left out."""
    name, policy = acct["name"], acct.get("policy")
    points = points or USD_PER_POINT
    out = []

    def add(code, reason):
        out.append({"code": code, "hard": code in HARD, "reason": reason})
    if policy == "never":
        add("never", f"{name} is never used (policy never)")
    if scope == "work" and acct.get("scopes") and "work" not in acct["scopes"]:
        add("scope", f"{name} is not cleared for work (no work rank in accounts.yaml)")
    if policy == "ask-first" and not named:
        add("ask_first", f"{name} is ask-first: only a launch that names it may use it (--account {name})")
    most = slots(acct, cfg, named, sweep)
    reserve = min(cfg["owner_reserve_pct"], cfg["sweep_reserve_pct"]) if sweep else cfg["owner_reserve_pct"]
    if len(running) >= most and policy != "never" and not (policy == "ask-first" and not named):
        add("slots", f"{name} has {len(running)} of {most} run slots busy")
    used = acct.get("used_5h_pct")
    if used is not None:
        if used > cfg["max_pct"]:
            add("window", f"{name} is at {used:g}% of its 5h window (max {cfg['max_pct']:g}%)")
        need = (expected + sum(running)) / points["h5"]
        left = 100 - used - need
        floor = floor_of(acct, cfg)
        what = f"{name} would keep {max(left, 0):.0f}% of its 5h window after this run and the {len(running)} going"
        if left < floor:
            add("room", f"{what} (min {floor:g}%)")
        if by == "auto" and live and left < reserve:
            add("reserve", f"{what}: {reserve:g}% is reserved for the owner's live session there")
        now_left = 100 - used - sum(running) / points["h5"]
        if by == "auto" and size and size != "low" and now_left < cfg["low_only_pct"]:
            add("size", f"{name} has {max(now_left, 0):.0f}% of its 5h window left: only Low items start under "
                        f"{cfg['low_only_pct']:g}%")
    if share is not None:
        may, spent = share
        need = expected / points["wk"]
        if spent + need > may:
            add("day_share", f"{name} has used {spent:.1f} of the {may:.1f} weekly points auto work gets today; "
                             f"this run needs about {need:.1f}")
    return out


def verdict(found, by="manual", when="next"):
    """(what to do, the findings that decide it): refuse, wait, warn or start."""
    hard = [f for f in found if f["hard"]]
    if hard:
        return "refuse", hard
    if by != "auto" and when == "now":
        return ("warn", found) if found else ("start", [])
    if by != "auto":  # the share never holds the owner back
        found = [f for f in found if f["code"] != "day_share"]
    return ("wait", found) if found else ("start", [])


def reasons(found):
    return "; ".join(f["reason"] for f in found)
