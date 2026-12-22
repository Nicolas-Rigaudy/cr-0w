"""Finished runs say where their commits stand (item_391): not pushed to the upstream, not landed on main."""
import importlib.machinery
import importlib.util
import json
import os
import subprocess
from datetime import UTC, datetime, timedelta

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
    assert cr.shipping_note({"unpushed": 0, "unlanded": 1, "branch": "item-1", "main": "main"}) == \
        "1 commit pushed on item-1, no MR yet: Open MR in Desk"
    assert cr.shipping_note(s, "personal") == "ready to land: 2 commits on main: Land on main or Keep on branch in Desk"
    assert cr.shipping_note({"unpushed": 0, "unlanded": 3, "branch": "item-1"}, "personal") == \
        "ready to land: 3 commits on item-1: Land on main or Keep on branch in Desk"
    assert cr.shipping_note(None) == ""
    monkeypatch.setattr(cr, "EVENTS", tmp_path / "events.jsonl")
    monkeypatch.setattr(cr, "REG", {"projects": [{"name": "demo", "scope": "personal"}]})
    cr.record_run({"run_id": "r1", "project": "demo", "label": "fix"}, "done", s)
    ev = json.loads((tmp_path / "events.jsonl").read_text())
    assert ev["type"] == "run.done" and ev["data"]["unpushed"] == 2 and ev["data"]["branch"] == "main"
    assert ev["data"]["scope"] == "personal"


def test_to_land_lists_what_reaches_main(repo):
    """item_499: the confirm sheet lists the run's commits and the unpushed commits of local main."""
    commit(repo, "main-unpushed")
    git(repo, "checkout", "-q", "-b", "item-1")
    start, commits = run_on(repo, 2)
    s = cr.unshipped(str(repo), start, commits)
    assert [line.split(" ", 1)[1] for line in s["to_land"]] == ["run1", "run0", "main-unpushed"]


def test_to_land_without_remote_is_the_branch_off_main(tmp_path):
    r = tmp_path / "solo"
    r.mkdir()
    git(r, "init", "-q", "-b", "main")
    git(r, "config", "user.email", "t@example.com")
    git(r, "config", "user.name", "t")
    commit(r, "base")
    git(r, "checkout", "-q", "-b", "item-1")
    start, commits = run_on(r, 1)
    s = cr.unshipped(str(r), start, commits)
    assert s["unlanded"] == 1 and [line.split(" ", 1)[1] for line in s["to_land"]] == ["run0"]


def test_no_commits_gives_none(repo):
    assert cr.unshipped(str(repo), git(repo, "rev-parse", "HEAD"), []) is None


def test_branch_without_upstream_that_reached_origin_through_main_is_shipped(repo):
    git(repo, "checkout", "-q", "-b", "item-2")
    start, commits = run_on(repo, 3)
    git(repo, "checkout", "-q", "main")
    git(repo, "merge", "-q", "--no-ff", "-m", "merge item-2", "item-2")
    git(repo, "push", "-q", "origin", "main")
    git(repo, "checkout", "-q", "item-2")
    assert git(repo, "rev-list", "--count", "item-2", "--not", "--remotes") == "0"
    s = cr.unshipped(str(repo), start, commits)
    assert s["upstream"] is None
    assert s["unpushed"] == 0 and s["unlanded"] == 0 and s["to_push"] == []
    assert cr.shipping_note(s) == ""


def test_branch_rebased_onto_pushed_main_is_shipped(repo):
    git(repo, "checkout", "-q", "-b", "item-3")
    start, commits = run_on(repo, 2)
    git(repo, "checkout", "-q", "main")
    commit(repo, "main-moves")
    for c in reversed(commits):
        git(repo, "cherry-pick", c.split()[0])
    git(repo, "push", "-q", "origin", "main")
    git(repo, "checkout", "-q", "item-3")
    s = cr.unshipped(str(repo), start, commits)
    assert s["unpushed"] == 0 and s["unlanded"] == 0


def test_branch_merged_on_local_main_not_pushed_still_counts(repo):
    git(repo, "checkout", "-q", "-b", "item-4")
    start, commits = run_on(repo, 2)
    git(repo, "checkout", "-q", "main")
    git(repo, "merge", "-q", "--ff-only", "item-4")
    git(repo, "checkout", "-q", "item-4")
    s = cr.unshipped(str(repo), start, commits)
    assert s["unpushed"] == 2 and s["unlanded"] == 0


