"""Shared registry of child sessions and runs (item_411).

One file, <state>/children.json, lists every repo session a hand-off opened and every
background run a dispatch started: who opened it (parent chat), its task and end state,
the account, its state and last event. Butler, a supervisor and Nest read the same list
(`crow children`, crow-core GET /api/state/children).

States come from what cdx already records:
- run: `cdx runs --json` (running, then done / failed / stopped once ended);
- session: the cdx agent record of its launch (item_335), found through the
  CROW_CHILD_ID the hand-off sets in the session's environment; `done` once the
  launch process is gone.
Finished children stay listed for KEEP_DAYS, then leave the file.

Launch admission (item_413): no session opens in a tree a live child holds, or on an account past MAX_PCT of
its 5h window. Runs have their own limits (crow_limits.py, item_526). A refused launch goes to the queue (crow_queue.py); the crow-core
tick drains it (`crow-children drain`). Every instruction to a child updates its last_event
(`crow-children event`).

Relaunch (item_489): the file also holds `superseded`, one record per conversation moved to another
account, keyed `<conversation>@<source account>` with `superseded_by` (the new conversation). A child
keeps its id across a relaunch: take_over() points its entry at the new launch.
"""
import contextlib
import fcntl
import functools
import json
import os
import secrets
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
import crow_lib
import crow_limits
import crow_queue
import crow_term

SCHEMA = 1
KEEP_DAYS = 7
SUPERSEDED_DAYS = 30
KINDS = ("session", "run")
RUN_ENDS = ("done", "failed", "stopped")


def state_dir(state=None):
    return Path(state) if state else crow_lib.machine_dir()


def path(state=None):
    return state_dir(state) / "children.json"


def now_iso():
    return datetime.now(UTC).isoformat(timespec="seconds")


def _parse(ts):
    try:
        dt = datetime.fromisoformat(str(ts))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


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


def find_launches(child_id, proc="/proc", var="CROW_CHILD_ID"):
    """The live cdx launch pids (CDX_AGENT_PID) whose sessions carry var=child_id, in /proc order."""
    try:
        pids = [d for d in os.listdir(proc) if d.isdigit()]
    except OSError:
        return []
    out = []
    needle = f"\0{var}={child_id}\0".encode()
    for d in pids:
        try:
            with open(os.path.join(proc, d, "environ"), "rb") as fh:
                raw = b"\0" + fh.read() + b"\0"
        except OSError:
            continue
        if needle in raw:
            env = _environ(d, proc) or {}
            pid = env.get("CDX_AGENT_PID", "")
            if pid.isdigit() and int(pid) not in out and _alive(pid, proc):
                out.append(int(pid))
    return out


def find_launch(child_id, proc="/proc", skip=()):
    """The first live launch pid carrying CROW_CHILD_ID=child_id, or None. skip: launches a relaunch replaced."""
    return next((p for p in find_launches(child_id, proc) if p not in skip), None)


def _alive(pid, proc="/proc"):
    return bool(pid) and os.path.isdir(os.path.join(proc, str(pid)))


SESSION_STATES = {"working": "working", "waiting": "waiting", "done": "idle", "failed": "failed", "limit": "limit"}


