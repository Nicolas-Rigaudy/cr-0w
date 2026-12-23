"""A run started in the main checkout: Land uses the branch that holds its commits (item_550)."""
import json
from datetime import UTC, datetime, timedelta

import pytest
from test_crow_runs_unshipped import commit, cr, git, repo  # noqa: F401 (repo is a fixture)

crb = cr.crow_run_branch


@pytest.fixture
def run(repo, tmp_path, monkeypatch):  # noqa: F811
    """(ledger row, finished row, say): say(command, cwd) writes a Bash call to the run's transcript."""
    talk = tmp_path / "sid1.jsonl"
    monkeypatch.setattr(cr, "LEDGER", tmp_path / "runs.jsonl")
    monkeypatch.setattr(cr.crow_lib, "find_transcripts", lambda sid, **k: [("a", str(talk))] if talk.exists() else [])
    now = datetime.now(UTC)
    rec = {"run_id": "r1", "project": "p", "cwd": str(repo), "branch": "main", "start_sha": git(repo, "rev-parse", "HEAD"),
           "started_at": (now - timedelta(hours=1)).isoformat()}
    row = {"run_id": "r1", "conversation_id": "sid1", "ended_at": (now + timedelta(hours=1)).isoformat()}

    def say(command, cwd=repo):
        with talk.open("a") as f:
            f.write(json.dumps({"cwd": str(cwd), "message": {"content": [
                {"type": "tool_use", "name": "Bash", "input": {"command": command}}]}}) + "\n")
    return rec, row, say


def worktree(repo, branch):  # noqa: F811
    wt = repo.parent / f"repo.wt-{branch}"
    git(repo, "worktree", "add", "-q", "-b", branch, str(wt))
    commit(wt, f"work-{branch}")
    return wt


def test_the_commits_in_a_worktree_are_the_runs(repo, run):  # noqa: F811
    rec, row, say = run
    wt = worktree(repo, "item-1")
    commit(repo, "other-session")  # on main meanwhile, never the run's
    say(f"cd {wt} && git add . && git commit -q -m work")
    commits, ship = cr.run_shipping(rec, row)
    assert [c.split(" ", 1)[1] for c in commits] == ["work-item-1"]
    assert (ship["branch"], ship["cwd"], ship["unlanded"]) == ("item-1", str(wt), 1)
    assert cr.ledger()[0]["work"] == {"cwd": str(wt), "branch": "item-1"}  # read once, then kept


def test_a_landed_branch_leaves_nothing_to_land(repo, run):  # noqa: F811
    rec, row, say = run
    wt = worktree(repo, "item-1")
    say("git commit -qm work", wt)
    assert cr.run_shipping(rec, row)[1]["branch"] == "item-1"
    git(repo, "merge", "-q", "--ff-only", "item-1")
    assert cr.run_shipping(rec, row) == ([], None)


def test_a_removed_worktree_with_work_left_is_said(repo, run):  # noqa: F811
    rec, row, say = run
    wt = worktree(repo, "item-1")
    say("git commit -qm work", wt)
    cr.run_shipping(rec, row)
    git(repo, "worktree", "remove", str(wt))
    assert "worktree of item-1 is gone" in cr.run_shipping(rec, row)[1]["unclear"]
    git(repo, "merge", "-q", "--ff-only", "item-1")
    assert cr.run_shipping(rec, row) == ([], None)


def test_a_run_that_really_committed_on_main_keeps_main(repo, run):  # noqa: F811
    rec, row, say = run
    commit(repo, "own")
    say("git commit -qm own")
    _, ship = cr.run_shipping(rec, row)
    assert ship["branch"] == "main" and ship["unpushed"] == 1 and "unclear" not in ship


def test_a_run_that_committed_nothing_asks_nothing(repo, run):  # noqa: F811
    rec, row, say = run
    commit(repo, "other-session")
    say("rg 'git commit' docs; git log -3")
    assert cr.run_shipping(rec, row) == ([], None)


def test_unclear_says_why(repo, run):  # noqa: F811
    rec, row, say = run
    commit(repo, "other-session")
    ship = cr.run_shipping(dict(rec), row)[1]
    assert "transcript is gone" in ship["unclear"]
    assert cr.shipping_note(ship, "personal").startswith("cannot land from Desk: ")
    cr.LEDGER.unlink()
    for b in ("one", "two"):
        say("git commit -qm x", worktree(repo, b))
    assert cr.run_shipping(dict(rec), row)[1]["unclear"] == "its commits are on several branches: one, two"


@pytest.mark.parametrize("command,want", [
    ("cd /w/a && git add . && rtk bypass git commit -m x", ["/w/a"]),
    ("git -C /w/b log; git -C /w/a -c user.name=x commit -m x", ["/w/a"]),
    ("W=/w/a\ncd \"$W\"\ngit commit -qm x", ["/w/a"]),
    ("git commit -m x", ["/start"]),
    ("cd sub; git cherry-pick abc", ["/start/sub"]),
    ("echo 'git commit'; git log --grep commit", []),
])
def test_commit_folders(tmp_path, command, want):
    t = tmp_path / "t.jsonl"
    t.write_text(json.dumps({"cwd": "/start", "message": {"content": [{"type": "tool_use", "input": {"command": command}}]}}) + "\n")
    assert crb.commit_dirs([t]) == want
