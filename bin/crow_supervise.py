"""Supervisor actions on children (item_414): unblock, answer, relay owner decisions, check done, resume.

The supervisor agent (crow-core, item_412) calls `crow-supervise <verb>` instead of improvising:
- repair: fixes hub-side causes in the child's tree (missing commit hook, wrong git identity),
  logs each fix and tells the child to retry;
- answer: sends the child what the hub already knows; refuses text that grants an owner-only action;
- ask: product, design or autonomy-table decisions become one Nest Inbox ask naming the child;
  the owner's answer goes back to that child (crow ask --child --session);
- done: checks a child's done report against its end state and files it in Open Threads;
  a dirty main reopens the child instead;
- tick: resumes children cut by a usage limit once their window reset (crow-core runs it each tick).

Repair cap: a second fix of the same cause on the same child, or one older than an hour with the
cause still there, stops the resends: the supervisor reproduces and fixes it itself, or asks the owner.
An approval relayed by a child or by Butler never counts: owner-only actions always go to the owner.
"""
import fnmatch
import json
import os
import re
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
import crow_children as cc
import crow_lib

LABEL = "supervisor"
CAP_FIXES = 2
CAP_SECONDS = 3600
CAPPED_EXIT = 75
REFUSED_EXIT = 2
REOPENED_EXIT = 3

# Owner-only actions (autonomy table): nobody but the owner, in their own words, approves these.
OWNER_ONLY = (
    ("push", re.compile(r"\b(force[- ])?push(ed|es|ing)?\b", re.IGNORECASE)),
    ("merge", re.compile(r"\bmerg(e|ed|es|ing)\b", re.IGNORECASE)),
    ("mail", re.compile(r"\be-?mails?\b|\bsend (a |the )?mail\b", re.IGNORECASE)),
    ("teams", re.compile(r"\bteams (post|message|chat|channel)\b|\bpost (it )?on teams\b", re.IGNORECASE)),
    ("int/prod infra", re.compile(r"\b(on|to|in) (int|prod|production)\b", re.IGNORECASE)),
)


def owner_action(text):
    """The owner-only action a text asks for or grants, else None."""
    for name, rx in OWNER_ONLY:
        if rx.search(text or ""):
            return name
    return None


def now_iso():
    return datetime.now(UTC).isoformat(timespec="seconds")


def sup_dir(state=None):
    return cc.state_dir(state) / "supervisor"


def fixes_path(state=None):
    return sup_dir(state) / "fixes.jsonl"


def fixes(state=None, child=None):
    out = []
    try:
        lines = fixes_path(state).read_text().splitlines()
    except OSError:
        return out
    for ln in lines:
        try:
            f = json.loads(ln)
        except ValueError:
            continue
        if isinstance(f, dict) and (child is None or f.get("child") == child):
            out.append(f)
    return out


def log_fix(entry, cause, action, state=None):
    """Append one fix {at, child, project, cause, action}; the Desk card reads this log."""
    f = {"at": now_iso(), "child": entry["id"], "project": entry.get("project") or "", "cause": cause, "action": action}
    p = fixes_path(state)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a") as fh:
        fh.write(json.dumps(f) + "\n")
    return f


def capped(child_id, cause, state=None, now=None):
    """Why the supervisor must stop resending for this failure, else None."""
    same = [f for f in fixes(state, child_id) if f.get("cause") == cause]
    if len(same) >= CAP_FIXES:
        return f"{len(same)} fixes already sent for '{cause}'"
    if same:
        first = cc._parse(same[0].get("at"))
        now = now or datetime.now(UTC)
        if first and (now - first).total_seconds() > CAP_SECONDS:
            return f"'{cause}' still blocks an hour after the first fix"
    return None


def child(child_id, state=None):
    entry = cc.read(state)["children"].get(child_id)
    if not entry:
        raise SystemExit(f"crow-supervise: unknown child {child_id}")
    return entry


def project_row(name, home=None):
    for p in crow_lib.registry(home).get("projects") or []:
        if isinstance(p, dict) and p.get("name") == name:
            return p
    return {}


def child_cwd(entry, home=None):
    return entry.get("cwd") or project_row(entry.get("project"), home).get("path") or ""


