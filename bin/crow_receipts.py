"""Run receipts: one JSONL line per run of a routine, watcher or dispatched run (item_384).

A receipt: job, kind, started, ended, result (ok | fail | skipped), summary, next_due, grace (seconds).
`stale()` is the no-model check: a job whose last receipt has a next_due older than now minus its grace.
"""
import json, os, time
from datetime import datetime, timezone

import crow_lib

RESULTS = ("ok", "fail", "skipped")
DEFAULT_GRACE = 30 * 60


def path(home=None):
    return crow_lib.machine_dir(home) / "receipts.jsonl"


def iso(ts):
    """Local ISO time with offset, second precision; None stays None."""
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, timezone.utc).astimezone().isoformat(timespec="seconds")


def epoch(value):
    """Epoch seconds of an ISO time or a relative age (30m, 2h, 7d, today); None for empty."""
    if not value:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    v = str(value).strip()
    if v == "today":
        return datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    units = {"s": 1, "m": 60, "h": 3600, "d": 86400}
    if v[:-1].isdigit() and v[-1] in units:
        return time.time() - int(v[:-1]) * units[v[-1]]
    d = datetime.fromisoformat(v)
    if d.tzinfo is None:
        d = d.astimezone()
    return d.timestamp()


def write(job, result, summary="", started=None, ended=None, next_due=None, kind="routine", home=None, **extra):
    """Append one receipt and return it."""
    if result not in RESULTS:
        raise ValueError(f"result must be one of {', '.join(RESULTS)}")
    ended = time.time() if ended is None else ended
    rec = {"job": job, "kind": kind, "started": iso(started if started is not None else ended), "ended": iso(ended),
           "result": result, "summary": " ".join(str(summary).split())[:300], "next_due": iso(next_due)}
    rec.update({k: v for k, v in extra.items() if v is not None})
    p = path(home)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def read(home=None):
    try:
        with open(path(home), encoding="utf-8") as fh:
            lines = fh.readlines()
    except FileNotFoundError:
        return []
    out = []
    for line in lines:
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


def since(when, home=None):
    t = epoch(when)
    return [r for r in read(home) if t is None or (epoch(r.get("ended")) or 0) >= t]


def last(home=None):
    """Last receipt per job, in job order."""
    out = {}
    for r in read(home):
        out[r.get("job", "")] = r
    return dict(sorted(out.items()))


def has(job, key, value, home=None):
    return any(r.get("job") == job and r.get(key) == value for r in read(home))


def status(rec, now=None):
    """stale | failed | ok for a job's last receipt."""
    now = time.time() if now is None else now
    due = epoch(rec.get("next_due"))
    if due is not None and now > due + float(rec.get("grace") or DEFAULT_GRACE):
        return "stale"
    if rec.get("result") == "fail" and rec.get("final"):
        return "failed"
    return "ok"


def alerts(home=None, now=None):
    """Jobs to flag: past next_due plus grace (stale), or failed after their last retry."""
    out = []
    for job, rec in last(home).items():
        st = status(rec, now)
        if st != "ok":
            due = epoch(rec.get("next_due"))
            late = int(((now or time.time()) - due) // 60) if st == "stale" else None
            out.append({"job": job, "status": st, "late_min": late, "last": rec})
    return out


def fmt_age(minutes):
    if minutes is None:
        return ""
    return f"{minutes // 60}h{minutes % 60:02d}" if minutes >= 60 else f"{minutes}m"

