"""crow-butler-guard Bash branch: forge reads run without the owner's Allow, writes fall through."""
import json

import pytest
from conftest import run

ENV = "env HOME=/home/owner "
R = "-R group/project"

READS = [
    f"glab ci trace 18618204851 {R}",
    f"{ENV}glab ci trace 18618204851 {R}",
    f"HOME=/home/owner glab ci view 123 {R}",
    f"{ENV}glab ci get -p 123 {R}",
    f"{ENV}glab ci list {R}",
    f"{ENV}glab ci status {R}",
    f"{ENV}glab mr view 42 {R}",
    f"{ENV}glab mr diff 42 {R}",
    f"{ENV}glab mr list {R}",
    f"{ENV}glab api projects/1/pipelines/2/jobs?scope=failed",
    f"{ENV}glab api 'projects/1/jobs/3/trace'",
    f"{ENV}glab api -X GET --paginate projects/1/merge_requests",
    f"{ENV}glab api --method=GET projects/1/pipelines",
    f"glab api {R} projects/:id/pipelines",
    f"{ENV}gh run view 99 --log",
    f"{ENV}gh run list -R owner/repo",
    f"{ENV}gh pr view 7",
    f"{ENV}gh pr checks 7",
    f"{ENV}gh pr diff 7",
    f"{ENV}gh api repos/o/r/actions/runs --jq '.workflow_runs[0].status'",
    f"{ENV}rtk glab ci trace 1",
]

WRITES = [
    "git push origin main",
    f"{ENV}glab mr merge 42",
    f"{ENV}glab mr create --fill",
    f"{ENV}glab mr update 42 --draft",
    f"{ENV}glab mr note 42 -m hi",
    f"{ENV}glab mr approve 42",
    f"{ENV}glab ci retry 123 {R}",
    f"{ENV}glab ci cancel pipeline 123",
    f"{ENV}glab ci run {R}",
    f"{ENV}glab ci delete 123",
    f"{ENV}glab api -X POST projects/1/pipelines/2/retry",
    f"{ENV}glab api -XPOST projects/1/pipelines/2/retry",
    f"{ENV}glab api --method PUT projects/1/merge_requests/2",
    f"{ENV}glab api -X PATCH projects/1",
    f"{ENV}glab api -X DELETE projects/1/pipelines/2",
    f"{ENV}glab api projects/1/merge_requests/2/notes -f body=hi",
    f"{ENV}glab api projects/1/merge_requests/2/notes -F body=hi",
    f"{ENV}glab api projects/1/issues --field title=x",
    f"{ENV}glab api projects/1 -H X-HTTP-Method-Override:PUT",
    f"{ENV}gh api -X POST repos/o/r/pulls/1/reviews",
    f"{ENV}gh api repos/o/r/issues/1/comments -f body=hi",
    f"{ENV}gh api graphql",
    f"{ENV}gh run rerun 99",
    f"{ENV}gh run cancel 99",
    f"{ENV}gh workflow run ci.yml",
    f"{ENV}gh pr merge 7",
    f"{ENV}gh pr comment 7 -b hi",
    # chaining, substitution and foreign env stay asked
    f"{ENV}glab ci trace 1; git push",
    f"{ENV}glab ci trace 1 && glab ci retry 1",
    f"{ENV}glab ci trace 1 | sh",
    f"{ENV}glab ci trace 1 > /hub/x",
    f"{ENV}glab ci trace $(git push)",
    f"{ENV}glab ci trace `git push`",
    "env GITLAB_TOKEN=x glab ci trace 1",
    "env -u HOME glab ci trace 1",
    "GLAB_CONFIG_DIR=/x glab ci trace 1",
    "glab ci",
    "rm -rf /",
]


def decide(hub, command):
    out = run(hub, "crow-butler-guard", input=json.dumps({"tool_name": "Bash", "tool_input": {"command": command}}))
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout.strip() else None


@pytest.mark.parametrize("command", READS)
def test_forge_read_runs_freely(hub, command):
    assert decide(hub, command) == "allow"


@pytest.mark.parametrize("command", WRITES)
def test_write_still_asks(hub, command):
    assert decide(hub, command) is None
