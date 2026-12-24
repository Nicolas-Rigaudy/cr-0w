"""Away mode: what the butler may do with no tap while the owner is away (runbooks/away-mode.md).

State in <local/state>/away/:
  mode.json    {id, since, until, projects, by}: away mode is on until `until`, 24 hours at most
  last.json    the last period, kept for `crow away report`
  log.jsonl    every action, wake, repair, landing and parked branch, with the period's id
  wakes/       one text per failure the butler still has to be told about; core delivers them
Only the owner turns it on (owner_here). The butler's guard, crow-supervise and core read it.
"""
import fcntl
import json
import os
import re
import subprocess
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

import crow_lib
import crow_term

MAX_HOURS = 24
MAX_REPAIRS = 2  # repairs the butler adds per branch, over every period
LABEL = "away-repair-"
AGENTS = ("claude", "codex", "cdx")
AGENT_ENV = ("CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CDX_SIGNAL_FILE", "CROW_BUTLER_TURN", "CROW_BUTLER_CONV")


def folder(home=None):
    return crow_lib.machine_dir(home) / "away"


def _now(now=None):
    return now or datetime.now(UTC)


def _read(path):
    try:
        doc = json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) else None


def _write(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(doc))
    os.replace(tmp, path)


@contextmanager
def _locked(home):
    folder(home).mkdir(parents=True, exist_ok=True)
    with open(folder(home) / "lock", "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        yield


# -- state -----------------------------------------------------------------------------------------

def active(home=None, now=None):
    """The running period, else None. An unreadable, expired or overlong one is off."""
    m = _read(folder(home) / "mode.json")
    try:
        since, until = (datetime.fromisoformat(m[k]) for k in ("since", "until"))
        ok = since <= _now(now) < until and until - since <= timedelta(hours=MAX_HOURS)
        return m if ok and m["id"] and isinstance(m["projects"], list) else None
    except (KeyError, TypeError, ValueError):
        return None


def project(name, home=None):
    """The registry row of a project name or alias, else None."""
    return crow_lib.registry_project(crow_lib.registry(home).get("projects") or [], name) if name else None


def covers(name, home=None, now=None):
    """True while away mode is on for this project. Its scope is read again each time: only personal counts."""
    m, p = active(home, now), project(name, home)
    return bool(m and p and p.get("scope") == "personal" and p["name"] in m["projects"])


def log(kind, home=None, now=None, period=None, **fields):
    m = period or active(home, now) or {}
    row = {"at": _now(now).isoformat(timespec="seconds"), "id": m.get("id", ""), "kind": kind, **fields}
    p = folder(home) / "log.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a") as fh:
        fh.write(json.dumps(row) + "\n")
    return row


def rows(home=None, period=None):
    p, out = folder(home) / "log.jsonl", []
    for line in (p.read_text().splitlines() if p.is_file() else []):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if isinstance(r, dict) and period in (None, r.get("id")):
            out.append(r)
    return out


# -- the switch ------------------------------------------------------------------------------------

def _proc(pid, name, proc):
    try:
        return Path(proc, str(pid), name).read_bytes().decode(errors="replace").split("\0")
    except OSError:
        return []


def _agent(pid, proc):
    return crow_term.is_claude(pid, proc) or any(os.path.basename(a) in AGENTS for a in _proc(pid, "cmdline", proc)[:2])


def owner_here(home=None, env=None, proc="/proc", pid=None, tty=None):
    """(who, "") when the owner runs this command, else (None, why). The owner is at a terminal with no agent
    above it, or typed the message whose turn the butler runs now. The butler is known by the environment of
    its own process, so a session cannot claim to be it."""
    env = os.environ if env is None else env
    agent = next((p for p in crow_term.ancestors(pid or os.getpid(), proc) if _agent(p, proc)), None)
    if agent is None:
        if any(env.get(k) for k in AGENT_ENV):
            return None, "this shell was started by an agent"
        if not (os.isatty(0) and os.isatty(1) if tty is None else tty):
            return None, "it needs the owner's own terminal"
        return "terminal", ""
    turn = next((v.split("=", 1)[1] for v in _proc(agent, "environ", proc) if v.startswith("CROW_BUTLER_TURN=")), "")
    root = (crow_lib.machine_dir(home) / "butler").resolve()
    if not turn or root not in Path(turn).resolve().parents:
        return None, "an agent session cannot turn it on"
    try:
        who = Path(turn).read_text().strip()
    except OSError:
        who = ""
    if who != "owner" or auto_turn(turn):
        return None, "this turn does not come from the owner's message"
    return "butler", ""


