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


def run_reconcile(path, apply=False, home=None, repos=None, mr_state=None, log=None):
    """Reconcile the note at `path`. With apply: write it, log each drop, record the result for the brief."""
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
        sf.write_text(json.dumps({"at": datetime.now().isoformat(timespec="seconds"),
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
    dropped, _ = run_reconcile(path, True, home, **kw)
    return len(dropped)
