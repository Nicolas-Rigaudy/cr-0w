"""Shared registry of child sessions and runs (item_411).

One file, <state>/children.json, lists every repo session a hand-off opened and every
background run a dispatch started: who opened it (parent chat), its task and end state,
the account, its state and last event. Butler, a supervisor and Nest read the same list
(`crow children`, crow-core GET /api/state/children).

States come from what cdx already records:
- run: `cdx runs --json` (running, then done / failed / stopped once ended);
- session: the cdx agent record of its launch (item_335), found through the
  CROW_CHILD_ID the hand-off sets in the session's environment; `ended` once the
  launch process is gone.
Finished children stay listed for KEEP_DAYS, then leave the file.
"""
import contextlib
import fcntl
import json
import os
import secrets
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
import crow_lib  # noqa: E402

SCHEMA = 1
KEEP_DAYS = 7
KINDS = ("session", "run")
RUN_ENDS = ("done", "failed", "stopped")


def state_dir(state=None):
    return Path(state) if state else crow_lib.machine_dir()


def path(state=None):
    return state_dir(state) / "children.json"


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _parse(ts):
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def parent_of(env=None):
    """The chat that opens a child: CROW_PARENT when set (core, Nest), else the calling cdx
    launch as <account>@<launch pid>, else `owner` (a plain terminal)."""
    env = os.environ if env is None else env
    if env.get("CROW_PARENT"):
        return {"parent": env["CROW_PARENT"], "parent_session": env.get("CLAUDE_CODE_SESSION_ID") or None}
    acct = env.get("CROW_SESSION_ACCOUNT") or env.get("CDX_SESSION_NAME") or ""
    pid = env.get("CDX_AGENT_PID") or ""
    name = f"{acct}@{pid}" if acct and pid else (acct or "owner")
    return {"parent": name, "parent_session": env.get("CLAUDE_CODE_SESSION_ID") or None}


@contextlib.contextmanager
def _locked(state=None):
    """The registry document under an exclusive lock; written back when the block ends."""
    p = path(state)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p.with_suffix(".lock"), "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        doc = read(state)
        before = json.dumps(doc, sort_keys=True)
        yield doc
        if json.dumps(doc, sort_keys=True) != before:
            tmp = p.with_suffix(".tmp")
            tmp.write_text(json.dumps(doc, indent=1) + "\n")
            tmp.replace(p)


def read(state=None):
    try:
        doc = json.loads(path(state).read_text())
    except (OSError, ValueError):
        doc = None
    if not isinstance(doc, dict) or not isinstance(doc.get("children"), dict):
        doc = {"schema": SCHEMA, "children": {}}
    return doc


def new_id():
    return "h-" + datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)


def add(kind, project, task, end_state="", account="", child_id=None, env=None, state=None, **extra):
    """Record a child just opened. Returns its entry."""
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {KINDS}")
    ts = now_iso()
    entry = {"id": child_id or new_id(), "kind": kind, "project": project, **parent_of(env),
             "task": task, "end_state": end_state or "", "account": account or "",
             "state": "started", "live": True, "last_event": f"started {ts}",
             "created_at": ts, "updated_at": ts}
    entry.update({k: v for k, v in extra.items() if v})
    with _locked(state) as doc:
        doc["children"][entry["id"]] = entry
    return entry


def drop(child_id, state=None):
    with _locked(state) as doc:
        return doc["children"].pop(child_id, None) is not None


def _set(entry, state, event, live=True):
    if entry.get("state") == state and entry.get("live") == live:
        return False
    entry.update(state=state, live=live, last_event=event, updated_at=now_iso())
    return True


def _cdx_runs():
    """cdx run rows of the last KEEP_DAYS by run id, or None when cdx fails."""
    try:
        r = subprocess.run(["cdx", "runs", "--since", f"{KEEP_DAYS}d", "--limit", "200", "--json"],
                           capture_output=True, text=True, timeout=30, check=False)
        rows = json.loads(r.stdout).get("runs", []) if r.returncode == 0 and r.stdout.strip() else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    return None if rows is None else {x.get("run_id"): x for x in rows if isinstance(x, dict)}