def send(entry, text, run=subprocess.run, state=None):
    """One `cdx send --from supervisor` to the child's launch. (ok, error).

    cdx shows the `supervisor` label, so the text carries no tag of its own. The same text is never sent twice
    to a child whose state has not changed since: the repeat is skipped and counts as sent."""
    with cc._locked(state) as doc:
        e = doc["children"].get(entry.get("id")) or {}
        mark = {"text": text, "state": e.get("state")}
        if e.get("last_sent") == mark:
            return True, "skipped: already sent in this state"
    ok, err = cc.send(entry, text, LABEL, run=run)
    if ok:
        with cc._locked(state) as doc:
            e = doc["children"].get(entry.get("id"))
            if e is not None:
                e["last_sent"] = mark
    return ok, err


def _git(cwd, *args):
    r = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, check=False)
    return r.stdout.strip() if r.returncode == 0 else None


# -- repair ----------------------------------------------------------------------------------------

def hook_cause(cwd):
    """(cause, fix) when the tree has no commit-msg hook, else None. fix() installs the engine check."""
    hooks = _git(cwd, "rev-parse", "--git-path", "hooks")
    if hooks is None:
        return None
    hooks = Path(hooks if os.path.isabs(hooks) else os.path.join(cwd, hooks))
    hook = hooks / "commit-msg"
    if hook.exists():
        return None
    check = Path(crow_lib.ENGINE) / "bin" / "crow-commit-msg-check"

    def fix():
        hooks.mkdir(parents=True, exist_ok=True)
        hook.symlink_to(check)
        return f"linked {hook} to the commit-msg check"
    return "missing commit-msg hook", fix


def identity_cause(cwd, scope, home=None):
    """(cause, fix) when git user.email differs from the registry identity of the scope, else None."""
    ids = crow_lib.registry(home).get("identities") or {}
    want = ids.get(scope)
    want = want.get("email") if isinstance(want, dict) else want
    if not want:
        return None
    have = _git(cwd, "config", "user.email") or ""
    if have == want:
        return None

    def fix():
        _git(cwd, "config", "user.email", want)
        return f"set user.email for {scope} work"
    return "wrong git identity", fix


def repair(child_id, state=None, home=None, run=subprocess.run):
    """Fix every hub-side cause found in the child's tree. Returns (rc, report)."""
    entry = child(child_id, state)
    cwd = child_cwd(entry, home)
    if not cwd or not os.path.isdir(cwd):
        return 1, {"child": child_id, "fixed": [], "error": f"no working tree for {child_id}"}
    scope = project_row(entry.get("project"), home).get("scope") or ""
    found = [c for c in (hook_cause(cwd), identity_cause(cwd, scope, home)) if c]
    fixed, stopped = [], []
    for cause, fix in found:
        why = capped(child_id, cause, state)
        if why:
            stopped.append({"cause": cause, "why": why})
            continue
        fixed.append(log_fix(entry, cause, fix(), state))
    if fixed:
        text = "Fixed: " + "; ".join(f"{f['cause']} ({f['action']})" for f in fixed) + \
            ". Retry the step that failed."
        ok, err = send(entry, text, run, state)
        cc.note_event(child_id, f"supervisor fixed {', '.join(f['cause'] for f in fixed)}", state)
        if not ok:
            return 1, {"child": child_id, "fixed": fixed, "capped": stopped, "error": f"not sent: {err}"}
    report = {"child": child_id, "cwd": cwd, "fixed": fixed, "capped": stopped}
    if stopped and not fixed:
        report["next"] = "capped: reproduce and fix the cause yourself, or ask the owner"
        return CAPPED_EXIT, report
    return 0, report


# -- answer and ask --------------------------------------------------------------------------------

def answer(child_id, text, cause="", state=None, run=subprocess.run):
    """Send the child what the hub knows. Owner-only grants are refused; a capped cause sends nothing."""
    entry = child(child_id, state)
    act = owner_action(text)
    if act:
        return REFUSED_EXIT, {"child": child_id, "refused": act,
                              "next": f"{act} needs the owner's own OK: use `crow-supervise ask`"}
    if cause:
        why = capped(child_id, cause, state)
        if why:
            return CAPPED_EXIT, {"child": child_id, "capped": why,
                                 "next": "reproduce and fix the cause yourself, or ask the owner"}
        log_fix(entry, cause, "instruction: " + text[:200], state)
    ok, err = send(entry, text, run, state)
    cc.note_event(child_id, "supervisor: " + text[:80], state)
    return (0 if ok else 1), {"child": child_id, "sent": ok, **({} if ok else {"error": err})}