def auto_turn(turn):
    """True while the butler runs a turn that a finished background command opened: core marks it."""
    return Path(turn).with_name("turn-auto").exists()


def span(text):
    """Hours of '8h', '90m' or '8'."""
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(h|m)?", (text or "").strip().lower())
    hours = float(m[1]) / (60 if m[2] == "m" else 1) if m else 0
    if not 0 < hours <= MAX_HOURS:
        raise ValueError(f"--for takes a time up to {MAX_HOURS} hours, such as 8h or 90m")
    return hours


def turn_on(names, hours, by, home=None, now=None):
    """Start a period. Refused for a project that is not personal and while a period runs or awaits its report."""
    if not names:
        raise ValueError("name at least one project")
    if not 0 < hours <= MAX_HOURS:
        raise ValueError(f"away mode lasts {MAX_HOURS} hours at most")
    picked = []
    for n in names:
        p = project(n, home)
        if not p:
            raise ValueError(f"no project {n} in the registry")
        if p.get("scope") != "personal":
            raise ValueError(f"{p['name']} is not a personal project: away mode never covers it")
        if p["name"] not in picked:
            picked.append(p["name"])
    at = _now(now)
    with _locked(home):
        if (folder(home) / "mode.json").exists():
            raise ValueError("a period is already on record: end it with crow away off, then turn it on again")
        m = {"id": at.strftime("%Y%m%dT%H%M%S"), "since": at.isoformat(timespec="seconds"),
             "until": (at + timedelta(hours=hours)).isoformat(timespec="seconds"), "projects": picked, "by": by}
        _write(folder(home) / "mode.json", m)
    log("on", home, at, m, projects=picked, until=m["until"], by=by)
    return m


def end(by, home=None, now=None):
    """End the period, also one whose time ran out. Returns (period, report), or (None, "") when none is on record."""
    with _locked(home):
        path = folder(home) / "mode.json"
        if not path.exists():
            return None, ""
        m = _read(path) or {"id": "unreadable", "projects": []}
        m["ended"] = min(_now(now).isoformat(timespec="seconds"), m.get("until") or "9")
        _write(folder(home) / "last.json", m)
        path.unlink()
        for f in wakes(home):
            f.unlink(missing_ok=True)  # the report names what they were about
    log("off", home, now, m, by=by)
    return m, report(m, home)


# -- failures: wake, repair, park --------------------------------------------------------------------

def wakes(home=None):
    return sorted((folder(home) / "wakes").glob("*.txt"))


def repairs(name, branch, home=None):
    return [r for r in rows(home) if r["kind"] == "repair" and (r.get("project"), r.get("branch")) == (name, branch)]


def left(name, branch, home=None):
    return max(0, MAX_REPAIRS - len(repairs(name, branch, home)))


def last_row(log_, name, branch):
    """The row that says where a branch or run chain stands, or {}."""
    return next((r for r in reversed(log_) if (r.get("project"), r.get("branch")) == (name, branch)
                 and (r["kind"] in ("wake", "repair", "land", "landed", "park") or not_started(r))), {})


def not_started(row):
    """A repair that was logged and then refused at its start."""
    return row.get("kind") == "repair-end" and row.get("status") == "not started"


def oneline(text, limit=300):
    s = " ".join((text or "").split())
    return s if len(s) <= limit else s[: limit - 1].rstrip() + "…"


def failed(name, branch, cause, key, how, home=None, now=None):
    """A branch or run chain that needs more than its normal repair. Returns "wake" when the butler gets it, "park"
    when its repairs are spent, None when away mode does not cover it. The same key counts once, except a wake
    whose last repair never started: it is parked once no repair is left."""
    m = active(home, now)
    if not covers(name, home, now):
        return None
    name = project(name, home)["name"]
    mine = rows(home, m["id"])
    old = next((r["kind"] for r in reversed(mine) if r.get("key") == key and r["kind"] in ("wake", "park")), None)
    n = left(name, branch, home)
    if old and (old == "park" or n or not not_started(last_row(mine, name, branch))):
        return old
    what = {"project": name, "branch": branch, "cause": oneline(cause), "key": key}
    if not n:
        log("park", home, now, m, **what)
        return "park"
    log("wake", home, now, m, **what)
    f = folder(home) / "wakes" / f"{_now(now):%Y%m%dT%H%M%S%f}.txt"
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(f"Away mode is on. {branch} of {name} failed again. Cause: {what['cause']}\n"
                   f"Repairs left for it: {n}. Read the cause first, then start one with new instructions: {how}\n"
                   "Write the instructions on one line, in single quotes, with no $ and no backtick. If it needs a product, "
                   f"design or plan decision, start nothing: crow away park --project {name} --branch {branch} "
                   "--cause 'the open question'. Then end your turn.\n")
    tmp.rename(f)
    return "wake"


