"""crow-mrs: both forges mapped to rows, threads and diffs, from invented API payloads."""
import importlib.machinery
import importlib.util

from conftest import BIN, PYTHON, REPO  # noqa: F401


def load():
    loader = importlib.machinery.SourceFileLoader("crow_mrs", str(BIN / "crow-mrs"))
    spec = importlib.util.spec_from_loader("crow_mrs", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


PROJS = [
    {"name": "demo-service", "aliases": ["demo"], "forge": "gitlab", "remote": "grp/demo-service"},
    {"name": "demo-tool", "forge": "github", "remote": "me/demo-tool"},
]


def gitlab_call(cmd):
    path = cmd[2]
    if path == "user":
        return {"username": "me"}
    if path.startswith("merge_requests?"):
        mine = {"project_id": 7, "iid": 5, "title": "typed ids", "author": {"username": "me"}, "reviewers": [{"username": "sam"}],
                "assignees": [], "draft": False, "updated_at": "2026-10-29T10:00:00Z", "created_at": "2026-10-28T10:00:00Z",
                "source_branch": "feat/ids", "target_branch": "main", "web_url": "https://x/5",
                "references": {"full": "grp/demo-service!5"}}
        theirs = {**mine, "iid": 6, "title": "retry policy", "author": {"username": "sam"}, "reviewers": [{"username": "me"}],
                  "references": {"full": "grp/demo-service!6"}}
        other = {**mine, "iid": 9, "references": {"full": "elsewhere/unrelated!9"}}
        if "created_by_me" in path:
            return [mine, other]
        return [theirs] if "reviewer_username" in path else []
    if path.endswith("/discussions?per_page=100"):
        note = lambda resolved: [{"resolvable": True, "resolved": resolved, "author": {"username": "sam"}, "body": "guard it",
                                  "created_at": "2026-10-29T09:00:00Z", "position": {"new_path": "a.py", "new_line": 3}}]
        return [{"notes": note(False)}, {"notes": note(True)}, {"notes": [{"resolvable": False}]}]
    if path.endswith("/approvals"):
        return {"approved_by": [{"user": {"username": "me"}}]}
    if "/pipelines/" in path:
        return [{"id": 3, "name": "test", "stage": "test", "status": "failed", "failure_reason": "script_failure", "duration": 75.2},
                {"id": 2, "name": "lint", "stage": "check", "status": "failed", "allow_failure": True},
                {"id": 1, "name": "build", "stage": "build", "status": "success", "duration": 30}]
    return {"head_pipeline": {"status": "failed", "id": 880}}


def test_gitlab_rows_roles_threads_and_unregistered_repos():
    rows = load().gitlab_rows(PROJS, call=gitlab_call)
    by_ref = {r["ref"]: r for r in rows}
    assert sorted(by_ref) == ["!5", "!6"]
    assert by_ref["!5"]["role"] == "AUTHOR" and by_ref["!5"]["project"] == "demo"
    assert (by_ref["!5"]["threads_open"], by_ref["!5"]["threads_resolved"]) == (1, 1)
    assert by_ref["!5"]["pipeline"] == "failed" and by_ref["!5"]["branch"] == "feat/ids"
    assert by_ref["!6"]["role"] == "REVIEWER" and (by_ref["!6"]["threads_open"], by_ref["!6"]["threads_resolved"]) == (1, 1)
    assert by_ref["!6"]["approved"] is True and "approved" not in by_ref["!5"]


def test_live_gitlab_rows_carry_jobs_failure_and_pipeline_id():
    r = {x["ref"]: x for x in load().gitlab_rows(PROJS, call=gitlab_call)}["!5"]
    assert r["pipeline_id"] == 880
    assert [(j["name"], j["state"]) for j in r["jobs"]] == [("build", "passed"), ("lint", "failed"), ("test", "failed")]
    assert r["jobs"][2]["duration"] == "1:15" and r["jobs"][1]["allowed"] is True
    assert r["failure"] == "test (test): script failure"


def test_a_jobs_call_failing_keeps_the_row():
    def call(cmd):
        if "/pipelines/" in cmd[2]:
            raise RuntimeError("403")
        return gitlab_call(cmd)
    r = {x["ref"]: x for x in load().gitlab_rows(PROJS, call=call)}["!5"]
    assert r["pipeline_id"] == 880 and "jobs" not in r


def test_github_checks_become_jobs():
    jobs = load().github_jobs([{"name": "test", "workflowName": "ci", "conclusion": "FAILURE"},
                               {"name": "lint", "status": "IN_PROGRESS"}, {"context": "sonar", "state": "SUCCESS"}])
    assert [(j["name"], j["state"]) for j in jobs] == [("test", "failed"), ("lint", "running"), ("sonar", "passed")]
    assert load().first_failure(jobs) == "test (ci)"


def github_call(cmd):
    if cmd[:3] == ["gh", "api", "user"]:
        return {"login": "me"}
    if cmd[:3] == ["gh", "search", "prs"]:
        pr = {"repository": {"nameWithOwner": "me/demo-tool"}, "number": 12, "title": "pill", "author": {"login": "me"},
              "isDraft": True, "updatedAt": "2026-10-29T10:00:00Z", "createdAt": "2026-10-28T10:00:00Z", "url": "https://x/12"}
        theirs = {**pr, "number": 13, "author": {"login": "kim"}, "isDraft": False, "url": "https://x/13"}
        return [pr] if "--author=@me" in cmd else [theirs] if "--review-requested=@me" in cmd else []
    if cmd[:3] == ["gh", "pr", "view"]:
        return {"headRefName": "feat/pill", "baseRefName": "main", "statusCheckRollup": [{"conclusion": "SUCCESS"}, {"status": "IN_PROGRESS"}],
                "latestReviews": [{"author": {"login": "me"}, "state": "APPROVED"}] if cmd[3] == "13" else []}
    return {"data": {"repository": {"pullRequest": {"reviewThreads": {"nodes": [
        {"isResolved": False, "path": "b.go", "line": 4, "comments": {"nodes": [{"author": {"login": "kim"}, "body": "rename", "createdAt": "2026-10-29T08:00:00Z"}]}}]}}}}}


def test_github_rows_draft_pipeline_and_threads():
    r, theirs = sorted(load().github_rows(PROJS, call=github_call), key=lambda x: x["number"])
    assert (theirs["role"], theirs["approved"]) == ("REVIEWER", True)
    assert (r["ref"], r["role"], r["draft"], r["pipeline"]) == ("#12", "AUTHOR", True, "running")
    assert (r["threads_open"], r["branch"], r["project"]) == (1, "feat/pill", "demo-tool")


def test_one_forge_failing_keeps_the_other_and_names_the_error():
    mod = load()

    def broken(_projs):
        raise RuntimeError("401 unauthorized")
    out = mod.list_all(PROJS, gl=broken, gh=lambda p: mod.github_rows(p, call=github_call), mains=lambda p: [])
    assert out["forges"]["gitlab"] == "gitlab sync failed: 401 unauthorized" and out["forges"]["github"] == "ok"
    assert [r["ref"] for r in out["mrs"]] == ["#12", "#13"]


def test_show_returns_files_with_counts_and_threads():
    mod = load()
    diff = "@@ -1,2 +1,3 @@\n a\n-b\n+c\n+d\n"

    sha = "a" * 40

    def call(cmd):
        if cmd[2].endswith("/diffs?per_page=100"):
            return [{"new_path": "a.py", "diff": diff}]
        if "/notes?" in cmd[2]:
            return [
                {"system": True, "author": {"username": "sam"}, "created_at": "2026-10-29T08:00:00Z",
                 "body": "requested review from @me"},
                {"system": True, "author": {"username": "sam"}, "created_at": "2026-10-29T11:00:00Z",
                 "body": f"added 2 commits\n\n<ul><li>{sha} - fix gu...</li><li>{'b' * 40} - 1 commit from branch <code>main</code></li></ul>"},
                {"system": True, "author": {"username": "sam"}, "created_at": "2026-10-29T11:01:00Z", "body": "changed this line in version 2"},
                {"system": False, "type": None, "author": {"username": "me"}, "created_at": "2026-10-29T12:00:00Z",
                 "body": "## SonarQube Code Analysis\nQuality Gate passed"}]
        if "/commits?" in cmd[2]:
            return [{"id": sha, "title": "fix guard"}]
        return [{"id": "d1", "notes": [
            {"resolvable": True, "resolved": True, "resolved_by": {"username": "sam"}, "resolved_at": "2026-10-29T11:05:00Z",
             "author": {"username": "me"}, "body": "**guard** it", "created_at": "2026-10-29T09:00:00Z",
             "position": {"new_path": "a.py", "new_line": 2}},
            {"author": {"username": "sam"}, "body": "done", "created_at": "2026-10-29T10:00:00Z"}]}]
    out = mod.gitlab_show("grp/demo-service", "5", call=call)
    assert out["files"] == [{"path": "a.py", "add": 2, "del": 1, "diff": diff}]
    t = out["threads"][0]
    assert (t["line"], t["resolved"], t["resolved_by"]) == (2, True, "sam")
    assert t["replies"] == [{"author": "sam", "at": "2026-10-29T10:00:00Z", "body": "done"}]
    assert [(e["kind"], e["text"]) for e in out["history"]] == [
        ("request", "requested review from @me"), ("thread", "guard it"), ("reply", "done"),
        ("push", "pushed 1 commit, rebased on the target"), ("resolve", "guard it"), ("bot", "quality gate passed")]
    assert out["history"][3]["commits"] == [{"sha": "aaaaaaaa", "title": "fix guard"}]


def test_findings_are_read_from_the_state_dir(tmp_path, monkeypatch):
    mod = load()
    monkeypatch.setattr(mod, "HOME", tmp_path)
    (tmp_path / "local" / "state" / "reviews").mkdir(parents=True)
    (tmp_path / "local" / "state" / "reviews" / "grp_demo-service-5.json").write_text('[{"title": "t", "path": "a.py", "line": 2}]')
    assert mod.findings("grp/demo-service", "5") == ([{"title": "t", "path": "a.py", "line": 2}], None, None, "")
    assert mod.findings("grp/demo-service", "6") == ([], None, None, "")
    (tmp_path / "local" / "state" / "reviews" / "grp_demo-service-7.json").write_text(
        '{"schema": 1, "run": {"state": "running"}, "findings": []}')
    monkeypatch.setattr(mod, "sync_review", lambda repo, n: {"run": {"state": "done"}, "findings": [{"id": "f1"}]})
    assert mod.findings("grp/demo-service", "7") == ([{"id": "f1"}], {"state": "done"}, None, "")
    (tmp_path / "local" / "state" / "reviews" / "grp_demo-service-8.json").write_text(
        '{"schema": 1, "run": {"state": "done"}, "apply": {"state": "running"}, "findings": []}')
    monkeypatch.setattr(mod, "sync_review", lambda repo, n: {"run": {"state": "done"}, "apply": {"state": "done"}, "findings": []})
    assert mod.findings("grp/demo-service", "8") == ([], {"state": "done"}, {"state": "done"}, "")
    (tmp_path / "local" / "state" / "reviews" / "grp_demo-service-9.json").write_text(
        '{"schema": 1, "mode": "peer", "summary": "Solid.", "run": {"state": "done"}, "findings": []}')
    assert mod.findings("grp/demo-service", "9") == ([], {"state": "done", "summary": "Solid."}, None, "peer")


def test_findings_file_path_only_when_the_file_exists(tmp_path, monkeypatch):
    mod = load()
    monkeypatch.setattr(mod, "HOME", tmp_path)
    reviews = tmp_path / "local" / "state" / "reviews"
    reviews.mkdir(parents=True)
    (reviews / "grp_demo-service-5.json").write_text("[]")
    assert mod.findings_file("grp/demo-service", "5") == str(reviews / "grp_demo-service-5.json")
    assert mod.findings_file("grp/demo-service", "6") == ""


def test_reviewed_holds_while_the_head_is_the_one_reviewed(tmp_path, monkeypatch):
    import json
    mod = load()
    monkeypatch.setattr(mod.crow_lib, "machine_dir", lambda home: tmp_path)
    (tmp_path / "reviews").mkdir()
    (tmp_path / "reviews" / "grp_demo-service-6.json").write_text(json.dumps(
        {"findings": [], "finished": {"as": "approved", "at": "2026-12-01T10:00:00Z", "head": "abc"}}))
    assert mod.reviewed("grp/demo-service", 6, "abc") == {"reviewed": {"as": "approved", "at": "2026-12-01T10:00:00Z"}}
    assert mod.reviewed("grp/demo-service", 6, "new") == {"rereview": {"as": "approved", "at": "2026-12-01T10:00:00Z", "head": "abc"}}
    assert mod.reviewed("grp/demo-service", 7, "abc") == {}


def test_show_is_the_forge_part_merged_with_the_local_part(tmp_path, monkeypatch):
    import json
    mod = load()
    monkeypatch.setattr(mod.crow_lib, "machine_dir", lambda home: tmp_path)
    (tmp_path / "reviews").mkdir()
    (tmp_path / "reviews" / "grp_demo-service-5.json").write_text(json.dumps(
        {"findings": [{"id": "f1"}], "run": {"state": "done"}, "mode": "peer",
         "finished": {"as": "waiting", "at": "2026-10-29T10:30:00Z", "head": "abcdef0123"}}))
    forge = {"files": [], "threads": [], "history": [{"at": "2026-10-29T10:00:00Z", "kind": "push"},
                                                    {"at": "2026-10-29T11:00:00Z", "kind": "comment"}]}
    local = mod.local_show("grp/demo-service", "5")
    assert local["end"] == {"at": "2026-10-29T10:30:00Z", "who": "you", "kind": "end", "head": "abcdef01",
                            "text": "ended your review: wait on the author"}
    out = mod.merge(forge, local)
    assert [e["kind"] for e in out["history"]] == ["push", "end", "comment"]
    assert "end" not in out and out["findings"] == [{"id": "f1"}] and out["review"]["mode"] == "peer"
    assert mod.show(PROJS, "grp/demo-service", "5", gl=lambda r, n: forge) == out
    assert mod.local_show("grp/demo-service", "6")["end"] is None


def test_rows_carry_the_head_sha():
    def call(cmd):
        out = gitlab_call(cmd)
        if cmd[2].startswith("merge_requests?"):
            return [{**mr, "sha": "c0ffee"} for mr in out]
        return out
    assert {r["head"] for r in load().gitlab_rows(PROJS, call=call)} == {"c0ffee"}
    assert {r["head"] for r in load().github_rows(PROJS, call=github_call)} == {""}


def test_canceled_pipeline_is_not_red():
    m = load()
    assert m.pipeline_state("canceled") == "none"
    assert m.pipeline_state("failed") == "failed"
    assert m.github_pipeline([{"conclusion": "CANCELLED"}]) == "none"
    assert m.github_pipeline([{"conclusion": "CANCELLED"}, {"conclusion": "SUCCESS"}]) == "passed"
    assert m.github_pipeline([{"conclusion": "CANCELLED"}, {"conclusion": "FAILURE"}]) == "failed"


LIVE_ROW = REPO / "tools" / "nest" / "fixtures" / "live" / "mr-row.json"


def test_live_row_matches_the_row_nest_renders_in_its_pipeline_tab():
    """item_383 AC4: tools/nest/src/screens/MrsPipeline.live.test.tsx renders this row's Pipeline tab.
    CROW_UPDATE_LIVE=1 rewrites it after a deliberate change to the row shape."""
    import json
    import os
    r = {x["ref"]: x for x in load().gitlab_rows(PROJS, call=gitlab_call)}["!5"]
    assert r["pipeline"] != "none" and r["jobs"], "a live row with a pipeline reaches Nest without jobs"
    if os.environ.get("CROW_UPDATE_LIVE"):
        LIVE_ROW.parent.mkdir(parents=True, exist_ok=True)
        LIVE_ROW.write_text(json.dumps(r, indent=1) + "\n")
    assert json.loads(LIVE_ROW.read_text()) == r


# ----- default-branch pipelines (item_456) -----

def test_red_gitlab_main_names_the_failed_job():
    mod = load()

    def call(cmd):
        path = cmd[2]
        if path == "projects/grp%2Fdemo-service":
            return {"default_branch": "develop"}
        if path.startswith("projects/grp%2Fdemo-service/pipelines?ref=develop"):
            return [{"id": 41, "status": "failed", "web_url": "https://gl/p/41", "updated_at": "2026-12-16T01:00:00Z", "sha": "abc"}]
        if path.startswith("projects/grp%2Fdemo-service/pipelines/41/jobs"):
            return [{"id": 2, "name": "deploy", "stage": "deploy", "status": "failed", "failure_reason": "script_failure"},
                    {"id": 1, "name": "lint", "stage": "test", "status": "failed", "allow_failure": True}]
        raise AssertionError(path)
    r = mod.gitlab_main(PROJS[0], "grp/demo-service", call)
    assert (r["project"], r["branch"], r["state"], r["url"]) == ("demo", "develop", "failed", "https://gl/p/41")
    assert r["failure"] == "deploy (deploy): script failure"
    assert [j["name"] for j in r["jobs"]] == ["lint", "deploy"]


def test_github_main_merges_the_latest_run_of_each_workflow():
    mod = load()
    runs = [{"id": 3, "workflow_id": 1, "name": "ci", "event": "push", "status": "completed", "conclusion": "failure",
             "html_url": "https://gh/r/3", "created_at": "2026-12-16T02:00:00Z", "head_sha": "s3"},
            {"id": 2, "workflow_id": 2, "name": "docs", "event": "push", "status": "completed", "conclusion": "success",
             "html_url": "https://gh/r/2", "created_at": "2026-12-16T01:30:00Z", "head_sha": "s2"},
            {"id": 1, "workflow_id": 1, "name": "ci", "event": "push", "status": "completed", "conclusion": "success",
             "html_url": "https://gh/r/1", "created_at": "2026-12-15T01:00:00Z", "head_sha": "s1"},
            {"id": 9, "workflow_id": 3, "name": "pr", "event": "pull_request", "status": "completed", "conclusion": "failure"}]

    def call(cmd):
        path = cmd[2]
        if path == "repos/me/cr":
            return {"default_branch": "main"}
        if path.startswith("repos/me/cr/actions/runs?branch=main"):
            return {"workflow_runs": runs}
        if path == "repos/me/cr/actions/runs/3/jobs?per_page=100":
            return {"jobs": [{"name": "pytest", "status": "completed", "conclusion": "failure",
                              "started_at": "2026-12-16T02:00:00Z", "completed_at": "2026-12-16T02:01:05Z"}]}
        if path == "repos/me/cr/actions/runs/2/jobs?per_page=100":
            return {"jobs": [{"name": "build", "status": "completed", "conclusion": "success"}]}
        raise AssertionError(path)
    r = mod.github_main({"name": "cr-0w", "aliases": ["crow"]}, "me/cr", call)
    assert (r["project"], r["state"], r["url"], r["sha"]) == ("crow", "failed", "https://gh/r/3", "s3")
    assert r["jobs"][0] == {"name": "pytest", "stage": "ci", "state": "failed", "duration": "1:05"}
    assert r["failure"] == "pytest (ci)"


def test_forge_none_repo_with_a_github_workflow_is_read(tmp_path):
    mod = load()
    import subprocess
    repo = tmp_path / "hub"
    (repo / ".github" / "workflows").mkdir(parents=True)
    (repo / ".github" / "workflows" / "ci.yml").write_text("on: push\n")
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    subprocess.run(["git", "-C", str(repo), "remote", "add", "origin", "git@github.com:me/cr.git"], check=True)
    bare = tmp_path / "plain"
    subprocess.run(["git", "init", "-q", str(bare)], check=True)
    subprocess.run(["git", "-C", str(bare), "remote", "add", "origin", "git@github.com:me/plain.git"], check=True)
    reg = [{"name": "cr-0w", "forge": "none", "path": str(repo)}, {"name": "plain", "forge": "none", "path": str(bare)}]
    cis = mod.ci_projects([], reg)
    assert [(p["name"], f, r) for p, f, r in cis] == [("cr-0w", "github", "me/cr")]


def test_a_failing_main_call_leaves_that_project_out():
    mod = load()

    def gl(p, remote):
        raise RuntimeError("404")
    out = mod.main_pipelines([(PROJS[0], "gitlab", "grp/demo-service"), (PROJS[1], "github", "me/demo-tool")],
                             gl=gl, gh=lambda p, remote: {"project": p["name"], "state": "passed"})
    assert out == [{"project": "demo-tool", "state": "passed"}]
