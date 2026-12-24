"""Supervisor actions on children (item_414): unblock, answer, relay owner decisions, check done, resume.

The supervisor agent (crow-core, item_412) calls `crow-supervise <verb>` instead of improvising:
- repair: fixes hub-side causes in the child's tree (missing commit hook, wrong git identity),
  logs each fix and tells the child to retry;
- answer: sends the child what the hub already knows; refuses text that grants an owner-only action;
- ask: product, design or autonomy-table decisions become one Nest Inbox ask naming the child;
  the owner's answer goes back to that child (crow ask --child --session);
- done: checks a child's done report against its end state and files it in Open Threads;
  a dirty main reopens the child instead;
- failure: classes a run that failed and takes its path (item_531): code reruns a hub-side cause, the
  supervisor repairs a red, blocked or question run once, a second failure goes to the Inbox;
- repair-run: that one repair, the run again on its branch with the cause in its prompt;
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
import crow_away
import crow_children as cc
import crow_lib
import crow_proc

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
    return [f for f in _jsonl(fixes_path(state)) if child is None or f.get("child") == child]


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
    """One Nest Inbox ask naming the child; the owner's answer goes to the child's session. An ended run has
    none: its answer goes on its item or starts one fresh run, and core gives back the ask it already filed."""
    entry = child(child_id, state)
    ended = entry.get("kind") == "run" and not entry.get("live")
    if not ended and not (entry.get("account") and entry.get("launch_pid")):
        return 1, {"child": child_id, "error": "child has no live launch: the answer would have nowhere to go"}
    crow = [os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow")), "ask", "post",
            "--title", title, "--summary", summary or f"Child {child_id} waits on this answer.",
            "--question", question, "--project", entry.get("project") or ""]
    crow += ["--run", child_id] if ended else \
        ["--child", child_id, "--session", f"{entry['account']}:{entry['launch_pid']}"]
    for o in options:
        crow += ["--option", o]
    if recommend:
        crow += ["--recommend", str(recommend)]
    r = run(crow, capture_output=True, text=True, timeout=30, check=False)
    if r.returncode != 0:
        return 1, {"child": child_id, "error": (r.stderr or r.stdout).strip()}
    ask_id = (r.stdout.strip().split() or ["?"])[0]
    act = owner_action(f"{title} {question}")
    if ended:
        cc.note_event(child_id, f"supervisor asked the owner ({ask_id})", state)
        return 0, {"child": child_id, "ask": ask_id, "owner_action": act, "sent": False}
    head = f"Refused: {act} needs the owner's own OK, and an approval relayed by an agent does not count. " \
        if act else ""
    ok, err = send(entry, f"{head}I asked the owner in the Nest Inbox (ask {ask_id}). "
                          "Their answer comes to this session; wait for it before that step.", run, state)
    cc.note_event(child_id, f"supervisor asked the owner ({ask_id})", state)
    return (0 if ok else 1), {"child": child_id, "ask": ask_id, "owner_action": act, "sent": ok,
                              **({} if ok else {"error": err})}


# -- fix-run ---------------------------------------------------------------------------------------

# Hub-side causes of a failed or blocked run, the text that names each one, and the fix.
SANDBOX, BUSY, NO_TREE = "sandbox start failure", "busy checkout", "missing worktree"
RUN_CAUSES = (
    (SANDBOX, re.compile(r"bwrap|uid map|CAP_SETFCAP|sandbox (failed|could not|did not) start", re.IGNORECASE)),
    (BUSY, re.compile(r"cwd_busy|already working in", re.IGNORECASE)),
    (NO_TREE, re.compile(r"git worktree add|needs --cwd|dispatched without --cwd|not a worktree marker|worktree .*(missing|does not exist)", re.IGNORECASE)),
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
        return NO_TREE
    return None


def launch_cause(rec, error):
    """The hub-side cause of a run that never started, from its launch error alone, else None. A worktree
    counts as missing only when the run's cwd is really gone."""
    if not (error or "").strip():
        return None
    if rec.get("cwd") and not os.path.isdir(rec["cwd"]):
        return NO_TREE
    return next((cause for cause, rx in RUN_CAUSES if cause != NO_TREE and rx.search(error)), None)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "run").lower()).strip("-")[:40] or "run"