def _refresh_session(entry, proc, env):
    if not entry.get("launch_pid"):
        pid = find_launch(entry["id"], proc, entry.get("retired_pids") or ())
        if not pid:
            created = _parse(entry.get("created_at"))
            # a hand-off whose session never showed up in a day has ended
            if entry.get("state") != "limit" and created and datetime.now(UTC) - created > timedelta(days=1):
                return _set(entry, "ended", "session never started", live=False)
            return False
        entry["launch_pid"] = pid
        entry["updated_at"] = now_iso()
    pid = entry["launch_pid"]
    if not os.path.isdir(os.path.join(proc, str(pid))):
        if entry.get("state") == "limit":
            # cut by a usage limit: stays live until `crow-supervise tick` resumes it after the reset (item_414)
            entry.pop("launch_pid", None)
            entry.update(last_event=f"limit: ended, resumes after the reset ({now_iso()})", updated_at=now_iso())
            return False
        return _set(entry, "done", f"session closed {now_iso()}", live=False)
    if not entry.get("conversation_id"):
        _, meta = crow_lib.launch_session(pid, proc)
        if meta and meta.get("sessionId"):
            entry["conversation_id"] = meta["sessionId"]
            if meta.get("cwd") and not entry.get("cwd"):
                entry["cwd"] = meta["cwd"]
    rec = crow_lib.cdx_agent_record(entry.get("account"), pid, env)
    if not rec:
        return False
    if rec.get("cwd") and not entry.get("cwd"):
        entry["cwd"] = rec["cwd"]
    state = SESSION_STATES.get(rec.get("state"), "working")
    if state == "waiting" and rec.get("reason") == "idle_prompt":
        state = "idle"  # cdx renames done to waiting after a minute at the prompt: the same state (item_530)
    if state == "limit" and rec.get("reset_at"):
        entry["reset_at"] = crow_lib.cdx_reset_epoch(rec.get("reset_at"))
    why = f": {rec['reason']}" if rec.get("reason") else ""
    event = f"{state}{why} at {rec.get('updated_at') or now_iso()}"
    changed = _set(entry, state, event)
    if state != "waiting":
        entry.pop("block", None)
        return changed
    block, before = rec.get("reason") or "", entry.get("block")
    entry["block"] = block
    if not changed and before is not None and before != block:
        # another block without a turn seen in between is a change too
        entry.update(last_event=event, updated_at=now_iso())
        return True
    return changed


# Child states the supervisor acts on (item_414): a real transition lands in child-events.jsonl,
# which crow-core's hub feed reads like sweep findings.
EVENT_STATES = ("waiting", "failed", "limit", "idle")


def events_path(state=None):
    return state_dir(state) / "child-events.jsonl"


def emit_event(entry, state=None, what=None):
    """Append one child event line for the hub feed, keyed on the child and its state only (item_530).
    account and launch_pid name the launch the event describes: the feed never sends the event there."""
    line = {"key": f"{entry['id']}:{entry.get('state')}",
            "project": entry.get("project") or "",
            "text": f"child {entry['id']} {what or entry.get('last_event')}; task: {entry.get('task') or '-'}",
            "child": entry["id"], "state": entry.get("state"), "at": now_iso()}
    if entry.get("launch_pid") and entry.get("account"):
        line.update(account=entry["account"], launch_pid=int(entry["launch_pid"]))
    p = events_path(state)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a") as fh:
        fh.write(json.dumps(line) + "\n")


# A waiting or idle state that flips back and forth (item_530): the wait after the 1st, 2nd and every
# later notice of it. The count starts over when its last notice is at least NOTICE_RESET old.
NOTICE_STEPS = (timedelta(minutes=10), timedelta(minutes=30), timedelta(hours=1))
NOTICE_RESET = timedelta(hours=2)


def read_tmux():
    """(panes by pid, attached session names) of the default tmux server."""
    return crow_term.tmux_sessions_by_pid(), crow_term.tmux_attached()


def owner_in(pid, proc="/proc", tmux=read_tmux):
    """True when the owner has the session open: a tmux client is attached, or it runs in its own
    terminal window outside tmux (the rule of crow-runs `attached`, item_494)."""
    panes, attached = tmux()
    name = crow_term.tmux_session_for(pid, panes, proc)
    return name is None or name in attached


def asks_owner(entry, state=None):
    """True when the session has an open `crow ask`: it waits on the owner's answer."""
    for p in (state_dir(state) / "asks").glob("*/ask.json"):
        try:
            ask = json.loads(p.read_text())
        except (OSError, ValueError):
            continue
        if not isinstance(ask, dict) or ask.get("state") != "open":
            continue
        who = ask.get("session") or {}
        if who.get("pid") == entry.get("launch_pid") and who.get("account") == entry.get("account"):
            return True
    return False


