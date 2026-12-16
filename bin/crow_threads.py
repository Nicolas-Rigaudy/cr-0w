"""Open Threads reconcile (item_451): drop lines whose work landed, propose the rest."""
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

import crow_lib

LINE = re.compile(r"^- \[ \] (\d{4}-\d{2}-\d{2}) \[([^\]]*)\] (.*)$")
ITEM = re.compile(r"\bitem_(\d+)\b")
MR = re.compile(r"(?<![\w!])!(\d+)\b")


def _git(cwd, *args):
    r = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=False)
    return r.stdout.strip() if r.returncode == 0 else None


def item_status(repo, num):
    for f in sorted(Path(repo, "logics", "backlog").glob(f"item_{num}_*.md")):
        for ln in f.read_text().splitlines()[:12]:
            if ln.lower().startswith("> status:"):
                return ln.split(":", 1)[1].strip()
    return None


def merged_branch(repo, branch):
    """True when `branch` exists locally and has no commit missing from main."""
    if branch in ("main", "master") or not _git(repo, "rev-parse", "--verify", "-q", f"refs/heads/{branch}"):
        return False
    cherry = _git(repo, "cherry", "main", branch)
    return cherry is not None and not any(ln.startswith("+") for ln in cherry.splitlines())


def branches_in(repo, text):
    cands = {t.strip("`.,;:()[]\"'") for t in re.split(r"\s+", text)}
    return [t for t in cands if "-" in t or "/" in t if _git(repo, "rev-parse", "--verify", "-q", f"refs/heads/{t}")]


def verdict(project, text, repos, mr_state=None):
    """(action, reason): action is 'drop' or 'keep'."""
    repo = repos.get(project)
    if not repo or not Path(repo).is_dir():
        return "keep", ""
    for num in ITEM.findall(text):
        if item_status(repo, num) == "Done":
            return "drop", f"item_{num} is Done"
    for b in branches_in(repo, text):
        if merged_branch(repo, b):
            return "drop", f"branch {b} merged into main"
    if mr_state:
        for n in MR.findall(text):
            if mr_state(project, n) == "merged":
                return "drop", f"MR !{n} merged"
    return "keep", ""


def reconcile(body, repos, mr_state=None):
    """(new_body, dropped [(line, reason)], proposed [(line, why)]). Me and Waiting lines are never dropped."""
    out, dropped, proposed, section = [], [], [], ""
    for ln in body.split("\n"):
        if ln.startswith("## "):
            section = ln[3:].strip().lower()
        m = LINE.match(ln)
        if m:
            action, reason = verdict(m.group(2), m.group(3), repos, mr_state)
            if action == "drop" and section == "crow":
                dropped.append((ln, reason))
                continue
            if action == "drop":
                proposed.append((ln, reason))
            elif ITEM.search(m.group(3)):
                proposed.append((ln, "tracked by an open Logics item: threads hold only work outside Logics"))
        out.append(ln)
    return "\n".join(out), dropped, proposed


def repos_of(home=None):
    return {p["name"]: p.get("path") for p in crow_lib.registry(home).get("projects") or []
            if isinstance(p, dict) and p.get("name")}


def state_file(home=None):
    return Path(crow_lib.machine_dir(home)) / "threads-reconcile.json"


def run_reconcile(path, apply=False, home=None, repos=None, mr_state=None, log=None, at=None):
    """Reconcile the note at `path`. With apply: write it, log each drop, record the result for the brief.
    at: the stamp to record (daily passes its day, so the once-a-day check reads the same day back)."""
    path = Path(path)
    body, dropped, proposed = reconcile(path.read_text(), repos or repos_of(home), mr_state)
    if apply:
        if dropped:
            path.write_text(body)
        for ln, why in dropped:
            m = LINE.match(ln)
            msg = f"[{m.group(2)}] done: {m.group(3)[:120]} ({why})"
            (log or (lambda t: subprocess.run([str(Path(__file__).resolve().parent / "crow-log"), t], check=False)))(msg)
        sf = state_file(home)
        sf.parent.mkdir(parents=True, exist_ok=True)
        sf.write_text(json.dumps({"at": at or datetime.now().isoformat(timespec="seconds"),
                                  "dropped": [ln for ln, _ in dropped],
                                  "proposed": [ln for ln, _ in proposed]}, ensure_ascii=False))
    return dropped, proposed


def daily(home=None, today=None, **kw):
    """Run the applying reconcile once per day (the supervisor sweep calls it). Returns the drop count or None."""
    today = today or datetime.now().strftime("%Y-%m-%d")
    sf = state_file(home)
    try:
        if json.loads(sf.read_text()).get("at", "").startswith(today):
            return None
    except (OSError, ValueError):
        pass
    path = Path(crow_lib.crow_path("threads", home=home))
    if not path.exists():
        return None
    stamp = datetime.now().isoformat(timespec="seconds")
    dropped, _ = run_reconcile(path, True, home, at=stamp if stamp.startswith(today) else today, **kw)
    return len(dropped)


