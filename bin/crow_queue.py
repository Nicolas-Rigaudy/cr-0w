"""The queue: one file, <state>/queue/queue.json, for all work that waits to start (item_525).

    {"version": 1, "entries": [entry, ...]}

Every entry has `id`, `type`, `by` (manual: the owner's word, auto: core's own picks), `when` (now, next,
tonight, daily) and may have `not_before` (RFC 3339). `type` says what starts it:

  start   project + ref or prompt. The crow-core tick hands it to crow-runs dispatch once not_before has
          passed. A daily entry is a rule: it stays and its not_before moves to the next day.
  launch  argv + cwd of a launch refused for want of room. `crow-children drain` re-runs it each tick.
  job     an AFK job file. Nothing starts it by itself: the AFK orchestrator does, in this order.

An entry with `failed` (a time) could not start for good: `last_error` says why, nothing starts it until
`crow queue retry`. A daily one tries again on its next day.

Order: `now` first, then manual, then auto, each in file order.

crow-core reads and writes the same file (tools/crow-core/internal/queue). Both sides hold a flock on
queue.lock around each read-change-write, and a change to the entry fields goes in both.

migrate() and rollback() are the only code that knows the three files this one replaced.
"""
import contextlib
import fcntl
import json
import os
import re
import secrets
import shutil
from datetime import datetime, timedelta
from pathlib import Path

import crow_lib

BY = ("manual", "auto")
WHEN = ("now", "next", "tonight", "daily")
WINDOW = ("23:00", "07:00")  # AFK window when local/schedule.json names none
CLOCK = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
REF = re.compile(r"[a-z]+_\d+")
JOB = re.compile(r"(queued/)?job-[A-Za-z0-9._-]+\.md")


def state_dir(state=None):
    return Path(state) if state else crow_lib.machine_dir()


def path(state=None):
    return state_dir(state) / "queue" / "queue.json"


def load(p):
    """The entries of p; [] when absent. A broken file raises: writing over it would drop the queue."""
    try:
        doc = json.loads(Path(p).read_text())
    except FileNotFoundError:
        return []
    if not isinstance(doc, dict) or not isinstance(doc.get("entries"), list):
        raise ValueError(f"{p}: not a queue file")  # noqa: TRY004  callers catch ValueError
    return doc["entries"]


def _replace(p, doc):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    tmp.replace(p)


@contextlib.contextmanager
def locked(state=None):
    """The entries under the lock, written back when changed."""
    p = path(state)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p.with_suffix(".lock"), "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        items = load(p)
        before = json.dumps(items)
        yield items
        if json.dumps(items) != before:
            _replace(p, {"version": 1, "entries": items})


def rank(e):
    """now first, then manual, then auto."""
    if e.get("when") == "now":
        return 0
    return 2 if e.get("by") == "auto" else 1


def entries(type=None, state=None):
    """The entries in start order, of one type when given."""
    with locked(state) as items:
        return sorted((e for e in items if type in (None, e.get("type"))), key=rank)


def drop(entry_id, state=None):
    """Remove an entry; returns it, or None when unknown."""
    with locked(state) as items:
        for i, e in enumerate(items):
            if e.get("id") == entry_id:
                return items.pop(i)
    return None


def launch_name(e):
    """The run label of a queued `crow-runs dispatch <project> <label>`, else ''."""
    argv = e.get("argv") or []
    i = argv.index("dispatch") if "dispatch" in argv else len(argv)
    return argv[i + 2] if i + 2 < len(argv) and not argv[i + 2].startswith("-") else ""


def fail(entry_id, cause, state=None):
    """Mark an entry failed for good; it stays listed until retry() or drop()."""
    with locked(state) as items:
        for e in items:
            if e.get("id") == entry_id:
                e["failed"], e["last_error"] = datetime.now().astimezone().isoformat(timespec="seconds"), cause


def retry(entry_id, state=None):
    """Queue a failed entry again, due at once. ValueError when it is unknown or did not fail."""
    with locked(state) as items:
        e = next((x for x in items if x.get("id") == entry_id), None)
        if not e:
            raise ValueError(f"no queue entry {entry_id!r}")
        if not e.pop("failed", None):
            raise ValueError(f"{entry_id} did not fail: it is still queued")
        for k in ("last_error", "not_before"):
            e.pop(k, None)
        return dict(e)


# -- adding ----------------------------------------------------------------------------------------

def _at(day, clock):
    h, m = map(int, clock.split(":"))
    return day.replace(hour=h, minute=m, second=0, microsecond=0)