def ask(child_id, title, question, options=(), recommend=0, state=None, run=subprocess.run, summary=""):
    """One Nest Inbox ask naming the child; the owner's answer goes to the child's session."""
    entry = child(child_id, state)
    if not (entry.get("account") and entry.get("launch_pid")):
        return 1, {"child": child_id, "error": "child has no live launch: the answer would have nowhere to go"}
    crow = [os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow")), "ask", "post",
            "--title", title, "--summary", summary or f"Child {child_id} waits on this answer.",
            "--question", question, "--child", child_id,
            "--session", f"{entry['account']}:{entry['launch_pid']}", "--project", entry.get("project") or ""]
    for o in options:
        crow += ["--option", o]
    if recommend:
        crow += ["--recommend", str(recommend)]
    r = run(crow, capture_output=True, text=True, timeout=30, check=False)
    if r.returncode != 0:
        return 1, {"child": child_id, "error": (r.stderr or r.stdout).strip()}
    ask_id = (r.stdout.strip().split() or ["?"])[0]
    act = owner_action(f"{title} {question}")
    head = f"Refused: {act} needs the owner's own OK, and an approval relayed by an agent does not count. " \
        if act else ""
    ok, err = send(entry, f"{head}I asked the owner in the Nest Inbox (ask {ask_id}). "
                          "Their answer comes to this session; wait for it before that step.", run, state)
    cc.note_event(child_id, f"supervisor asked the owner ({ask_id})", state)
    return (0 if ok else 1), {"child": child_id, "ask": ask_id, "owner_action": act, "sent": ok,
                              **({} if ok else {"error": err})}


# -- fix-run ---------------------------------------------------------------------------------------

# Hub-side causes of a failed or blocked run, the text that names each one in its report, and the fix.
RUN_CAUSES = (
    ("sandbox start failure", re.compile(r"bwrap|uid map|CAP_SETFCAP|sandbox (failed|could not|did not) start", re.IGNORECASE)),
    ("busy checkout", re.compile(r"cwd_busy|already working in", re.IGNORECASE)),
    ("missing worktree", re.compile(r"git worktree add|needs --cwd|not a worktree marker|worktree .*(missing|does not exist)", re.IGNORECASE)),
)


def runs_ledger(home=None):
    """Run records by id (later lines with the same id merge into the first, like crow-runs)."""
    p = crow_lib.machine_dir(home) / "runs.jsonl"
    runs = {}
    for line in (p.read_text().splitlines() if p.is_file() else []):
        try:
            r = json.loads(line) if line.strip() else None
        except ValueError:
            continue
        if isinstance(r, dict) and r.get("run_id"):
            runs.setdefault(r["run_id"], {}).update(r)
    return runs


def run_chain(rec, runs):
    """The run and every run it resumes or continues, newest first."""
    chain, seen = [], set()
    while rec and rec["run_id"] not in seen:
        seen.add(rec["run_id"])
        chain.append(rec["run_id"])
        prev = rec.get("resumes") or rec.get("continues") or ""
        rec = next((r for k, r in runs.items() if prev and k.startswith(prev)), None)
    return chain


def run_cause(rec, text):
    """The hub-side cause of a run's failure, else None. A worktree that vanished counts as missing."""
    for cause, rx in RUN_CAUSES:
        if rx.search(text or ""):
            return cause
    if rec.get("cwd") and not os.path.isdir(rec["cwd"]):
        return "missing worktree"
    return None


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "run").lower()).strip("-")[:40] or "run"


def make_worktree(rec, home=None):
    """A worktree for the run under <repo>.wt/, on its own branch. Returns its path."""
    repo = project_row(rec.get("project"), home).get("path") or ""
    if not repo or not os.path.isdir(repo):
        raise RuntimeError(f"no registered checkout for project {rec.get('project')!r}")
    branch = slug(rec.get("logics_ref") or rec.get("label"))
    path = Path(f"{repo.rstrip('/')}.wt") / branch
    if (path / ".git").exists():
        return str(path)
    has = _git(repo, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}") is not None
    r = subprocess.run(["git", "-C", repo, "worktree", "add",
                        *([str(path), branch] if has else ["-b", branch, str(path), "HEAD"])],
                       capture_output=True, text=True, check=False)
    if r.returncode:
        raise RuntimeError(f"git worktree add failed: {r.stderr.strip()}")
    return str(path)


def runs_bin():
    return os.environ.get("CROW_RUNS_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow-runs"))


