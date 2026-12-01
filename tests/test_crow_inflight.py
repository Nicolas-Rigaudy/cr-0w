"""crow_inflight: work started and not finished, per project (item_307)."""
import json
import os
import subprocess
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_inflight as fl  # noqa: E402


def _st(branch, changed=0, ahead=0, at="2026-11-25T10:00:00+00:00"):
    m = __import__("re").search(fl.TICKET, branch)
    return {"branch": branch, "ticket": m.group(0) if m else "", "changed": changed, "ahead": ahead, "last_commit_at": at}


TICKETS = [{"key": "CD-7", "summary": "Alerts", "status": "In Progress", "category": "indeterminate", "project": "api"},
           {"key": "CD-8", "summary": "Later", "status": "To Do", "category": "new", "project": "api"},
           {"key": "CD-9", "summary": "Started, no branch", "status": "In Progress", "category": "indeterminate", "project": "api"}]


def test_rows_join_ticket_mr_and_session_and_drop_idle_checkouts():
    states = [("/r", _st("main")), ("/r.wt/a", _st("feature/CD-7-alerts", changed=11)),
              ("/r.wt/b", _st("feature/CD-8-later")), ("/r.wt/c", _st("fix/x", ahead=0)),
              ("/r.wt/d", _st("fix/pushed"))]
    mrs = [{"name": "api", "branch": "fix/pushed", "ref": "!3", "url": "u3", "role": "AUTHOR"},
           {"name": "api", "branch": "fix/x", "ref": "!4", "url": "u4", "role": "REVIEWER"}]
    sess = {"/r.wt/a": {"conversation_id": "c1", "account": "acc", "branch": "feature/CD-7-alerts",
                        "last_event": "2026-11-25T18:00:00+00:00"}}
    out = fl.rows("api", states, TICKETS, mrs, sess, "main")
    assert [(r["branch"], r["ticket"]) for r in out] == [
        ("feature/CD-7-alerts", "CD-7"), ("fix/pushed", ""), ("", "CD-9")]
    a = out[0]
    assert (a["changed"], a["jira_status"], a["summary"], a["session"]["conversation_id"]) == (11, "In Progress", "Alerts", "c1")
    assert a["active_at"] == "2026-11-25T18:00:00+00:00"
    assert out[1]["mr"] == {"ref": "!3", "url": "u3"}


def _git(cwd, *a):
    subprocess.run(["git", "-C", str(cwd), *a], check=True, capture_output=True,
                   env={**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t",
                        "GIT_COMMITTER_EMAIL": "t@t"})


def test_branch_state_counts_changes_and_commits_past_main_but_not_linked_tooling(tmp_path):
    r = tmp_path / "repo"
    r.mkdir()
    _git(r, "init", "-q", "-b", "main")
    (r / "a").write_text("1")
    _git(r, "add", "a")
    _git(r, "commit", "-qm", "one")
    _git(r, "checkout", "-qb", "feature/CD-12-x")
    (r / "b").write_text("2")
    _git(r, "add", "b")
    _git(r, "commit", "-qm", "two")
    (r / "a").write_text("changed")
    (r / "tools").symlink_to(tmp_path)
    st = fl.branch_state(r, "main")
    assert (st["branch"], st["ticket"], st["changed"], st["ahead"]) == ("feature/CD-12-x", "CD-12", 1, 1)
    assert st["last_commit_at"]
    assert fl.checkouts(r) == [str(r)]


def test_last_session_is_the_newest_transcript_of_that_checkout(tmp_path):
    cwd = "/w/repo.wt/CD-7"
    for acc, name, mt in (("one", "old", 100), ("two", "new", 200)):
        d = tmp_path / acc / "claude-home" / ".claude" / "projects" / fl.session_dir_name(cwd)
        d.mkdir(parents=True)
        f = d / f"{name}.jsonl"
        f.write_text(json.dumps({"gitBranch": "feature/CD-7"}) + "\n" + json.dumps({"type": "x"}) + "\n")
        os.utime(f, (mt, mt))
    s = fl.last_session(cwd, tmp_path)
    assert (s["conversation_id"], s["account"], s["branch"]) == ("new", "two", "feature/CD-7")
    assert fl.last_session("/elsewhere", tmp_path) is None


def test_note_names_the_jira_error_only():
    assert fl.note({"configured": False}) == ""
    assert fl.note({"configured": True, "tickets": []}) == ""
    assert fl.note({"configured": True, "error": "HTTP 401"}) == "Jira: HTTP 401"