def window(state=None):
    """The AFK window (start, end) of local/schedule.json."""
    try:
        w = json.loads((state_dir(state).parent / "schedule.json").read_text()).get("afk") or {}
    except FileNotFoundError:
        w = {}
    out = (w.get("start") or WINDOW[0], w.get("end") or WINDOW[1])
    if not all(CLOCK.fullmatch(c) for c in out):
        raise ValueError("local/schedule.json: afk start and end must be HH:MM")
    return out


def not_before(when, at, now, win):
    """When an entry may start: None (at once), the AFK window start, or the next HH:MM."""
    if when == "daily":
        t = _at(now, at)
        return t if t > now else _at(now + timedelta(days=1), at)
    if when != "tonight":
        return None
    start, end = _at(now, win[0]), _at(now, win[1])
    if end <= start:  # the window crosses midnight
        return now if now < end or now >= start else start
    if now < start:
        return start
    return now if now < end else _at(now + timedelta(days=1), win[0])


def add(project="", ref="", prompt="", job="", title="", when="next", at="", account="", by="manual", state=None, now=None):
    """Add a start (ref or prompt) or an AFK job. ValueError says what is wrong."""
    now = now or datetime.now().astimezone()
    if by not in BY:
        raise ValueError("by must be manual or auto")
    if when not in WHEN:
        raise ValueError("when must be now, next, tonight or daily")
    if sum(map(bool, (ref, prompt.strip(), job))) != 1:
        raise ValueError("give one of ref, prompt or job")
    if job:
        if not JOB.fullmatch(job) or not (state_dir(state) / "afk" / job).is_file():
            raise ValueError(f"no AFK job file {job!r}")
        if when == "daily":
            raise ValueError("an AFK job cannot be daily")
    elif not project:
        raise ValueError("project: required")
    if ref and not REF.fullmatch(ref):
        raise ValueError(f"ref {ref!r} is not a Logics id (item_123)")
    if (when == "daily") != bool(at) or (at and not CLOCK.fullmatch(at)):
        raise ValueError("daily needs at as HH:MM, and only daily takes it")
    first = prompt.strip().split("\n")[0]
    e = {"id": "job-" + secrets.token_hex(4) if job else "sched-" + secrets.token_hex(4),
         "type": "job" if job else "start", "by": by, "when": when, "project": project,
         "ref": ref, "prompt": prompt.strip(), "job": job, "at": at, "account": account,
         "title": title or ref or job or (first if len(first) <= 60 else first[:60] + "…"),
         "created": now.isoformat(timespec="seconds")}
    nb = not_before(when, at, now, window(state))
    if nb:
        e["not_before"] = nb.isoformat(timespec="seconds")
    e = {k: v for k, v in e.items() if v}
    with locked(state) as items:
        # adding a failed start again replaces it
        items[:] = [x for x in items if not (ref and x.get("failed") and x.get("when") != "daily"
                                             and x.get("ref") == ref and x.get("project") == project)]
        for x in items:
            if (job and x.get("job") == job) or (ref and x.get("ref") == ref and x.get("project") == project):
                raise ValueError(f"{job or ref} is already queued ({x['id']})")
        items.append(e)
    return e


# -- the three old files ---------------------------------------------------------------------------

FINAL = ("done", "skip", "failed", "superseded", "cancelled", "dropped")


def _old(state):
    st = state_dir(state)
    return st / "launch-queue.json", st / "schedule" / "starts.json", st / "afk" / "queue.md"


def _old_json(p, empty):
    try:
        return json.loads(p.read_text())
    except FileNotFoundError:
        return empty


def _md_rows(text):
    """(job file, state cell) of each queue.md table row that names a job file."""
    for line in text.splitlines():
        if line.strip().startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            job = next((c for c in cells if c.endswith(".md") and "/" not in c and " " not in c), None)
            if job:
                yield job, cells[-1].lower()