def run_report(run_id, run=subprocess.run):
    r = run([runs_bin(), "report", run_id], capture_output=True, text=True, timeout=60, check=False)
    return f"{r.stdout}\n{r.stderr}"


def fix_run(run_id, state=None, home=None, run=subprocess.run, report=None):
    """Fix a failed or blocked run's hub-side cause and start it again once on the same prompt.
    The same cause failing again in the run's chain goes to the owner as one Butler line."""
    runs = runs_ledger(home)
    recs = [r for k, r in runs.items() if run_id and k.startswith(run_id)]
    if len(recs) != 1:
        return 1, {"run": run_id, "error": f"{len(recs)} runs match {run_id!r}"}
    rec = recs[0]
    rid = rec["run_id"]
    text = report if report is not None else run_report(rid, run)
    cause = run_cause(rec, text)
    entry = {"id": rid, "project": rec.get("project") or ""}
    if not cause:
        return 1, {"run": rid, "cause": None,
                   "next": "no hub-side cause found: read the report, answer or ask the owner"}
    chain = set(run_chain(rec, runs))
    done = [f for f in fixes(state) if f.get("child") in chain and f.get("cause") == cause]
    if done:
        out = {"run": rid, "cause": cause, "capped": f"'{cause}' came back after a fix",
               "next": "the owner decides: one line went to Butler"}
        if any(f.get("action", "").startswith("asked the owner") for f in done):
            return CAPPED_EXIT, out
        crow = [os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow")), "ask", "post",
                "--title", f"Run {rid[:8]} blocked twice",
                "--summary", f"The supervisor fixed '{cause}' once and the run hit it again.",
                "--question", (f"{rec.get('label') or rid[:8]} failed twice on {cause}; the fix did not hold. "
                               f"Tell Butler 'relaunch run {rid[:8]}' to try again, or leave it."),
                "--child", rid, "--project", rec.get("project") or ""]
        r = run(crow, capture_output=True, text=True, timeout=30, check=False)
        if r.returncode != 0:
            return 1, {**out, "error": (r.stderr or r.stdout).strip()}
        log_fix(entry, cause, "asked the owner (ask " + (r.stdout.strip().split() or ["?"])[0] + ")", state)
        return CAPPED_EXIT, out
    cmd = [runs_bin(), "retry", rid, "--json"]
    if cause == "sandbox start failure":
        cmd.append("--no-isolate")
        action = "re-dispatched without --isolate"
    else:
        try:
            wt = make_worktree(rec, home)
        except RuntimeError as e:
            return 1, {"run": rid, "cause": cause, "error": str(e)}
        cmd += ["--cwd", wt]
        action = f"re-dispatched in worktree {wt}"
    r = run(cmd, capture_output=True, text=True, timeout=120, check=False)
    try:
        res = json.loads((r.stdout or "").strip().splitlines()[-1])
    except (ValueError, IndexError):
        res = {"ok": r.returncode == 0, "message": (r.stderr or r.stdout).strip()[:200]}
    if not res.get("ok"):
        return 1, {"run": rid, "cause": cause, "error": res.get("message") or "retry refused"}
    fix = log_fix(entry, cause, action, state)
    cc.note_event(rid, f"supervisor fixed {cause}: {action}", state)
    return 0, {"run": rid, "cause": cause, "fixed": fix, "retry": res.get("message") or ""}


# -- done ------------------------------------------------------------------------------------------

MAIN = ("main", "master")


def dirty_paths(cwd, ignore=()):
    """Uncommitted paths of a checkout, less those matching an `ignore` glob (generated files)."""
    out = subprocess.run(["git", "-C", cwd, "status", "--porcelain", "--untracked-files=all"],
                         capture_output=True, text=True, check=False).stdout
    paths = [ln[3:].split(" -> ")[-1].strip('"') for ln in out.splitlines() if len(ln) > 3]
    return [p for p in paths if not any(fnmatch.fnmatch(p, g) for g in ignore)]


