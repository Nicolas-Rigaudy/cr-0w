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


def landed_run(repo, n=2, branch="item-9"):
    """A run that made n commits on its own worktree and ended: its ledger row, as notify leaves it."""
    wt = repo.parent / "wt"
    git(repo, "worktree", "add", "-q", "-b", branch, str(wt))
    start, _ = run_on(wt, n)
    return wt, {"run_id": "r1", "project": "demo", "cwd": str(wt), "branch": branch, "start_sha": start,
                "end_sha": git(wt, "rev-parse", "HEAD")}


def test_on_main_after_a_fast_forward_by_hand(repo):
    _, rec = landed_run(repo)
    assert cr.landed_on_main(rec) is None
    git(repo, "merge", "-q", "--ff-only", "item-9")
    assert cr.landed_on_main(rec) is None  # local main only: not pushed, not finished
    git(repo, "push", "-q", "origin", "main")
    commit(repo, "main-moves")
    git(repo, "push", "-q", "origin", "main")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": rec["end_sha"]}


def test_on_main_after_a_merge_commit_names_the_merge(repo):
    _, rec = landed_run(repo)
    commit(repo, "main-moves")
    git(repo, "merge", "-q", "--no-ff", "-m", "merge item-9", "item-9")
    merge = git(repo, "rev-parse", "HEAD")
    commit(repo, "main-moves-again")
    git(repo, "push", "-q", "origin", "main")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": merge}


def test_on_main_by_equal_patch_with_worktree_and_branch_gone(repo, monkeypatch):
    wt, rec = landed_run(repo)
    monkeypatch.setattr(cr, "REG", {"projects": [{"name": "demo", "path": str(repo)}]})
    commit(repo, "main-moves")
    git(repo, "cherry-pick", f"{rec['start_sha']}..item-9")
    landing = git(repo, "rev-parse", "HEAD")
    commit(repo, "main-moves-again")
    git(repo, "push", "-q", "origin", "main")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": landing}
    git(repo, "worktree", "remove", "--force", str(wt))
    git(repo, "branch", "-q", "-D", "item-9")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": landing}


def test_one_commit_missing_from_main_is_not_on_main(repo):
    wt, rec = landed_run(repo, 3)
    commit(repo, "main-moves")
    git(repo, "cherry-pick", f"{rec['start_sha']}..item-9~1")
    git(repo, "push", "-q", "origin", "main")
    assert cr.landed_on_main(rec) is None
    git(repo, "cherry-pick", "item-9")
    git(repo, "push", "-q", "origin", "main")
    assert cr.landed_on_main(rec)
    commit(wt, "follow-up")  # a later commit on the branch, not landed
    assert cr.landed_on_main(rec) is None


def test_a_run_record_left_on_the_branch_does_not_hold_the_row(repo):
    wt, rec = landed_run(repo)
    git(repo, "merge", "-q", "--ff-only", "item-9")
    git(repo, "push", "-q", "origin", "main")
    (wt / "doc").write_text("row\n")
    git(wt, "add", ".")
    git(wt, "commit", "-qm", "chg[MD]: item_9 run record")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": rec["end_sha"]}


def test_not_on_main_when_dropped_empty_or_on_main_itself(repo):
    wt, rec = landed_run(repo)
    git(wt, "reset", "-q", "--hard", rec["start_sha"])
    assert cr.landed_on_main(rec) is None  # the work was dropped, not landed
    assert cr.landed_on_main({**rec, "end_sha": rec["start_sha"]}) is None
    assert cr.landed_on_main({**rec, "branch": "main"}) is None
    assert cr.landed_on_main({**rec, "end_sha": None}) is None


def test_end_commit_is_recorded_once(repo, tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "LEDGER", tmp_path / "runs.jsonl")
    wt, rec = landed_run(repo)
    end = rec.pop("end_sha")
    cr.record_end_sha(rec)
    assert cr.ledger() == [{"run_id": "r1", "end_sha": end}]
    commit(wt, "later")
    cr.record_end_sha({**rec, "end_sha": end})
    assert cr.ledger() == [{"run_id": "r1", "end_sha": end}]


def rebased_over_context(repo, resolve=None):
    """A branch commit rebased on a main that changed the line next to it: same change, another patch id.
    resolve: the file as the rebased commit leaves it, when the copy differs."""
    lines = [f"line {i}" for i in range(12)]
    (repo / "f").write_text("\n".join(lines) + "\n")
    git(repo, "add", ".")
    git(repo, "commit", "-qm", "file")
    git(repo, "push", "-q", "origin", "main")
    wt = repo.parent / "wt"
    git(repo, "worktree", "add", "-q", "-b", "item-7", str(wt))
    start = git(wt, "rev-parse", "HEAD")
    (wt / "f").write_text("\n".join([*lines[:5], "mine", *lines[6:]]) + "\n")
    git(wt, "commit", "-qam", "the change")
    end = git(wt, "rev-parse", "HEAD")
    now = [*lines[:3], "theirs", *lines[4:]]
    (repo / "f").write_text("\n".join(now) + "\n")
    git(repo, "commit", "-qam", "main moves")
    (repo / "f").write_text(resolve or "\n".join([*now[:5], "mine", *now[6:]]) + "\n")
    git(repo, "add", ".")
    git(repo, "commit", "-q", "-C", end)
    git(repo, "push", "-q", "origin", "main")
    return wt, {"run_id": "r1", "project": "demo", "cwd": str(wt), "branch": "item-7", "start_sha": start, "end_sha": end}


def test_a_commit_rebased_over_changed_context_is_on_main(repo):
    wt, rec = rebased_over_context(repo)
    assert git(repo, "cherry", "main", "item-7").startswith("+")  # git alone calls it missing
    copy = git(repo, "rev-parse", "main")
    assert cr.landed_on_main(rec) == {"main": "main", "commit": copy}
    s = cr.unshipped(str(wt), rec["start_sha"], cr.commits_since(str(wt), rec["start_sha"]))
    assert s["unlanded"] == 0 and s["unpushed"] == 0


def test_a_rebased_commit_with_one_other_line_still_asks(repo):
    wt, rec = rebased_over_context(repo, resolve="something else\nmine\n")
    assert cr.landed_on_main(rec) is None
    s = cr.unshipped(str(wt), rec["start_sha"], cr.commits_since(str(wt), rec["start_sha"]))
    assert s["unlanded"] == 1


def test_the_same_change_under_another_author_date_is_not_proof(repo):
    wt, rec = rebased_over_context(repo)
    git(repo, "commit", "-q", "--amend", "--no-edit", "--date", "2020-01-01T00:00:00Z")
    git(repo, "push", "-q", "--force", "origin", "main")
    assert cr.landed_on_main(rec) is None


def test_a_later_commit_on_the_branch_holds_the_row(repo):
    wt, rec = rebased_over_context(repo)
    commit(wt, "later")
    assert cr.landed_on_main(rec) is None


def test_a_binary_change_is_never_proven(repo):
    (repo / "b").write_bytes(b"\0\1\2")
    git(repo, "add", ".")
    git(repo, "commit", "-qm", "binary")
    assert cr.crow_run_branch.changed_lines(str(repo), "HEAD") == ""
    assert cr.crow_run_branch.changed_lines(str(repo), "no-such-commit") == ""