def notify(entry, changed, state=None, proc="/proc", now=None, tmux=read_tmux):
    """Send the event of a state change once, when it is due. True when one went out.

    failed and limit go out at once; the same failure (reason and cdx timestamp) goes out once.
    waiting (per reason) and idle back off, and idle also waits while the owner is in the session or its
    own ask is open. A held change stays on the entry (`notice`): it goes out later if the state still
    holds, and is dropped once the state changes."""
    now = now or datetime.now(UTC)
    st = entry.get("state")
    if changed:
        entry.pop("notice", None)
        if st in EVENT_STATES:
            entry["notice"] = {"state": st, "what": entry.get("last_event")}
    due = entry.get("notice")
    if not due or due.get("state") != st:
        entry.pop("notice", None)
        return False
    kind = f"{st}:{entry['block']}" if st == "waiting" and entry.get("block") else st
    past = entry.get("notices", {}).get(kind) or {}
    last, n = _parse(past.get("at")), past.get("n", 0)
    if st in ("waiting", "idle"):
        if last and now - last < NOTICE_STEPS[min(n, len(NOTICE_STEPS)) - 1]:
            return False
    elif past.get("what") and past["what"] == due.get("what"):
        del entry["notice"]
        return False
    if st == "idle" and entry.get("launch_pid") and (
            owner_in(entry["launch_pid"], proc, tmux) or asks_owner(entry, state)):
        return False
    if last and now - last >= NOTICE_RESET:
        n = 0
    entry.setdefault("notices", {})[kind] = {"at": now.isoformat(timespec="seconds"), "n": n + 1,
                                             "what": due.get("what")}
    del entry["notice"]
    emit_event(entry, state, due.get("what"))
    return True


def refresh(state=None, proc="/proc", env=None):
    """Update every live child's state and drop finished ones older than KEEP_DAYS. Returns the document."""
    cutoff = datetime.now(UTC) - timedelta(days=KEEP_DAYS)
    tmux = functools.cache(read_tmux)  # one read per refresh, only when a child needs it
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
                notify(c, _refresh_session(c, proc, env), state, proc, tmux=tmux)
        for cid in [k for k, c in kids.items() if not c.get("live") and (_parse(c.get("updated_at")) or cutoff) < cutoff]:
            del kids[cid]
        old = datetime.now(UTC) - timedelta(days=SUPERSEDED_DAYS)
        for k in [k for k, r in (doc.get("superseded") or {}).items() if (_parse(r.get("at")) or old) <= old]:
            del doc["superseded"][k]
        out = json.loads(json.dumps(doc))
    return out


# -- relaunch (item_489) ---------------------------------------------------------------------------

RELAUNCH_VAR = "CROW_RELAUNCH_OF"  # set in a relaunched pane: the source conversation, as <id>@<account>


def source_key(cid, account):
    return f"{cid}@{account}"


def live_session(cid, account, proc="/proc"):
    """(claude pid, launch pid or None) of the live session holding conversation cid on account, or (None, None)."""
    try:
        pids = [int(d) for d in os.listdir(proc) if d.isdigit()]
    except OSError:
        return None, None
    for pid in pids:
        env = _environ(pid, proc)
        if not env or env.get("CDX_SESSION_NAME") != account:
            continue
        meta = crow_lib.session_meta(pid, proc)
        if meta and meta.get("sessionId") == cid:
            launch = env.get("CDX_AGENT_PID", "")
            return pid, int(launch) if launch.isdigit() else None
    return None, None


def _headless(launch_pid, proc="/proc"):
    """True when the launch is a background run: it inherits the child id of the session that dispatched it."""
    pid, _ = crow_lib.launch_session(launch_pid, proc)
    try:
        with open(os.path.join(proc, str(pid), "cmdline"), "rb") as fh:
            argv = fh.read().split(b"\0")
    except OSError:
        return False
    return b"-p" in argv or b"--print" in argv


def child_of(cid, account, launch_pid=None, state=None):
    """The session child holding conversation cid on account (or running in launch_pid), else None."""
    for c in read(state)["children"].values():
        if c.get("kind") == "session" and c.get("account") == account and (
                c.get("conversation_id") == cid or (launch_pid and c.get("launch_pid") == launch_pid)):
            return c
    return None


