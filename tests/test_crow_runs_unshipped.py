"""Finished runs say where their commits stand (item_391): not pushed to the upstream, not landed on main."""
import importlib.machinery
import importlib.util
import json
import os
import subprocess

import pytest
from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_unshipped", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_unshipped", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)


def git(cwd, *a):
    return subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def commit(cwd, name):
    (cwd / name).write_text(name + "\n")
    git(cwd, "add", ".")
    git(cwd, "commit", "-qm", name)


@pytest.fixture
def repo(tmp_path):
    bare = tmp_path / "remote.git"
    git(tmp_path, "init", "-q", "--bare", "-b", "main", str(bare))
    r = tmp_path / "repo"
    r.mkdir()
    git(r, "init", "-q", "-b", "main")
    git(r, "config", "user.email", "t@example.com")
    git(r, "config", "user.name", "t")
    commit(r, "base")
    git(r, "remote", "add", "origin", str(bare))
    git(r, "push", "-q", "-u", "origin", "main")
    return r


def run_on(cwd, n):
    start = git(cwd, "rev-parse", "HEAD")
    for i in range(n):
        commit(cwd, f"run{i}")
    return start, cr.commits_since(str(cwd), start)


def test_commits_on_main_not_pushed_are_counted(repo):
    start, commits = run_on(repo, 2)
    s = cr.unshipped(str(repo), start, commits)
    assert s["unpushed"] == 2 and s["unlanded"] == 0
    assert s["branch"] == "main" and s["upstream"] == "origin/main" and s["remote"] == "origin"
    assert len(s["to_push"]) == 2


def test_to_push_lists_other_work_on_the_branch(repo):
    commit(repo, "other-session")
    start, commits = run_on(repo, 1)
    s = cr.unshipped(str(repo), start, commits)
    assert s["unpushed"] == 1
    assert [line.split(" ", 1)[1] for line in s["to_push"]] == ["run0", "other-session"]


def test_pushed_commits_count_zero(repo):
    start, commits = run_on(repo, 2)
    git(repo, "push", "-q", "origin", "main")
    s = cr.unshipped(str(repo), start, commits)
    assert s["unpushed"] == 0 and s["to_push"] == []


def test_branch_without_upstream_counts_all_and_not_landed(repo):
    git(repo, "checkout", "-q", "-b", "item-1")
    start, commits = run_on(repo, 3)
    s = cr.unshipped(str(repo), start, commits)
    assert s["upstream"] is None and s["remote"] == "origin"
    assert s["unpushed"] == 3 and s["unlanded"] == 3


def test_rebased_and_merged_branch_counts_as_landed(repo):
    git(repo, "checkout", "-q", "-b", "item-1")
    start, commits = run_on(repo, 1)
    git(repo, "checkout", "-q", "main")
    commit(repo, "main-moves")
    git(repo, "cherry-pick", commits[0].split()[0])
    git(repo, "checkout", "-q", "item-1")
    s = cr.unshipped(str(repo), start, commits)
    assert s["unlanded"] == 0


def test_repo_without_remote_has_nothing_to_push(tmp_path):
    r = tmp_path / "solo"
    r.mkdir()
    git(r, "init", "-q", "-b", "main")
    git(r, "config", "user.email", "t@example.com")
    git(r, "config", "user.name", "t")
    commit(r, "base")
    start, commits = run_on(r, 1)
    s = cr.unshipped(str(r), start, commits)
    assert s["unpushed"] == 0 and s["remote"] is None and s["unlanded"] == 0


def test_notice_and_event_name_the_unpushed_commits(repo, tmp_path, monkeypatch):
    start, commits = run_on(repo, 2)
    s = cr.unshipped(str(repo), start, commits)
    assert cr.shipping_note(s) == "2 commits not pushed: Push or Keep local in Desk"
    assert cr.shipping_note({"unpushed": 0, "unlanded": 1, "branch": "item-1", "main": "main"}) == "1 commit on item-1, not on main"
    assert cr.shipping_note(None) == ""
    monkeypatch.setattr(cr, "EVENTS", tmp_path / "events.jsonl")
    cr.record_run({"run_id": "r1", "project": "demo", "label": "fix"}, "done", s)
    ev = json.loads((tmp_path / "events.jsonl").read_text())
    assert ev["type"] == "run.done" and ev["data"]["unpushed"] == 2 and ev["data"]["branch"] == "main"


def test_no_commits_gives_none(repo):
    assert cr.unshipped(str(repo), git(repo, "rev-parse", "HEAD"), []) is None