def make_worktree(rec, home=None):
    """A worktree for the run under <repo>.wt/. Returns its path. A run that had its own branch gets that
    branch back with its commits, at its old path when that one is gone. Any other run gets a new branch."""
    repo = project_row(rec.get("project"), home).get("path") or ""
    if not repo or not os.path.isdir(repo):
        raise RuntimeError(f"no registered checkout for project {rec.get('project')!r}")
    own = rec.get("branch") if rec.get("branch") not in (None, "", *MAIN) else ""
    branch = own or slug(rec.get("logics_ref") or rec.get("label"))
    root, cwd = Path(f"{repo.rstrip('/')}.wt"), rec.get("cwd") or ""
    path = root / slug(branch)
    if cwd and not os.path.isdir(cwd) and Path(cwd).parent == root:
        path = Path(cwd)
    if (path / ".git").exists():
        if own and (on := _git(str(path), "branch", "--show-current")) != own:
            raise RuntimeError(f"{path} is on {on or 'no branch'}, not on the run's branch {own}")
        return str(path)
    has = _git(repo, "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}") is not None
    if own and not has:
        raise RuntimeError(f"the run's branch {own} is gone: its commits must be found first")
    if cwd and not os.path.isdir(cwd):
        _git(repo, "worktree", "remove", "--force", cwd)  # git still holds the branch for the folder that is gone
    r = subprocess.run(["git", "-C", repo, "worktree", "add",
                        *([str(path), branch] if has else ["-b", branch, str(path), "HEAD"])],
                       capture_output=True, text=True, check=False)
    if r.returncode:
        raise RuntimeError(f"git worktree add failed: {r.stderr.strip()}")
    return str(path)


def is_personal(rec, home=None):
    """Code starts runs and makes branches by itself in personal repos only."""
    return project_row(rec.get("project"), home).get("scope") == "personal"


# Classes of a failed run (item_531). limit: crow-runs requeues it; hub: the run never started, and code
# reruns it once in a personal repo (fix_run); a sandbox failure always goes to the supervisor. red, blocked, question: the supervisor repairs it once (repair_run).
HUB, LIMIT, RED, BLOCKED, QUESTION = "hub", "limit", "red", "blocked", "question"
BY_CODE, BY_SUPERVISOR, BY_OWNER = "code", "supervisor", "inbox"
LAND_LABEL = "land-"  # runs of the land stage: it repairs and drafts them itself (item_529)
REPEAT_DAYS = 7
RED_TEST = re.compile(r"\b(?:FAILED|ERROR) (\S+::\S+)|--- FAIL: (\S+)", re.MULTILINE)
NONE_RED = r"(?<!\b0 )(?<!\bno )"  # "0 failed", "no failures" and "0 tests failed" are green
RED_WORDS = re.compile(NONE_RED + r"\b(tests?|checks?|lint|build)\b[^.\n]{0,40}" + NONE_RED
                       + r"\b(red|fail(s|ed|ing|ures?)?)\b", re.IGNORECASE)


def classify(rec, state, text="", signals=(), commits=0, launch=""):
    """(class, cause) of an ended run, or None when it did not fail. Only the launch error names a hub-side
    cause: a report or a signal that mentions a worktree or bwrap must not rerun the run."""
    raised = [x for x in signals if x.get("level") in (BLOCKED, QUESTION)]
    last = raised[-1] if raised else None
    if state == "limit":
        return LIMIT, "usage limit"
    if state == "budget":
        return BLOCKED, "budget cut"
    if state == "stuck":
        return BLOCKED, "stopped by the watchdog: no activity"
    if state == "done" and not (last and last["level"] == BLOCKED and not commits):
        return None
    if state not in ("done", "failed"):
        return None  # stopped by hand
    said = last.get("text", "") if last else ""
    if state == "failed" and (hub := launch_cause(rec, launch)):
        return HUB, hub
    if last:
        return last["level"], first_sentence(said) or "no reason given"
    if m := RED_TEST.search(text or ""):
        return RED, f"test {m.group(1) or m.group(2)} fails"
    if RED_WORDS.search(text or ""):
        return RED, "tests or checks are red"
    return BLOCKED, "failed with no known cause"


def cause_key(cause):
    """The words of a cause without ids and numbers, so two runs with the same cause compare equal."""
    return " ".join(re.sub(r"\b[0-9a-f]*\d[0-9a-f]*\b", "", (cause or "").lower()).split())


def failures(state=None):
    return _jsonl(sup_dir(state) / "failures.jsonl")