def newest_copy(cid, account, state=None):
    """The last record of the relaunch chain from conversation cid on account, or None when it was never moved."""
    recs, rec, seen = read(state).get("superseded") or {}, None, set()
    key = source_key(cid, account)
    while key in recs and key not in seen:
        seen.add(key)
        rec = recs[key]
        key = source_key(rec.get("superseded_by"), rec.get("target"))
    return rec


def relaunch_refusal(cid, account, state=None, proc="/proc"):
    """Why conversation cid on account must not be relaunched, naming the copy to use, or None."""
    rec = newest_copy(cid, account, state)
    if rec:
        return (f"conversation {cid} on {account} was already relaunched: the newest copy is "
                f"{rec.get('superseded_by') or 'unnamed'} on {rec.get('target')} (launch pid {rec.get('launch_pid')})")
    up = find_launches(source_key(cid, account), proc, RELAUNCH_VAR)
    if up:
        return f"a relaunch of {cid} is already open (launch pid {up[0]})"
    _, own = live_session(cid, account, proc)
    kid = child_of(cid, account, own, state)
    if not kid:
        return None
    own = own or (kid.get("launch_pid") if kid.get("conversation_id") == cid else None)
    other = next((p for p in find_launches(kid["id"], proc) if p != own and not _headless(p, proc)), None)
    if other:
        return f"another live pane holds child {kid['id']} (launch pid {other}): keep the newest copy and close the other"
    for c in read(state)["children"].values():
        if (c["id"] != kid["id"] and c.get("kind") == "session" and c.get("live") and _alive(c.get("launch_pid"), proc)
                and c.get("task") and c.get("task") == kid.get("task") and c.get("cwd") and kid.get("cwd")
                and os.path.realpath(c["cwd"]) == os.path.realpath(kid["cwd"])):
            return (f"child {c['id']} already works on the same task in {c['cwd']} "
                    f"(conversation {c.get('conversation_id') or 'unnamed'} on {c.get('account')})")
    return None


def take_over(cid, source, target, launch_pid, new_cid=None, child_id=None, cwd=None, source_pid=None, state=None):
    """Record that new_cid on target replaced cid on source. The child keeps its id and follows the new launch.
    source_pid: the launch pid of the source, never picked up again for this child."""
    ts = now_iso()
    with _locked(state) as doc:
        doc.setdefault("superseded", {})[source_key(cid, source)] = {
            "conversation_id": cid, "source": source, "superseded_by": new_cid, "target": target,
            "launch_pid": launch_pid, "at": ts, **({"child": child_id} if child_id else {})}
        e = doc["children"].get(child_id) if child_id else None
        if e:
            old = {p for p in (e.get("launch_pid"), source_pid) if p and p != launch_pid}
            e["retired_pids"] = sorted(old | set(e.get("retired_pids") or []))
            for k in ("conversation_id", "reset_at", "block", "notice", "filed"):
                e.pop(k, None)
            e.update(account=target, launch_pid=launch_pid, state="working", live=True, updated_at=ts,
                     last_event=f"relaunched from {source} to {target} ({ts})")
            if new_cid:
                e["conversation_id"] = new_cid
            if cwd:
                e["cwd"] = cwd


def listing(doc, live_only=True):
    kids = sorted(doc["children"].values(), key=lambda c: c.get("created_at") or "", reverse=True)
    return [c for c in kids if c.get("live") or not live_only]


def payload(doc):
    """The JSON both `crow children --json` and crow-core serve."""
    kids = listing(doc, live_only=False)
    return {"schema": SCHEMA, "live": sum(1 for c in kids if c.get("live")), "children": kids}


def note_event(child_id, text, state=None):
    """Record an instruction or event on a child (last_event). False when the id is unknown."""
    with _locked(state) as doc:
        entry = doc["children"].get(child_id)
        if not entry:
            return False
        entry.update(last_event=f"{text} ({now_iso()})", updated_at=now_iso())
    return True