def ended_run(cwd, monkeypatch, n):
    """A run of n commits made an hour ago: (start, commits, ended_at)."""
    now = datetime.now(UTC)
    for k in ("GIT_AUTHOR_DATE", "GIT_COMMITTER_DATE"):
        monkeypatch.setenv(k, (now - timedelta(hours=1)).isoformat(timespec="seconds"))
    start, commits = run_on(cwd, n)
    for k in ("GIT_AUTHOR_DATE", "GIT_COMMITTER_DATE"):
        monkeypatch.delenv(k)
    return start, commits, (now - timedelta(minutes=30)).isoformat()


def test_run_rebased_after_its_end_still_has_its_commits_to_land(repo, monkeypatch):
    git(repo, "checkout", "-q", "-b", "item-5")
    start, before, ended = ended_run(repo, monkeypatch, 2)
    assert cr.run_commits(str(repo), start, ended, "item-5") == (start, before)
    git(repo, "checkout", "-q", "main")
    commit(repo, "main-moves")
    git(repo, "push", "-q", "origin", "main")
    commit(repo, "main-unpushed")
    git(repo, "checkout", "-q", "item-5")
    git(repo, "rebase", "-q", "main")
    commit(repo, "later-work")
    assert cr.commits_since(str(repo), start, ended) == []  # what refused it with "nothing to land"
    base, commits = cr.run_commits(str(repo), start, ended, "item-5")
    assert [c.split(" ", 1)[1] for c in commits] == ["run1", "run0"]
    assert base == git(repo, "rev-parse", "main")
    s = cr.unshipped(str(repo), base, commits)
    assert s["unlanded"] == 2 and s["unpushed"] == 2 and s["branch"] == "item-5"
    assert [line.split(" ", 1)[1] for line in s["to_land"]] == ["later-work", "run1", "run0", "main-unpushed"]


def test_rebased_run_that_landed_has_nothing_left(repo, monkeypatch):
    git(repo, "checkout", "-q", "-b", "item-6")
    start, _, ended = ended_run(repo, monkeypatch, 1)
    git(repo, "checkout", "-q", "main")
    commit(repo, "main-moves")
    git(repo, "checkout", "-q", "item-6")
    git(repo, "rebase", "-q", "main")
    git(repo, "checkout", "-q", "main")
    git(repo, "merge", "-q", "--ff-only", "item-6")
    git(repo, "push", "-q", "origin", "main")
    git(repo, "checkout", "-q", "item-6")
    base, commits = cr.run_commits(str(repo), start, ended, "item-6")
    s = cr.unshipped(str(repo), base, commits)
    assert len(commits) == 1 and s["unlanded"] == 0 and s["unpushed"] == 0


def test_commits_after_an_untouched_run_stay_out(repo, monkeypatch):
    git(repo, "checkout", "-q", "-b", "item-7")
    start, before, ended = ended_run(repo, monkeypatch, 1)
    commit(repo, "later-work")
    assert cr.run_commits(str(repo), start, ended, "item-7") == (start, before)


def test_a_rebased_branch_gives_nothing_to_a_run_of_another_branch(repo, monkeypatch):
    """The worktree moved to another branch, rebased since: its commits are not the run's."""
    git(repo, "checkout", "-q", "-b", "item-8")
    start, _, ended = ended_run(repo, monkeypatch, 1)
    git(repo, "checkout", "-q", "main")
    commit(repo, "main-moves")
    git(repo, "checkout", "-q", "item-8")
    git(repo, "rebase", "-q", "main")
    assert len(cr.run_commits(str(repo), start, ended, "item-8")[1]) == 1
    for other in ("mission/other", "", None):  # a record without a branch cannot tell
        assert cr.run_commits(str(repo), start, ended, other) == (start, [])


def test_a_commit_of_the_same_second_is_not_the_runs(repo, monkeypatch):
    git(repo, "checkout", "-q", "-b", "item-9")
    start, _, ended = ended_run(repo, monkeypatch, 1)
    at = git(repo, "log", "-1", "--format=%aI")
    git(repo, "checkout", "-q", "main")
    (repo / "twin").write_text("twin\n")
    git(repo, "add", ".")
    git(repo, "commit", "-qm", "same-second", "--date", at)
    git(repo, "checkout", "-q", "item-9")
    git(repo, "rebase", "-q", "main")
    base, commits = cr.run_commits(str(repo), start, ended, "item-9")
    assert [c.split(" ", 1)[1] for c in commits] == ["run0"]
    assert base == git(repo, "rev-parse", "main")


def test_to_land_is_not_cut(repo):
    git(repo, "checkout", "-q", "-b", "item-10")
    start, commits = run_on(repo, 1)
    for i in range(55):
        git(repo, "commit", "-q", "--allow-empty", "-m", f"later{i}")
    assert len(cr.unshipped(str(repo), start, commits)["to_land"]) == 56