def log_failure(rec, cls, cause, chain, state=None, now=None):
    """Append one failure. follow_up is set the first time a cause comes back in another chain within a week."""
    now = now or datetime.now(UTC)
    key, project = cause_key(cause), rec.get("project") or ""
    same = [f for f in failures(state)
            if f.get("key") == key and f.get("project") == project and f.get("run") not in chain
            and (at := cc._parse(f.get("at"))) and (now - at).total_seconds() < REPEAT_DAYS * 86400]
    f = {"at": now.isoformat(timespec="seconds"), "run": rec["run_id"], "project": project,
         "label": rec.get("label") or "", "class": cls, "cause": cause, "key": key,
         "follow_up": bool(same) and cls != LIMIT and not any(x.get("follow_up") for x in same)}
    p = sup_dir(state) / "failures.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "a") as fh:
        fh.write(json.dumps(f) + "\n")
    return f


def _jsonl(path):
    out = []
    for ln in (path.read_text().splitlines() if path.is_file() else []):
        try:
            f = json.loads(ln)
        except ValueError:
            continue
        if isinstance(f, dict):
            out.append(f)
    return out


def away_key(rec, runs):
    """What away mode counts repairs by: the run's branch, else the first run of its chain."""
    return rec.get("branch") or f"run-{run_chain(rec, runs)[-1][:8]}"


def second_failure(rec, cause, runs, state=None, run=subprocess.run, home=None):
    """The Inbox ask of a chain that failed again after its one repair, or None when it had no repair.
    It names both causes and is posted once per chain. A fix logged on this very run is its own restart,
    still going: exit 0 and nothing is posted. Except a restart that gave no answer and left no run: an error."""
    chain = set(run_chain(rec, runs)) | {rec["run_id"]}
    done = [f for f in fixes(state) if f.get("child") in chain]
    if not done:
        return None
    rid, first = rec["run_id"], done[0]
    out = {"run": rid, "cause": cause, "capped": f"failed again after the repair of '{first['cause']}'",
           "next": "the owner decides: the ask is in the Inbox"}
    if any(f.get("action", "").startswith("asked the owner") for f in done):
        return CAPPED_EXIT, out
    if own := next((f for f in done if f.get("child") == rid), None):
        if NO_ANSWER in own["action"] and not any(rid in run_chain(r, runs)[1:] for r in runs.values()):
            return 1, {"run": rid, "cause": cause, "error": "its restart gave no answer and no new run is on record: "
                                                            f"check `crow runs`, then `crow-runs retry {rid[:8]}`"}
        return 0, {"run": rid, "cause": cause, "next": f"already restarted: {own['action']}"}
    how = f"crow-supervise repair-run --id {rid[:8]} --text '...'"
    if crow_away.failed(rec.get("project") or "", away_key(rec, runs), cause, f"run:{rid}", how, home) == "wake":
        return 0, {"run": rid, "cause": cause, "next": "away mode: the butler has it (runbooks/away-mode.md)"}
    name = rec.get("label") or rid[:8]
    crow = [os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow")), "ask", "post",
            "--title", f"Run {rid[:8]} failed twice",
            "--summary", (f"{name} failed, was repaired once and failed again. "
                          f"First cause (run {first['child'][:8]}): {first['cause']}. "
                          f"Second cause (run {rid[:8]}): {cause}. "
                          f"Reports: crow runs report {first['child'][:8]}, crow runs report {rid[:8]}."),
            "--question", f"Relaunch {name}? Tell Butler 'relaunch run {rid[:8]}' to try again, or leave it.",
            "--child", rid, "--project", rec.get("project") or ""]
    r = run(crow, capture_output=True, text=True, timeout=30, check=False)
    if r.returncode != 0:
        return 1, {**out, "error": (r.stderr or r.stdout).strip()}
    log_fix({"id": rid, "project": rec.get("project")}, cause,
            "asked the owner (ask " + (r.stdout.strip().split() or ["?"])[0] + ")", state)
    return CAPPED_EXIT, out


def failure(rec, run_state, state=None, home=None, run=subprocess.run, report=None, signals=(), commits=0,
            launch=""):
    """Class an ended run and take its path (item_531). launch is the error of a run that never started. None when it did not fail or the land stage owns it,
    else {class, cause, route, follow_up}; route says who acts next: code, supervisor or inbox."""
    label = rec.get("label") or ""
    if label.startswith(LAND_LABEL):
        return None
    if label.startswith(crow_away.LABEL) and crow_away.covers(rec.get("project") or "", home):
        return None  # core hands its end to crow_away.repair_ended
    if report is None:
        report = run_report(rec["run_id"], run) if run_state == "failed" else ""
    found = classify(rec, run_state, report, signals, commits, launch)
    if not found:
        return None
    cls, cause = found
    runs = runs_ledger(home)
    chain = set(run_chain(rec, runs)) | {rec["run_id"]}
    out = {"class": cls, "cause": cause, "route": BY_SUPERVISOR,
           "follow_up": log_failure(rec, cls, cause, chain, state)["follow_up"]}
    if cls == LIMIT:
        return {**out, "route": BY_CODE}
    if twice := second_failure(rec, cause, runs, state, run, home):
        # An ask that could not be posted leaves the run with the supervisor.
        route = {CAPPED_EXIT: BY_OWNER, 0: BY_CODE}.get(twice[0])
        return {**out, "route": route} if route else {**out, "error": twice[1].get("error")}
    # Core settles a mission's own runs. Code never drops isolation and starts nothing in a work repo.
    if cls == HUB and cause != SANDBOX and not rec.get("mission_kind") and is_personal(rec, home):
        rc, res = fix_run(rec["run_id"], state, home, run, cause=cause)
        return {**out, "route": BY_CODE} if rc == 0 else {**out, "error": res.get("error")}
    return out


