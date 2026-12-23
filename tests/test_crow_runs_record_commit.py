"""crow-runs commits the final run record on the run's branch (item_509)."""
import importlib.machinery
import importlib.util
import os
import subprocess

import pytest
from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_record_commit", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_record_commit", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)

DOC = "logics/backlog/item_007_demo.md"
TEXT = "## item_007_demo - Demo\n\n# Problem\n- One.\n\n# Notes\n- Two.\n"

# Stands in for logics-manager: one Executions row per run id, updated in place.
FAKE = """#!/usr/bin/env python3
import pathlib, sys
a = sys.argv
ref, rid, state = a[3], a[a.index("--run-id") + 1], a[a.index("--state") + 1]
doc = next(pathlib.Path("logics").rglob(ref + "*.md"))
lines = doc.read_text().rstrip("\\n").split("\\n")
if "# Executions" not in lines:
    lines += ["", "# Executions", "| Run id | State |", "| --- | --- |"]
lines = [x for x in lines if not x.startswith(f"| {rid} ")] + [f"| {rid} | {state} |"]
doc.write_text("\\n".join(lines) + "\\n")
"""


def git(cwd, *a):
    return subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def wt(tmp_path, monkeypatch):
    """A run worktree on branch run-1 of a personal repo, with a fake logics-manager on PATH."""
    tools = tmp_path / "tools"
    tools.mkdir()
    (tools / "logics-manager").write_text(FAKE)
    (tools / "logics-manager").chmod(0o755)
    monkeypatch.setenv("PATH", f"{tools}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    repo = tmp_path / "proj"
    (repo / DOC).parent.mkdir(parents=True)
    git(repo, "init", "-q", "-b", "main")
    git(repo, "config", "user.email", "t@example.com")
    git(repo, "config", "user.name", "t")
    (repo / DOC).write_text(TEXT)
    (repo / "a.txt").write_text("a\n")
    git(repo, "add", ".")
    git(repo, "commit", "-qm", "base")
    tree = tmp_path / "proj.wt" / "run-1"
    git(repo, "worktree", "add", "-q", "-b", "run-1", str(tree))
    monkeypatch.setattr(cr, "STATE", tmp_path / "state")
    monkeypatch.setattr(cr, "EVENTS", tmp_path / "state" / "ev.jsonl")
    scope(monkeypatch, repo, "personal")
    return tree


def scope(monkeypatch, repo, name):
    monkeypatch.setattr(cr, "REG", {"projects": [{"name": "proj", "scope": name, "path": str(repo)}]})


def rec(cwd, **more):
    return {"run_id": "r1", "project": "proj", "label": "demo", "cwd": str(cwd), "logics_ref": "item_007", **more}


def subjects(cwd):
    return git(cwd, "log", "--format=%s", "main..HEAD").splitlines()


def test_final_record_is_committed_alone_and_leaves_a_clean_worktree(wt):  # AC1
    cr.record_run(rec(wt), "running")
    assert git(wt, "status", "--porcelain") and not subjects(wt)
    cr.record_run(rec(wt), "done")
    assert git(wt, "status", "--porcelain") == ""
    assert subjects(wt) == ["chg[MD]: item_007 run record"]
    assert git(wt, "show", "--format=", "--name-only", "HEAD") == DOC
    assert "| r1 | succeeded |" in git(wt, "show", f"HEAD:{DOC}")


def test_other_files_stay_out_of_the_record_commit(wt):  # AC1
    (wt / "a.txt").write_text("half done\n")
    git(wt, "add", "a.txt")
    cr.record_run(rec(wt), "failed")
    assert git(wt, "show", "--format=", "--name-only", "HEAD") == DOC
    assert git(wt, "status", "--porcelain") == "M  a.txt"


def test_doc_changed_before_the_record_is_not_committed(wt):
    (wt / DOC).write_text(TEXT.replace("Two.", "Half a note."))
    cr.record_run(rec(wt), "done")
    assert not subjects(wt)
    assert "| r1 | succeeded |" in (wt / DOC).read_text()


def test_run_in_the_main_checkout_leaves_it_clean(wt):  # item_554 AC6
    repo = wt.parent.parent / "proj"
    head = git(repo, "rev-parse", "HEAD")
    for branch in ("main", "elsewhere"):
        git(repo, "checkout", "-q", "-B", branch)
        for state in ("running", "done"):
            cr.record_run(rec(repo), state)
            assert git(repo, "status", "--porcelain") == "" and git(repo, "rev-parse", "HEAD") == head
    assert len((cr.STATE / "ev.jsonl").read_text().splitlines()) == 4


def test_run_in_the_main_checkout_is_recorded_where_it_committed(wt):  # item_554
    repo = wt.parent.parent / "proj"
    cr.record_run(rec(repo, checkout="shared"), "done", {"branch": "run-1", "main": "main", "cwd": str(wt)})
    assert git(repo, "status", "--porcelain") == "" == git(wt, "status", "--porcelain")
    assert subjects(wt) == ["chg[MD]: item_007 run record"]


def test_repo_that_ignores_logics_is_recorded_in_its_main_checkout(wt):  # item_554
    repo = wt.parent.parent / "proj"
    git(repo, "rm", "-rq", "--cached", "logics")
    (repo / ".gitignore").write_text("logics/\n")
    git(repo, "add", ".gitignore")
    git(repo, "commit", "-qm", "ignore logics")
    cr.record_run(rec(repo), "running")
    assert "| r1 | running |" in (repo / DOC).read_text() and git(repo, "status", "--porcelain") == ""


def test_never_commits_in_a_shared_worktree(wt):
    cr.record_run(rec(wt, checkout="shared"), "done")
    assert not subjects(wt)


def test_run_in_a_worktree_on_main_leaves_it_clean(wt):
    git(wt.parent.parent / "proj", "checkout", "-q", "-b", "elsewhere")
    git(wt, "checkout", "-q", "main")
    head = git(wt, "rev-parse", "HEAD")
    cr.record_run(rec(wt), "done")
    assert git(wt, "rev-parse", "HEAD") == head and git(wt, "status", "--porcelain") == ""


def test_work_repo_records_in_its_main_checkout_without_a_commit(wt, monkeypatch):  # AC4
    repo = wt.parent.parent / "proj"
    scope(monkeypatch, repo, "work")
    head = git(repo, "rev-parse", "HEAD")
    cr.record_run(rec(wt), "done")
    assert "| r1 | succeeded |" in (repo / DOC).read_text()
    assert git(repo, "rev-parse", "HEAD") == head
    assert not subjects(wt) and git(wt, "status", "--porcelain") == ""


def test_run_without_an_item_changes_nothing(wt):  # AC4
    cr.record_run(rec(wt, logics_ref=None), "done")
    assert not subjects(wt) and git(wt, "status", "--porcelain") == ""


def test_failed_commit_is_a_warning(wt, capsys):  # AC5
    hook = wt.parent.parent / "proj" / ".git" / "hooks" / "pre-commit"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text("#!/bin/sh\necho refused by hook >&2\nexit 1\n")
    hook.chmod(0o755)
    cr.record_run(rec(wt), "done")
    err = capsys.readouterr().err
    assert "warning" in err and "refused by hook" in err
    assert not subjects(wt) and "| r1 | succeeded |" in (wt / DOC).read_text()


def test_run_with_only_its_record_has_nothing_to_land(wt):
    start = git(wt, "rev-parse", "HEAD")
    cr.record_run(rec(wt), "done")
    assert cr.unshipped(str(wt), start, cr.commits_since(str(wt), start)) is None
    assert cr.crow_lib.unlanded(wt) == []
    (wt / "a.txt").write_text("done\n")
    git(wt, "commit", "-qam", "chg[TXT]: a")
    assert cr.unshipped(str(wt), start, cr.commits_since(str(wt), start))["unlanded"] == 2
    assert [f["branch"] for f in cr.crow_lib.unlanded(wt)] == ["run-1"]