def park(name, branch, cause, home=None):
    """The butler leaves a branch to the owner. The autopilot never starts an item twice, so it goes on."""
    if not covers(name, home):
        raise ValueError(f"away mode is not on for {name}")
    return log("park", home, project=project(name, home)["name"], branch=branch, cause=oneline(cause))


def outcome(o, home=None):
    """One outcome of the land stage: a landing is logged, a branch that ends as needs goes to failed()."""
    name, branch = o.get("project") or "", o.get("branch") or ""
    if not covers(name, home) or not branch:
        return None
    if o.get("state") == "landed":
        log("landed", home, project=name, branch=branch, commit=(o.get("commit") or "")[:9])
        return "landed"
    if o.get("state") != "needs":
        return None
    return failed(name, branch, f"land stage, {o.get('step') or 'step unknown'}: {o.get('reason') or 'no reason given'}",
                  f"land:{o.get('run_id')}:{o.get('ts')}", _branch_how(name, branch), home)


def _branch_how(name, branch):
    return f"crow-supervise repair-branch --project {name} --branch {branch} --text '...'"


def _crow():
    return os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow"))


def worktree(path, branch, run=subprocess.run):
    r = run(["git", "-C", str(path), "worktree", "list", "--porcelain"], capture_output=True, text=True, check=False)
    cwd = ""
    for line in (r.stdout or "").splitlines():
        if line.startswith("worktree "):
            cwd = line[9:]
        elif line == f"branch refs/heads/{branch}":
            return cwd
    return ""


PROMPT = """The branch {branch} of {name} did not land. You are in its worktree. This is repair {n} of {of}.
Cause: {cause}

Instructions:
{text}

Read git status and the last commits first and keep what is good. Fix the cause in the code, never by weakening a
check. Run the tests you touch and commit on this branch in the repo's commit format. Do not push, merge, change
branch or edit guard, permission or account files: the land stage reviews and lands the branch after you.
"""


def repair_branch(name, branch, text, home=None, run=subprocess.run):
    """One more run on a branch that ended as needs. Core sends the branch back to the land stage when it is done.
    Returns (exit code, result)."""
    out = {"project": name, "branch": branch}
    if not covers(name, home):
        return 2, {**out, "error": "away mode is not on for this project"}
    if not text.strip():
        return 1, {**out, "error": "give the new instructions with --text"}
    p = project(name, home)
    name = p["name"]
    m = active(home)
    mine = [r for r in rows(home, m["id"]) if (r.get("project"), r.get("branch")) == (name, branch)]
    why = next((r for r in reversed(mine) if r["kind"] in ("wake", "park")), None)
    if not why:
        return 2, {**out, "error": "this branch did not fail during this away period"}
    done = repairs(name, branch, home)
    if why["kind"] == "park":
        return 75, {**out, "error": "the branch is parked for the owner"}
    started = max((i for i, r in enumerate(mine) if r["kind"] == "repair"), default=-1)
    if started > mine.index(why) and not any(r["kind"] == "repair-end" and r["status"] == "not started" for r in mine[started:]):
        return 2, {**out, "error": "a repair of this branch already runs"}
    if len(done) >= MAX_REPAIRS:
        return 75, {**out, "error": f"its {MAX_REPAIRS} repairs are spent: park it"}
    cwd = worktree(p["path"], branch, run)
    if not cwd or os.path.realpath(cwd) == os.path.realpath(p["path"]):
        return 1, {**out, "error": "the branch has no worktree of its own"}
    n = len(done) + 1
    slug = re.sub(r"[^a-z0-9]+", "-", branch.lower()).strip("-")[-40:].strip("-")
    label = f"{LABEL}{slug}-{n}-{_now():%m%d%H%M%S}"
    f = folder(home) / "prompts" / f"{label}.md"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(PROMPT.format(branch=branch, name=name, n=n, of=MAX_REPAIRS, cause=why["cause"], text=text.strip()))
    # Logged first: a start that gives no answer still counts, so the cap holds.
    log("repair", home, period=m, project=name, branch=branch, label=label, text=oneline(text))
    try:
        r = run([_crow(), "dispatch", name, label, "--kind", "build", "--cwd", cwd, "--prompt-file", str(f)],
                capture_output=True, text=True, timeout=120, check=False)
        err = "" if r.returncode == 0 else oneline(r.stderr or r.stdout) or f"exit {r.returncode}"
    except subprocess.TimeoutExpired:
        err = "the dispatch gave no answer in 120 s: look for the run in crow runs"
    if err:
        log("repair-end", home, period=m, project=name, branch=branch, label=label, status="not started", cause=err)
        return 1, {**out, "error": err}
    return 0, {**out, "label": label, "repair": n, "of": MAX_REPAIRS}