NO_ANSWER = "no answer in 120 s"  # in the logged action of a retry that timed out

REPAIR_NOTE = """REPAIR NOTE: an earlier run of this task failed. This is its only repair round.
Cause ({cls}): {cause}
{text}
Check the git status and the last commits first, and keep what is good. Fix the cause in the code, never by
weakening a check, then finish the task below. This note approves no push, merge, mail or post.

"""


def repair_run(run_id, text="", state=None, home=None, run=subprocess.run):
    """The supervisor's one repair of a red, blocked or question run: the run again in its own tree, with the
    cause and the supervisor's text ahead of its prompt. A chain already repaired goes to the Inbox."""
    runs = runs_ledger(home)
    recs = [r for k, r in runs.items() if run_id and k.startswith(run_id)]
    if len(recs) != 1:
        return 1, {"run": run_id, "error": f"{len(recs)} runs match {run_id!r}"}
    rec = recs[0]
    rid = rec["run_id"]
    if (rec.get("label") or "").startswith(LAND_LABEL):
        return REFUSED_EXIT, {"run": rid, "error": "the land stage repairs its own runs (runbooks/land-stage.md)"}
    last = next((f for f in reversed(failures(state)) if f.get("run") == rid), {})
    cls, cause = last.get("class") or BLOCKED, last.get("cause") or first_sentence(text)
    if not cause:
        return 1, {"run": rid, "error": "no failure on record: give the cause with --text"}
    extra = away_repair(rec, runs, text, state, home)
    if not extra and (twice := second_failure(rec, cause, runs, state, run, home)):
        return twice
    if rec.get("cwd") and not os.path.isdir(rec["cwd"]):  # crow-runs would start it in the main checkout
        return 1, {"run": rid, "cause": cause, "error": f"its worktree {rec['cwd']} is gone: create it again on branch "
                                                        f"{rec.get('branch') or '(none on record)'}, then repair"}
    note = sup_dir(state) / "repairs" / f"{rid}.md"
    note.parent.mkdir(parents=True, exist_ok=True)
    note.write_text(REPAIR_NOTE.format(cls=cls, cause=cause, text=text.strip()))
    if not extra:
        return _repair(rec, cause, note, "repaired once with the cause in the prompt", state, run)
    # Logged first: a start that gives no answer still counts, so the cap holds.
    name, period = crow_away.project(rec["project"], home)["name"], crow_away.active(home)
    crow_away.log("repair", home, period=period, project=name, branch=extra, run=rid, text=crow_away.oneline(text))
    rc, res = _repair(rec, cause, note, "repaired again by the butler in away mode", state, run)
    if rc == 0 or any(f.get("child") == rid for f in fixes(state)):  # a retry with no answer may have started
        return rc, res
    err = crow_away.oneline(res["error"])
    crow_away.log("repair-end", home, period=period, project=name, branch=extra, run=rid, status="not started", cause=err)
    if crow_away.left(name, extra, home):
        return rc, res
    return second_failure(rec, f"{cause}; its last repair did not start: {err}", runs, state, run, home) or (rc, res)


def _repair(rec, cause, note, action, state, run):
    rc, out = _retry(rec, cause, ["--note-file", str(note)], action, state, run)
    if rc == 0:  # the repair answers the run's open question: an Inbox ask left open could start it twice
        run([os.environ.get("CROW_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow")), "ask", "cancel",
             f"run:{rec['run_id']}"], capture_output=True, text=True, timeout=30, check=False)
    return rc, out