def send(entry, text, label, run=subprocess.run):
    """One `cdx send --from <label>` to the child's launch, text on stdin. (ok, error).
    The child reads an agent message: it carries no owner approval (item_415)."""
    if not (entry.get("account") and entry.get("launch_pid")):
        return False, "child has no live launch to send to"
    cmd = [os.environ.get("CROW_CDX", "cdx"), "send", entry["account"], "--pid", str(entry["launch_pid"]),
           "--from", label, "-", "--json"]
    try:
        r = run(cmd, input=text, capture_output=True, text=True, timeout=20, check=False)
    except (OSError, subprocess.SubprocessError) as e:
        return False, str(e)
    return r.returncode == 0, (r.stderr or r.stdout or "").strip()


def send_to(child_id, text, label, state=None, run=subprocess.run):
    """Send text to a live child by id and record it on the child. (ok, message)."""
    entry = read(state)["children"].get(child_id)
    if not entry:
        return False, f"unknown child {child_id}"
    if not entry.get("live"):
        return False, f"child {child_id} is not live"
    ok, err = send(entry, text, label, run=run)
    if not ok:
        return False, err or "cdx send failed"
    first = text.strip().splitlines()[0][:80] if text.strip() else ""
    note_event(child_id, f"{label}: {first}", state)
    return True, f"sent to {child_id}"


# Launch admission (item_413): before a child starts on an account.
MAX_PCT = crow_limits.DEFAULTS["max_pct"]  # 5h window use past which no session opens
QUEUED_EXIT = 75  # a queued launch refused again exits with this code (EX_TEMPFAIL)


def used_5h(account):
    """5h window use of account from the cached cdx status, None when unknown."""
    rows, _ = crow_lib.status_rows("cached")
    return crow_lib.used_pct(crow_lib.fresh_row(rows.get(account), datetime.now().astimezone()), "remaining_5h_pct")


def tree_owner(cwd, state=None):
    """The live child already working in the checkout cwd (same real path), or None."""
    if not cwd:
        return None
    want = os.path.realpath(cwd)
    for c in read(state)["children"].values():
        if c.get("live") and c.get("cwd") and os.path.realpath(c["cwd"]) == want:
            return c
    return None


def crowded(account, count, most=None):
    """The warning a session gets on an account that already runs `most` live ones, else None (item_526)."""
    most = crow_limits.DEFAULTS["max_live"] if most is None else most
    return f"{account} already runs {count} live sessions (max {most}): opening one more" if count >= most else None


def max_live(account):
    """Live sessions an account takes before the warning: its max_live, else the limits: one of accounts.yaml."""
    tool = os.path.join(os.path.dirname(os.path.realpath(__file__)), "crow-accounts")
    try:
        cfg = json.loads(subprocess.run([sys.executable, tool, "json"], check=False, capture_output=True, text=True,
                                        timeout=30).stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    own = next((a.get("max_live") for a in cfg.get("accounts") or [] if a["name"] == account), None)
    return crow_limits.settings(cfg.get("limits"))["max_live"] if own is None else own


def admit(account, used_pct=None, state=None, max_pct=MAX_PCT, cwd=None):
    """Why a new session on account must wait, or None when it may start. used_pct=None reads cdx status.
    cwd: one live child per working tree (item_414); a second one gets its own worktree or waits."""
    owner = tree_owner(cwd, state)
    if owner:
        return f"child {owner['id']} already works in {cwd}: use a worktree or wait"
    if not account:
        return None
    pct = used_5h(account) if used_pct is None else used_pct
    if pct is not None and pct > max_pct:
        return f"{account} is at {pct:g}% of its 5h window (max {max_pct}%)"
    return None


def checkout_wait(who, cwd):
    """Why a run waits for its checkout: the runs or starts before it there."""
    return f"waits for {', '.join(who)} to leave {cwd}"


def waits_for_checkout(e):
    why = e.get("why") or ""
    return "already works in" in why or (why.startswith("waits for ") and " to leave " in why)


def checkout_ahead(cwd, own=None, by="manual", when="next", state=None):
    """Queued starts that wait for cwd and go before this one (own: its queue id, None for a new start)."""
    rank = crow_queue.rank({"by": by, "when": when})
    out = []
    for e in queued(state):
        if e["id"] == own or (not own and crow_queue.rank(e) > rank):
            break
        if (e.get("why") or "").endswith(f" to leave {cwd}"):
            out.append(crow_queue.launch_name(e) or e["id"])
    return out


def manual_waiting(account, state=None):
    """Why an auto launch on account waits: a manual one is queued for its room (item_525). A manual launch
    that waits for its checkout holds nobody."""
    for e in queued(state):
        if account and e.get("by") != "auto" and e.get("account") == account and not waits_for_checkout(e):
            return f"a manual launch waits for {account} first ({e['id']})"
    return None


def enqueue(kind, project, account, argv, why, cwd=None, state=None, by="manual", when="next"):
    """Queue a refused launch; drain() re-runs argv. Returns the entry."""
    entry = {"id": "q-" + datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2),
             "type": "launch", "by": by, "when": when,
             "kind": kind, "project": project, "account": account or "", "argv": list(argv),
             "cwd": str(cwd or os.getcwd()), "why": why, "queued_at": now_iso()}
    with crow_queue.locked(state) as items:
        items.append(entry)
    return entry