def _stopped_ids(state=None):
    try:
        return set(json.loads((state_dir(state) / "runs-stopped.json").read_text()))
    except (OSError, ValueError, TypeError):
        return set()


def _refresh_run(entry, rows, stopped):
    row = rows.get(entry["id"])
    if not row:
        return False
    if not row.get("ended_at"):
        return _set(entry, "working", f"running since {row.get('started_at') or entry['created_at']}")
    if entry["id"] in stopped:
        state = "stopped"
    elif row.get("exit_code") == 0:
        state = "done"
    else:
        state = "failed"
    return _set(entry, state, f"{state} at {row['ended_at']}", live=False)


def _environ(pid, proc):
    try:
        with open(os.path.join(proc, str(pid), "environ"), "rb") as fh:
            raw = fh.read()
    except OSError:
        return None
    return dict(kv.split("=", 1) for kv in raw.decode(errors="replace").split("\0") if "=" in kv)


def find_launch(child_id, proc="/proc"):
    """The cdx launch pid (CDX_AGENT_PID) of the live session carrying CROW_CHILD_ID=child_id, or None."""
    try:
        pids = [d for d in os.listdir(proc) if d.isdigit()]
    except OSError:
        return None
    needle = f"CROW_CHILD_ID={child_id}\0".encode()
    for d in pids:
        try:
            with open(os.path.join(proc, d, "environ"), "rb") as fh:
                raw = fh.read() + b"\0"
        except OSError:
            continue
        if needle in raw:
            env = _environ(d, proc) or {}
            if env.get("CDX_AGENT_PID", "").isdigit():
                return int(env["CDX_AGENT_PID"])
    return None


SESSION_STATES = {"working": "working", "waiting": "waiting", "done": "idle", "failed": "failed", "limit": "limit"}


def _refresh_session(entry, proc, env):
    if not entry.get("launch_pid"):
        pid = find_launch(entry["id"], proc)
        if not pid:
            created = _parse(entry.get("created_at"))
            # a hand-off whose session never showed up in a day has ended
            if created and datetime.now(timezone.utc) - created > timedelta(days=1):
                return _set(entry, "ended", "session never started", live=False)
            return False
        entry["launch_pid"] = pid
        entry["updated_at"] = now_iso()
    pid = entry["launch_pid"]
    if not os.path.isdir(os.path.join(proc, str(pid))):
        return _set(entry, "ended", f"ended {now_iso()}", live=False)
    rec = crow_lib.cdx_agent_record(entry.get("account"), pid, env)
    if not rec:
        return False
    state = SESSION_STATES.get(rec.get("state"), "working")
    why = f": {rec['reason']}" if rec.get("reason") else ""
    return _set(entry, state, f"{state}{why} at {rec.get('updated_at') or now_iso()}")


def refresh(state=None, proc="/proc", env=None):
    """Update every live child's state and drop finished ones older than KEEP_DAYS. Returns the document."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)
    with _locked(state) as doc:
        kids = doc["children"]
        live_runs = [c for c in kids.values() if c.get("live") and c.get("kind") == "run"]
        rows = _cdx_runs() if live_runs else {}
        stopped = _stopped_ids(state) if live_runs else set()
        for c in kids.values():
            if not c.get("live"):
                continue
            if c.get("kind") == "run" and rows is not None:
                _refresh_run(c, rows, stopped)
            elif c.get("kind") == "session":
                _refresh_session(c, proc, env)
        for cid in [k for k, c in kids.items() if not c.get("live") and (_parse(c.get("updated_at")) or cutoff) < cutoff]:
            del kids[cid]
        out = json.loads(json.dumps(doc))
    return out


def listing(doc, live_only=True):
    kids = sorted(doc["children"].values(), key=lambda c: c.get("created_at") or "", reverse=True)
    return [c for c in kids if c.get("live") or not live_only]


def payload(doc):
    """The JSON both `crow children --json` and crow-core serve."""
    kids = listing(doc, live_only=False)
    return {"schema": SCHEMA, "live": sum(1 for c in kids if c.get("live")), "children": kids}