def _classed(run_id, home=None):
    """True when crow_supervise.failure() took this run's failure while away mode was off."""
    p = folder(home).parent / "supervisor" / "failures.jsonl"
    return p.is_file() and f'"run": {json.dumps(run_id)}' in p.read_text()


def repair_ended(label, status, run_id, home=None, run=subprocess.run):
    """A run started by repair_branch ended: back to the land stage when done, else failed() again.
    The repair may date from an earlier period; its end is logged under the active one."""
    m = active(home)
    all_ = rows(home) if m else []
    r = next((r for r in all_ if r["kind"] == "repair" and r.get("label") == label), None)
    if not r or not covers(r["project"], home) or status in ("limit", "lost"):  # those are resumed
        return None
    if any(x["kind"] == "repair-end" and x.get("run") == run_id for x in all_):
        return None
    if status != "done" and _classed(run_id, home):
        return None
    name, branch = r["project"], r["branch"]
    log("repair-end", home, period=m, project=name, branch=branch, label=label, run=run_id, status=status)
    why = f"the repair run ended {status}"
    if status == "done":
        got = run([_crow(), "land", branch, "--project", name], capture_output=True, text=True, timeout=120, check=False)
        said = oneline(got.stderr or got.stdout)
        if got.returncode == 0 or "already in the land stage" in said:
            log("land", home, period=m, project=name, branch=branch)
            return "land"
        why = f"the branch could not go back to the land stage: {said}"
    return failed(name, branch, why, f"repair:{run_id}", _branch_how(name, branch), home)


# -- report ----------------------------------------------------------------------------------------

SHOWN = 6


def _clock(iso):
    try:
        return datetime.fromisoformat(iso).astimezone().strftime("%a %H:%M")
    except (TypeError, ValueError):
        return "?"


def _section(title, lines):
    if not lines:
        return []
    more = [f"- and {len(lines) - SHOWN} more"] if len(lines) > SHOWN else []
    return [f"{title} ({len(lines)}):", *(f"- {x}" for x in lines[:SHOWN]), *more]


def report(m, home=None):
    """What was done, landed and parked in one period, in a few lines."""
    log_ = rows(home, m.get("id"))
    last = {k: r for k in dict.fromkeys((r.get("project"), r.get("branch")) for r in log_) if (r := last_row(log_, *k))}
    cause = {k: ("the repair did not start: " if not_started(r) else "") + (r.get("cause") or "") for k, r in last.items()}

    def named(k, why=False):
        return f"{k[1]} of {k[0]}" + (f": {oneline(cause.get(k, ''), 160)}" if why else "")

    def of(*kinds):
        return [k for k, r in last.items() if r["kind"] in kinds]
    done = [r["text"] for r in log_ if r["kind"] == "action"]
    out = [f"Away mode ended. It ran from {_clock(m.get('since'))} to {_clock(m.get('ended'))} for {', '.join(m['projects'])}."]
    out += _section("Landed", [named(k) for k in of("landed")])
    out += _section("Parked for you", [named(k, True) for k in of("park")])
    out += _section("Repair under way", [named(k) for k in of("repair", "land")])
    out += _section("Failed, no repair started", [named(k, True) for k in of("wake", "repair-end")])
    out += _section("Done", [oneline(x, 120) for x in done])
    if len(out) == 1:
        out.append("Nothing was done, landed or parked.")
    return "\n".join(out)