def queued(state=None):
    """The queued launches in start order: now, manual, auto. A failed one waits for its Retry, not for room."""
    return [e for e in crow_queue.entries("launch", state) if not e.get("failed")]


def fail_queued(e, rc, err, state=None):
    """Record a queued launch whose re-run failed (item_437): a failed, not live child keyed by the queue id,
    with rc and the stderr tail, plus a child event so Nest's feed and the supervisor see the reason. The entry
    stays in the queue as failed, with its cause, until a retry or a drop (item_555)."""
    tail = " ".join((err or "").strip().splitlines()[-3:])[-300:] or "no output"
    with contextlib.suppress(ValueError, IndexError, KeyError, TypeError):  # the error line of a --json command
        tail = json.loads(err.strip().splitlines()[-1])["error"]["message"][:300]
    ts = now_iso()
    entry = {"id": e["id"], "kind": e.get("kind") if e.get("kind") in KINDS else "session",
             "project": e.get("project") or "", "task": e.get("why") or "", "end_state": "",
             "account": e.get("account") or "", "cwd": e.get("cwd") or "", "state": "failed", "live": False,
             "last_event": f"queued launch failed (rc {rc}): {tail}", "created_at": e.get("queued_at") or ts,
             "updated_at": ts}
    with _locked(state) as doc:
        doc["children"][entry["id"]] = entry
    crow_queue.fail(e["id"], tail, state)
    emit_event(entry, state)
    return entry


def drain(state=None, run=subprocess.run):
    """Re-run each queued launch, manual before auto: exit 0 leaves the queue, QUEUED_EXIT stays (still refused),
    any other exit stays as a failed row with its cause (fail_queued).
    Returns [{id, rc[, why]}]; [] while another drain runs."""
    out = []
    p = crow_queue.path(state)
    p.parent.mkdir(parents=True, exist_ok=True)
    # The drain lock keeps one drain at a time; the queue lock is only held to read and to change.
    with open(p.with_name("drain.lock"), "w") as lk:
        try:
            fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return out
        for e in queued(state):
            env = {**os.environ, "CROW_LAUNCH_QUEUED": e["id"]}
            try:
                r = run(e["argv"], cwd=e.get("cwd") or None, env=env, check=False,
                        capture_output=True, text=True, timeout=600)
                rc, err = r.returncode, (getattr(r, "stderr", "") or "") + (getattr(r, "stdout", "") or "")
            except (OSError, subprocess.TimeoutExpired) as x:
                rc, err = -1, str(x)
            row = {"id": e["id"], "rc": rc}
            if rc not in (0, QUEUED_EXIT):
                row["why"] = fail_queued(e, rc, err, state)["last_event"]
            out.append(row)
            if rc == 0:
                drop(e["id"], state)  # the failed child of an earlier try
                crow_queue.drop(e["id"], state)
            elif "still queued: " in err:  # the reason may have changed since it was queued
                why = err.split("still queued: ", 1)[1].splitlines()[0]
                with crow_queue.locked(state) as items:
                    for i in items:
                        if i.get("id") == e["id"]:
                            i["why"] = why
    return out
