"""Where a run that started in the main checkout committed (item_550).

The ledger knows the folder a run started in. A run started in the main checkout often commits in a worktree
of its own: its transcript names the folder of each commit command, and git says which branch is there."""
import json
import os
import re
import subprocess
from datetime import datetime

WORD = r"(\"[^\"]+\"|'[^']+'|[^\s;&|)]+)"
AT = r"(?:^|[;&|(\n]\s*)"  # where a command starts: a quoted "git commit" in a grep is none
COMMIT = re.compile(AT + r"(?:\w+=\S*\s+)*(?:rtk\s+(?:bypass\s+|proxy\s+)?)?git\b((?:\s+-[Cc]\s+" + WORD + r"|\s+-{1,2}[\w-]+(?:=\S+)?)*)\s+(?:commit|cherry-pick)\b")
CD = re.compile(AT + r"cd\s+" + WORD)
DASH_C = re.compile(r"-C\s+" + WORD)
VAR = re.compile(r"(?:^|[;&|(\n\s])(\w+)=" + WORD)
MAINS = ("main", "master")


def git(cwd, *args):
    try:
        r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=False)
    except OSError:
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def commit_dirs(paths):
    """The folders the transcripts' commit commands ran in, in order."""
    out = []
    for path in paths:
        try:
            lines = open(path, encoding="utf-8", errors="replace")  # noqa: SIM115 (closed below)
        except OSError:
            continue
        with lines:
            for line in lines:
                if "commit" not in line and "cherry-pick" not in line:
                    continue
                try:
                    row = json.loads(line)
                except ValueError:
                    continue
                content = (row.get("message") or {}).get("content") if isinstance(row, dict) else None
                for block in content if isinstance(content, list) else []:
                    cmd = (block.get("input") or {}).get("command") if isinstance(block, dict) and block.get("type") == "tool_use" else None
                    if not isinstance(cmd, str):
                        continue
                    for m in COMMIT.finditer(cmd):
                        at = row.get("cwd") or "/"
                        own = {k: v.strip("\"'") for k, v in VAR.findall(cmd[:m.start()])}
                        for go in CD.findall(cmd[:m.start() + 1]) + DASH_C.findall(m.group(1)):
                            go = re.sub(r"\$\{?(\w+)\}?", lambda v, own=own: own.get(v.group(1), v.group(0)), go.strip("\"'"))
                            at = os.path.join(at, go)
                        out.append(os.path.normpath(at))
    return list(dict.fromkeys(out))


def commits_between(cwd, main, start, end):
    """The commits of cwd's branch off main written between start and end (epochs), newest first. A rebase
    keeps the author date."""
    rows = (r.split(" ", 1) for r in git(cwd, "log", "--no-merges", "--format=%at %h %s", f"{main}..HEAD").splitlines())
    return [line for at, line in rows if start <= int(at) <= end]


def epoch(iso):
    try:
        return int(datetime.fromisoformat(iso).timestamp())
    except (TypeError, ValueError):
        return None


def where(repo, transcripts, started_at, ended_at):
    """Where the run committed: {"cwd", "branch"} for a worktree, {} for the main checkout itself or nowhere
    git can still show, {"unclear": why} when it cannot be told."""
    if not transcripts:
        return {"unclear": "it started in the main checkout and its transcript is gone, so its branch is not known"}
    dirs = commit_dirs(transcripts)
    if not dirs:
        return {"none": True}
    start, end = epoch(started_at), epoch(ended_at)
    if start is None or end is None:
        return {"unclear": "its start or end time is not known"}
    common = os.path.realpath(os.path.join(repo, git(repo, "rev-parse", "--git-common-dir") or ".git"))
    found, on_main, gone = {}, False, []
    for d in dirs:
        top = git(d, "rev-parse", "--show-toplevel") if os.path.isdir(d) else ""
        if not top:
            gone.append(d)
            continue
        if os.path.realpath(os.path.join(top, git(top, "rev-parse", "--git-common-dir"))) != common:
            continue  # another repository
        branch = git(top, "branch", "--show-current")
        if branch in MAINS:
            on_main = True
            continue
        main = next((b for b in MAINS if git(repo, "rev-parse", "--verify", "-q", b)), "")
        if branch and main and commits_between(top, main, start, end):
            found[branch] = top
    if len(found) == 1:
        branch, top = next(iter(found.items()))
        return {"cwd": top, "branch": branch}
    if found:
        return {"unclear": "its commits are on several branches: " + ", ".join(sorted(found))}
    if on_main:
        return {}
    if gone:
        return {"unclear": "the folder it committed in is gone: " + ", ".join(os.path.basename(d) for d in gone)}
    return {"none": True}  # its branch landed, or it committed in another repository
