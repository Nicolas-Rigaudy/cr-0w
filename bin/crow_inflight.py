"""Work started and not finished, per project (item_307). Read only.

One row per checkout (the repo and each <repo>.wt/* worktree) that has changes, unpushed
commits, an open MR of the owner, or a ticket in progress; plus one row per in-progress
sprint ticket that no checkout carries (no branch yet).

Row: {checkout, branch, ticket, summary, jira_status, changed, ahead, last_commit_at,
      mr: {ref, url} | None, session: {conversation_id, account, last_event, branch} | None, active_at}
"""
import json
import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import crow_lib

TICKET = r"[A-Z][A-Z0-9]+-\d+"
TAIL = 64_000


def git(path, *args):
    try:
        r = subprocess.run(["git", "-C", str(path), *args], capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout.strip() if r.returncode == 0 else None


def checkouts(path):
    """The repo, then its <repo>.wt/* worktrees."""
    out = [str(path)]
    trees = Path(str(path) + ".wt")
    if trees.is_dir():
        out += [str(t) for t in sorted(trees.iterdir()) if (t / ".git").exists()]
    return out


def default_branch(path):
    ref = git(path, "symbolic-ref", "--short", "refs/remotes/origin/HEAD") or ""
    return ref.split("/", 1)[1] if "/" in ref else "main"


def untracked_link(path, line):
    """An untracked symlink (tooling a worktree setup links in) is not work."""
    return line.startswith("?? ") and os.path.islink(os.path.join(path, line[3:].strip().rstrip("/")))


def branch_state(path, base, pattern=TICKET):
    """{branch, ticket, changed, ahead, last_commit_at} of one checkout."""
    branch = git(path, "rev-parse", "--abbrev-ref", "HEAD") or ""
    status = git(path, "status", "--porcelain") or ""
    ahead = git(path, "rev-list", "--count", "@{u}..HEAD")
    if ahead is None and branch not in ("", "HEAD", base):  # never pushed: commits past the default branch
        ahead = git(path, "rev-list", "--count", f"origin/{base}..HEAD") or git(path, "rev-list", "--count", f"{base}..HEAD")
    m = re.search(pattern, branch)
    return {"branch": branch, "ticket": m.group(0) if m else "",
            "changed": len([x for x in status.splitlines() if x and not untracked_link(path, x)]),
            "ahead": int(ahead) if ahead and ahead.isdigit() else 0,
            "last_commit_at": git(path, "log", "-1", "--format=%cI") or ""}


def session_dir_name(cwd):
    return re.sub(r"[^A-Za-z0-9]", "-", cwd)


def last_session(cwd, profiles=None):
    """Newest Claude transcript started in cwd, across every cdx profile."""
    root = Path(profiles or crow_lib.profiles_dir())
    best = None
    for d in root.glob(f"*/claude-home/.claude/projects/{session_dir_name(cwd)}"):
        for f in d.glob("*.jsonl"):
            try:
                mt = f.stat().st_mtime
            except OSError:
                continue
            if not best or mt > best[0]:
                best = (mt, f, d.parents[3].name)
    if not best:
        return None
    mt, f, account = best
    branch = ""
    try:
        with open(f, "rb") as fh:
            fh.seek(max(0, f.stat().st_size - TAIL))
            for raw in fh.read().decode("utf-8", "replace").splitlines()[::-1]:
                try:
                    branch = json.loads(raw).get("gitBranch") or ""
                except (ValueError, AttributeError):
                    continue
                if branch:
                    break
    except OSError:
        pass
    return {"conversation_id": f.stem, "account": account, "branch": branch,
            "last_event": datetime.fromtimestamp(mt, timezone.utc).isoformat(timespec="seconds")}


def rows(project, states, tickets, mrs, sessions, base):
    """Rows of one project from its checkout states and the shared feeds (pure, tested)."""
    by_key = {t["key"]: t for t in tickets}
    mine = {m.get("branch"): m for m in mrs if m.get("name") == project and m.get("role") != "REVIEWER"}
    out, carried = [], set()
    for cwd, st in states:
        t = by_key.get(st["ticket"]) if st["ticket"] else None
        mr = mine.get(st["branch"])
        idle = st["branch"] in (base, "main", "master", "HEAD", "") and not st["changed"] and not st["ahead"]
        in_progress = bool(t and t.get("category") == "indeterminate")
        if idle or not (st["changed"] or st["ahead"] or mr or in_progress):
            continue
        if t:
            carried.add(t["key"])
        s = sessions.get(cwd)
        out.append({"checkout": cwd, **st, "summary": (t or {}).get("summary", ""), "jira_status": (t or {}).get("status", ""),
                    "mr": {"ref": mr.get("ref", ""), "url": mr.get("url", "")} if mr else None, "session": s,
                    "active_at": max(st["last_commit_at"] or "", (s or {}).get("last_event") or "")})
    for t in tickets:
        if t.get("project") == project and t.get("category") == "indeterminate" and t["key"] not in carried:
            out.append({"checkout": "", "branch": "", "ticket": t["key"], "changed": 0, "ahead": 0, "last_commit_at": "",
                        "summary": t.get("summary", ""), "jira_status": t.get("status", ""), "mr": None, "session": None,
                        "active_at": ""})
    out.sort(key=lambda r: r["active_at"], reverse=True)
    return out


def load_mrs(home=None):
    try:
        return json.loads((crow_lib.machine_dir(home) / "mrs.json").read_text()).get("mrs") or []
    except (OSError, ValueError):
        return []


def in_flight(projects, sprint, home=None, pattern=TICKET):
    """{project name: rows} for active repo projects, from git, the sprint feed and the MR cache."""
    mrs, tickets = load_mrs(home), sprint.get("tickets") or []
    repos = [p for p in projects if p.get("status", "active") == "active" and p.get("path")
             and (Path(p["path"]) / ".git").exists()]

    def one(p):
        base = default_branch(p["path"])
        cos = checkouts(p["path"])
        states = [(c, branch_state(c, base, pattern)) for c in cos]
        sessions = {c: last_session(c) for c in cos}
        return p["name"], rows(p["name"], states, tickets, mrs, sessions, base)
    with ThreadPoolExecutor(max_workers=6) as pool:
        return dict(pool.map(one, repos))


def note(sprint):
    """Why ticket fields may be empty, "" when the feed is fine."""
    if not sprint.get("configured"):
        return ""
    return f"Jira: {sprint['error']}" if sprint.get("error") else ""