def tree_state(cwd, branch=None, ignore=()):
    """{branch, dirty, ahead, pushed} of a checkout; None when it is not a git tree.

    `branch` is the child's recorded branch: it is judged instead of the checked-out one.
    `ignore`: globs of paths that never make the tree dirty (the registry's `filing_ignore`).
    ahead counts commits not in the base (origin main when present). pushed: the branch exists on origin."""
    cur = _git(cwd, "branch", "--show-current")
    if cur is None:
        return None
    branch = branch or cur
    dirty = bool(dirty_paths(cwd, ignore))
    ahead, pushed = 0, False
    if branch and branch not in MAIN:
        base = next((m for m in ("origin/main", "origin/master", *MAIN)
                     if _git(cwd, "rev-parse", "--verify", "-q", m)), None)
        cherry = _git(cwd, "cherry", base, branch) if base else None
        ahead = sum(1 for ln in (cherry or "").splitlines() if ln.startswith("+"))
        pushed = bool(_git(cwd, "rev-parse", "--verify", "-q", f"origin/{branch}"))
    return {"branch": branch, "dirty": dirty, "ahead": ahead, "pushed": pushed}


def mr_of(cwd, branch, run=subprocess.run):
    """(number, state) of the MR/PR whose source is `branch`, or None when none or no forge CLI answers."""
    for cmd, key in ((["glab", "mr", "list", "--all", "--source-branch", branch, "-F", "json"], "iid"),
                     (["gh", "pr", "list", "--state", "all", "--head", branch, "--json", "number,state"], "number")):
        try:
            r = run(cmd, capture_output=True, text=True, timeout=30, check=False, cwd=cwd)
            rows = json.loads(r.stdout or "[]") if r.returncode == 0 else []
        except (OSError, ValueError, subprocess.SubprocessError):
            continue
        if rows and isinstance(rows[0], dict) and rows[0].get(key):
            return rows[0][key], str(rows[0].get("state") or "").lower()
    return None


def first_sentence(text, limit=160):
    text = " ".join((text or "").split())
    m = re.search(r"(?<=[.!?])\s", text)
    text = text[:m.start()] if m else text
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def threads_line(entry, st, today=None, mr=None):
    today = today or datetime.now().strftime("%Y-%m-%d")
    where = st["branch"] or "detached"
    if where in MAIN:
        landed, nxt = "landed on main", "close it"
    elif mr and mr[1] == "merged":
        landed, nxt = f"MR !{mr[0]} merged", "close it"
    elif mr:
        landed, nxt = f"pushed to MR !{mr[0]}, not merged", f"get MR !{mr[0]} reviewed and merged"
    else:
        pushed = ", pushed" if st.get("pushed") else ""
        landed, nxt = f"{st['ahead']} commit(s) on {where}{pushed}, not on main", f"land {where}"
    end = f" (end state: {entry['end_state']})" if entry.get("end_state") else ""
    return f"- [ ] {today} [{entry.get('project') or '-'}] {first_sentence(entry.get('task') or entry['id'])}{end}: " \
           f"child {entry['id']} reports done, {landed} → {nxt}"


def file_under_crow(body, line):
    """Insert `line` at the end of the `## Crow` section (added when missing)."""
    lines = body.split("\n") if body else []
    start = next((i for i, ln in enumerate(lines) if ln.strip().lower() == "## crow"), None)
    if start is None:
        base = body.rstrip("\n")
        return (base + "\n\n" if base else "") + "## Crow\n" + line + "\n"
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    at = end
    while at > start + 1 and not lines[at - 1].strip():
        at -= 1
    lines.insert(at, line)
    return "\n".join(lines) if body.endswith("\n") else "\n".join(lines) + "\n"