def away_repair(rec, runs, text, state=None, home=None):
    """The branch key when the butler may repair this chain once more: away mode covers the project, the run woke
    the butler, new instructions are given, no repair of this run was started (a refused start is none) and the cap
    is not reached. Else ""."""
    name, key = rec.get("project") or "", away_key(rec, runs)
    if not (os.environ.get("CROW_BUTLER_TURN") and text.strip() and crow_away.covers(name, home)):
        return ""
    name, rid = crow_away.project(name, home)["name"], rec["run_id"]
    mine = crow_away.rows(home, crow_away.active(home)["id"])
    last = crow_away.last_row(mine, name, key)
    woke = (last.get("kind") == "wake" and last.get("key") == f"run:{rid}"
            or crow_away.not_started(last) and last.get("run") == rid)
    return key if woke and crow_away.left(name, key, home) and not any(f.get("child") == rid for f in fixes(state)) else ""


def _retry(rec, cause, flags, action, state, run):
    """`crow-runs retry` of rec, logged as the one fix of its chain. A retry that gives no answer in time may
    have started the run, so it counts as the fix too."""
    rid = rec["run_id"]
    try:
        r = run([runs_bin(), "retry", rid, "--json", *flags], capture_output=True, text=True, timeout=120, check=False)
    except subprocess.TimeoutExpired:
        log_fix({"id": rid, "project": rec.get("project") or ""}, cause, f"{action} ({NO_ANSWER})", state)
        return 1, {"run": rid, "cause": cause, "error": "the retry gave no answer in 120 s and counts as the one repair: "
                                                        "look for the new run in `crow runs`"}
    try:
        res = json.loads((r.stdout or "").strip().splitlines()[-1])
    except (ValueError, IndexError):
        res = {"ok": r.returncode == 0, "message": (r.stderr or r.stdout).strip()[:200]}
    if not res.get("ok"):
        return 1, {"run": rid, "cause": cause, "error": res.get("message") or "retry refused"}
    fix = log_fix({"id": rid, "project": rec.get("project") or ""}, cause, action, state)
    cc.note_event(rid, f"supervisor fixed {cause}: {action}", state)
    return 0, {"run": rid, "cause": cause, "fixed": fix, "retry": res.get("message") or ""}


def runs_bin():
    return os.environ.get("CROW_RUNS_BIN", str(Path(crow_lib.ENGINE) / "bin" / "crow-runs"))


def run_report(run_id, run=subprocess.run):
    r = run([runs_bin(), "report", run_id], capture_output=True, text=True, timeout=60, check=False)
    return f"{r.stdout}\n{r.stderr}"


def fix_run(run_id, state=None, home=None, run=subprocess.run, report=None, cause=None):
    """Fix a failed run's hub-side cause and start it again once on the same prompt, in a personal repo only.
    Any second failure in the run's chain goes to the owner as one Inbox ask."""
    runs = runs_ledger(home)
    recs = [r for k, r in runs.items() if run_id and k.startswith(run_id)]
    if len(recs) != 1:
        return 1, {"run": run_id, "error": f"{len(recs)} runs match {run_id!r}"}
    rec = recs[0]
    rid = rec["run_id"]
    if not is_personal(rec, home):
        return REFUSED_EXIT, {"run": rid, "error": f"{rec.get('project')} is not a personal repo: code starts nothing there. "
                                                   "Read the report, then use repair-run"}
    if not cause:
        text = report if report is not None else run_report(rid, run)
        cause = None if RED_TEST.search(text) else run_cause(rec, text)
    if not cause:
        return 1, {"run": rid, "cause": None,
                   "next": "no hub-side cause found: read the report, answer or ask the owner"}
    if twice := second_failure(rec, cause, runs, state, run, home):
        return twice
    if cause == SANDBOX:
        return _retry(rec, cause, ["--no-isolate"], "re-dispatched without --isolate", state, run)
    try:
        wt = make_worktree(rec, home)
    except RuntimeError as e:
        return 1, {"run": rid, "cause": cause, "error": str(e)}
    return _retry(rec, cause, ["--cwd", wt], f"re-dispatched in worktree {wt}", state, run)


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
                pid = cc.find_launch(child_id, proc, e.get("retired_pids") or ())  # as _refresh_session finds a launch not seen yet
                if pid:
                    e["launch_pid"] = pid
            if e.get("kind") == "session" and crow_proc.exists(pid, proc):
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
        if crow_proc.exists(pid, proc):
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
                    if not crow_proc.exists(pid, proc):
                        e.pop("launch_pid", None)
                    cc._set(e, "working", f"resumed after the limit reset ({now_iso()})")
    try:
        import crow_threads
        dropped = crow_threads.daily(home)
    except (OSError, ValueError, ImportError):  # the sweep never fails on the reconcile
        dropped = None
    return {"ran": out, **({"threads_dropped": dropped} if dropped is not None else {})}