@contextlib.contextmanager
def _old_lock(state):
    """The old locks. An engine from before the change may still write the launch queue; one of its drains
    would start a launch that is also moved here, so a running drain stops the migration."""
    st = state_dir(state)
    with open(st / "launch-drain.lock", "w") as drain, open(st / "launch-queue.lock", "w") as lk:
        try:
            fcntl.flock(drain, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("a launch drain is running: try again in a minute") from None
        fcntl.flock(lk, fcntl.LOCK_EX)
        yield


def _backup_dir(state, name):
    d = path(state).parent / f"{name}-{datetime.now():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"
    d.mkdir(parents=True)
    return d


def migrate(state=None, dry_run=False):
    """Move the entries of the three old files here, keep copies in queue/migrated-<time>/ and remove the
    files. Runs again safely: an id already queued is not added twice. A queue.md without table rows holds
    notes, not entries: it is copied and left where it is."""
    launch_p, starts_p, md_p = _old(state)
    st, notes = state_dir(state), []
    st.mkdir(parents=True, exist_ok=True)
    with _old_lock(state), locked(state) as items:
        launches, starts = _old_json(launch_p, []), _old_json(starts_p, {}).get("starts") or []
        if not isinstance(launches, list):
            raise ValueError(f"{launch_p}: not a list")  # noqa: TRY004
        new = [{**e, "type": "launch", "by": "manual", "when": "next"} for e in launches]
        for s in starts:
            s = dict(s)
            nb = s.pop("next", "")
            new.append({**s, "type": "start", "by": "manual", **({"not_before": nb} if nb else {})})
        rows = list(_md_rows(md_p.read_text())) if md_p.exists() else []
        jobs = [j for j, s in rows if not s.startswith(FINAL)]
        if not md_p.exists() and not list(path(state).parent.glob("migrated-*")):
            jobs = sorted(p.name for p in (st / "afk").glob("job-*.md"))  # as the Ops list did without a queue.md
        jobs += sorted("queued/" + p.name for p in (st / "afk" / "queued").glob("job-*.md"))
        new += [{"id": "job:" + j, "type": "job", "by": "manual", "when": "tonight", "job": j, "title": j}
                for j in dict.fromkeys(jobs) if JOB.fullmatch(j) and (st / "afk" / j).is_file()]
        have = {e.get("id") for e in items} | {"job:" + e["job"] for e in items if e.get("job")}
        new = [e for e in new if e["id"] not in have]
        gone = [p for p in (launch_p, starts_p) if p.exists()]
        if rows:
            gone.append(md_p)
        elif md_p.exists():
            notes.append("afk/queue.md has no table row: copied, left in place as the orchestrator's notes")
        out = {"added": new, "removed": [str(p.relative_to(st)) for p in gone], "notes": notes, "backup": None}
        if dry_run or not (gone or new):
            return out
        d = _backup_dir(state, "migrated")
        for p in (launch_p, starts_p, md_p, path(state)):
            if p.exists():
                shutil.copy2(p, d / p.name)
        out["backup"] = str(d)
        items.extend(new)
        _replace(path(state), {"version": 1, "entries": items})  # on disk before the old files go
        for p in gone:
            p.unlink()
    return out


def rollback(state=None):
    """Write the current entries back to the three old files, so nothing queued since is lost, and set
    queue.json aside in queue/rolled-back-<time>/. Run it before reverting the code."""
    launch_p, starts_p, md_p = _old(state)
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    notes = []
    with _old_lock(state), locked(state) as items:
        launches, starts = _old_json(launch_p, []), _old_json(starts_p, {}).get("starts") or []
        have = {e.get("id") for e in launches + starts}
        jobs = []
        for e in sorted(items, key=rank):
            old = {k: v for k, v in e.items() if k not in ("type", "by", "when", "not_before")}
            if e.get("type") == "job":
                jobs.append(e["job"])
            elif e.get("id") in have:
                continue
            elif e.get("type") == "launch":
                launches.append(old)
            else:
                when = e["when"]
                if when in ("now", "next"):  # the old file only knew tonight and daily
                    when = "tonight"
                    notes.append(f"{e['id']}: {e['when']} became tonight, due at once")
                starts.append({**old, "when": when, "next": e.get("not_before") or now})
        copies = sorted(path(state).parent.glob("migrated-*/queue.md"), key=lambda p: p.parent.name)
        md = md_p.read_text() if md_p.exists() else copies[-1].read_text() if copies and jobs else ""
        known = {j for j, _ in _md_rows(md)}
        md += "".join(f"| {j} | |\n" for j in jobs if "/" not in j and j not in known)
        _replace(launch_p, launches)
        _replace(starts_p, {"starts": starts})
        if md:
            md_p.parent.mkdir(parents=True, exist_ok=True)
            md_p.write_text(md if md.endswith("\n") else md + "\n")
        out = {"launches": len(launches), "starts": len(starts), "jobs": len(jobs), "notes": notes, "backup": None}
        if path(state).exists():
            d = _backup_dir(state, "rolled-back")
            os.replace(path(state), d / "queue.json")
            out["backup"] = str(d)
    return out