def done(child_id, state=None, home=None, run=subprocess.run, threads=None, proc="/proc"):
    """Check a done report against the tree; file it in Open Threads, or reopen on dirty work.
    A session whose launch still runs (wrapped, idle at its prompt) stays live as idle (item_472):
    the owner can still message it, and the refresh ends it once the process is gone."""
    entry = child(child_id, state)
    cwd = child_cwd(entry, home)
    row = project_row(entry.get("project"), home)
    ignore = tuple(row.get("filing_ignore") or ())
    st = tree_state(cwd, entry.get("branch"), ignore) if cwd and os.path.isdir(cwd) else None
    if st is None:
        return 1, {"child": child_id, "error": f"no git tree at {cwd or '?'}"}
    main_path = row.get("path") or cwd
    main_st = st if os.path.realpath(main_path) == os.path.realpath(cwd) else (tree_state(main_path, None, ignore) or {})
    dirty_main = (main_st.get("branch") in MAIN and main_st.get("dirty"))
    if dirty_main or st["dirty"]:
        where = "main" if dirty_main else st["branch"]
        text = (f"Not filed: uncommitted changes on {where}. Commit them on a branch "
                "(never on main for work repos), or ask the owner what to keep, then report done again.")
        with cc._locked(state) as doc:
            e = doc["children"].get(child_id)
            if e:
                cc._set(e, "reopened", f"reopened: dirty {where} ({now_iso()})")
        ok, err = send(entry, text, run, state)
        return REOPENED_EXIT, {"child": child_id, "filed": False, "dirty": where, "sent": ok,
                               **({} if ok else {"error": err})}
    mr = mr_of(cwd, st["branch"], run) if st["branch"] not in MAIN and st["ahead"] else None
    line = threads_line(entry, st, mr=mr)
    path = Path(threads) if threads else crow_lib.crow_path("threads", home=home)
    path.parent.mkdir(parents=True, exist_ok=True)
    body = path.read_text() if path.exists() else ""
    path.write_text(file_under_crow(body, line))
    with cc._locked(state) as doc:
        e = doc["children"].get(child_id)
        if e:
            pid = e.get("launch_pid")
            if not pid and e.get("kind") == "session":
                pid = cc.find_launch(child_id, proc)  # as _refresh_session finds a launch not seen yet
                if pid:
                    e["launch_pid"] = pid
            if e.get("kind") == "session" and pid and os.path.isdir(os.path.join(proc, str(pid))):
                cc._set(e, "idle", f"filed in Open Threads, idle at its prompt ({now_iso()})")
            else:
                cc._set(e, "done", f"filed in Open Threads ({now_iso()})", live=False)
            e["filed"] = line
            e.pop("notice", None)  # the supervisor just handled it: no idle event for a filed child
    return 0, {"child": child_id, "filed": True, "line": line, "tree": st}


# -- tick: limit resume ----------------------------------------------------------------------------

def resume_cmd(entry, cwd):
    """The command that reopens a limit-cut child in its own cwd and conversation."""
    return [os.environ.get("CROW_CDX", "cdx"), entry["account"], "--dir", cwd, "--resume", entry["conversation_id"]]


def open_resume(entry, cwd):
    """Reopen the child in a terminal window like `crow term`: rc 0 once the window opened."""
    import crow_term
    env = {**crow_term.clean_env(), "CROW_CHILD_ID": entry["id"], "CROW_SESSION_ACCOUNT": entry["account"]}
    try:
        out = crow_term.open_window(resume_cmd(entry, cwd), f"crow · {entry.get('project')} (resumed)", cwd, env)
    except (OSError, subprocess.CalledProcessError):
        return 1
    return 0 if out == "opened" else 1


def tick(state=None, home=None, run=subprocess.run, now=None, proc="/proc", opener=open_resume):
    """Resume every child whose usage window reset. Returns {"ran": [{id, rc}]}."""
    now = now or time.time()
    out = []
    for entry in list(cc.read(state)["children"].values()):
        if not entry.get("live") or entry.get("state") != "limit":
            continue
        reset = entry.get("reset_at")
        if not reset or reset > now:
            continue
        cwd = child_cwd(entry, home)
        note = ""
        row = project_row(entry.get("project"), home)
        main_path = row.get("path")
        ignore = tuple(row.get("filing_ignore") or ())
        mst = tree_state(main_path, None, ignore) if main_path and os.path.isdir(main_path) else None
        if mst and mst["branch"] in MAIN and mst["dirty"]:
            note = " Main has uncommitted changes: move them to a branch before anything else."
        pid = entry.get("launch_pid")
        if pid and os.path.isdir(os.path.join(proc, str(pid))):
            ok, _ = send(entry, "Your usage window reset: continue the task." + note, run, state)
            rc = 0 if ok else 1
        elif entry.get("conversation_id") and cwd:
            rc = opener(entry, cwd)
        else:
            continue
        out.append({"id": entry["id"], "rc": rc})
        if rc == 0:
            with cc._locked(state) as doc:
                e = doc["children"].get(entry["id"])
                if e:
                    e.pop("reset_at", None)
                    if not (pid and os.path.isdir(os.path.join(proc, str(pid)))):
                        e.pop("launch_pid", None)
                    cc._set(e, "working", f"resumed after the limit reset ({now_iso()})")
    try:
        import crow_threads
        dropped = crow_threads.daily(home)
    except (OSError, ValueError, ImportError):  # the sweep never fails on the reconcile
        dropped = None
    return {"ran": out, **({"threads_dropped": dropped} if dropped is not None else {})}