# Freshness (item_400): the brief asks about lines untouched for STALE_DAYS, at most ASK_LIMIT a day.
STALE_DAYS = 7
ASK_LIMIT = 3
CLOSED_HEAD = "---\ntype: crow-threads-closed\n---\n\n# Closed threads\n"


def stale_lines(body, today, days=STALE_DAYS):
    """Open lines older than `days`, oldest first, as (section, line, age). Lines naming a Logics item are left
    to reconcile (threads hold only work outside Logics)."""
    out, section = [], ""
    for ln in body.split("\n"):
        if ln.startswith("## "):
            section = ln[3:].strip()
        m = LINE.match(ln)
        if not m or ITEM.search(m.group(3)):
            continue
        try:
            age = (datetime.strptime(today, "%Y-%m-%d") - datetime.strptime(m.group(1), "%Y-%m-%d")).days
        except ValueError:
            continue
        if age >= days:
            out.append((section, ln, age))
    return sorted(out, key=lambda r: -r[2])


def asked_file(home=None):
    return Path(crow_lib.machine_dir(home)) / "threads-asked.json"


def ask_today(path, home=None, today=None, days=STALE_DAYS, limit=ASK_LIMIT):
    """Stale lines to ask about today: the first call of the day picks up to `limit`, later calls return
    the ones still open from that pick (never more than `limit` a day)."""
    today = today or datetime.now().strftime("%Y-%m-%d")
    path = Path(path)
    if not path.exists():
        return []
    rows = stale_lines(path.read_text(), today, days)
    af = asked_file(home)
    try:
        rec = json.loads(af.read_text())
    except (OSError, ValueError):
        rec = {}
    if rec.get("date") == today:
        keep = set(rec.get("lines") or [])
        return [{"section": s, "line": ln, "age": a} for s, ln, a in rows if ln in keep]
    pick = rows[:limit]
    af.parent.mkdir(parents=True, exist_ok=True)
    af.write_text(json.dumps({"date": today, "lines": [ln for _, ln, _ in pick]}, ensure_ascii=False))
    return [{"section": s, "line": ln, "age": a} for s, ln, a in pick]


def find_line(body, match):
    """The one open line containing `match`. Raises ValueError on none or several."""
    hits = [ln for ln in body.split("\n") if LINE.match(ln) and match in ln]
    if len(hits) != 1:
        raise ValueError(f"{len(hits)} open lines match {match!r}")
    return hits[0]


def closed_path(path):
    return Path(path).with_name("Closed Threads.md")


def archive(closed, line, reason, today, heading):
    """Append `line  ← closed <today>: <reason>` under `## <today> <heading>` in the closed note."""
    closed = Path(closed)
    text = closed.read_text() if closed.exists() else CLOSED_HEAD
    head = f"## {today} {heading}"
    entry = f"{line}  ← closed {today}: {reason}"
    lines = text.rstrip("\n").split("\n")
    if head in lines:
        i = lines.index(head) + 1
        while i < len(lines) and not lines[i].startswith("## "):
            i += 1
        while i > 0 and not lines[i - 1].strip():
            i -= 1
        lines.insert(i, entry)
    else:
        lines += ["", head, entry]
    closed.write_text("\n".join(lines) + "\n")
    return entry


def _log(log, msg):
    (log or (lambda t: subprocess.run([str(Path(__file__).resolve().parent / "crow-log"), t], check=False)))(msg)


def close_line(path, match, reason, today=None, heading="brief", log=None, done=False):
    """Move the matching line to Closed Threads.md with a reason; log it as done when `done`."""
    today = today or datetime.now().strftime("%Y-%m-%d")
    path = Path(path)
    body = path.read_text()
    ln = find_line(body, match)
    path.write_text("\n".join(x for x in body.split("\n") if x != ln))
    entry = archive(closed_path(path), ln, reason, today, heading)
    m = LINE.match(ln)
    _log(log, f"[{m.group(2)}] {'done' if done else 'dropped'}: {m.group(3)[:120]} ({reason})")
    return entry


def refresh_line(path, match, today=None, note=None, log=None):
    """Re-date the matching line to today (still on); log the refresh."""
    today = today or datetime.now().strftime("%Y-%m-%d")
    path = Path(path)
    body = path.read_text()
    ln = find_line(body, match)
    m = LINE.match(ln)
    new = f"- [ ] {today} [{m.group(2)}] {m.group(3)}"
    path.write_text("\n".join(new if x == ln else x for x in body.split("\n")))
    _log(log, f"[{m.group(2)}] still on: {m.group(3)[:120]}" + (f" ({note})" if note else ""))
    return new
