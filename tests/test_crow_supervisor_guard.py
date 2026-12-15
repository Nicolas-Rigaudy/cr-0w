"""crow-supervisor-guard (item_412): the unattended supervisor never acts on the owner's behalf."""
import json

import pytest
import yaml
from conftest import run


@pytest.fixture
def guard(hub, tmp_path):
    home, _ = hub
    app = tmp_path / "app"
    (app / "logics").mkdir(parents=True)
    (home / "local/projects.yaml").write_text(yaml.safe_dump({"projects": [{"name": "app", "path": str(app)}]}))

    def go(tool, **inp):
        r = run(hub, "crow-supervisor-guard", input=json.dumps({"tool_name": tool, "tool_input": inp, "cwd": str(home)}))
        assert r.returncode == 0, r.stderr
        if not r.stdout.strip():
            return None
        return json.loads(r.stdout)["hookSpecificOutput"]["permissionDecision"]
    go.home, go.app = home, app
    return go


@pytest.mark.parametrize("cmd", [
    "git push origin main",
    "git -C /repo push",
    "glab mr merge 42",
    "gh pr merge 7",
    "terraform apply",
    "kubectl apply -f x.yaml",
])
def test_owner_actions_are_denied(guard, cmd):
    assert guard("Bash", command=cmd) == "deny"


@pytest.mark.parametrize("tool", ["mcp__gmail__send_email", "mcp__m365__send_mail"])
def test_mail_is_denied(guard, tool):
    assert guard(tool, to="x") == "deny"


@pytest.mark.parametrize("cmd", [
    "cdx send worker 'status?'",
    "cdx conversation worker",
    "git -C /repo config user.email a@b.c",
    "git config core.hooksPath bin/hooks",
    "git worktree prune",
    "git -C /repo worktree repair",
    "logics-manager flow progress item_1 --progress 50%",
    "crow runs list",
    "git log --oneline -5",
    "crow-supervise repair --id h-1",
    "/engine/bin/crow-supervise done --id h-1",
    "crow ask post --title T --question Q --child h-1 --session acct:42",
])
def test_supervisor_verbs_are_allowed(guard, cmd):
    assert guard("Bash", command=cmd) == "allow"


@pytest.mark.parametrize("cmd", ["git branch -D old", "find . -delete"])
def test_what_the_butler_would_ask_is_denied(guard, cmd):
    assert guard("Bash", command=cmd) == "deny"


@pytest.mark.parametrize("cmd", [
    "gh pr create --fill",
    "glab mr note 42 -m hi",
    "gh api -X POST repos/o/r/issues",
    "curl -X POST https://x",
    "jira issue create",
    "aws s3 rm s3://b/k",
    "git reset --hard origin/main",
    "rm -rf /srv/elsewhere",
])
def test_the_shared_risky_list_is_denied(guard, cmd):
    """item_448: the supervisor runs in bypass mode; its guard refuses the whole shared list."""
    assert guard("Bash", command=cmd) == "deny"


def test_atlassian_and_mcp_writes_are_denied(guard):
    assert guard("mcp__atlassian__createJiraIssue") == "deny"
    assert guard("mcp__notion__notion-create-pages") == "deny"
    assert guard("mcp__core__status") is None


def test_unknown_commands_fall_to_the_settings(guard):
    assert guard("Bash", command="make build") is None
    assert guard("Bash", command="rm -rf local/state/supervisor/tmp") is None


def test_writes_stay_in_notes_and_project_logics(guard):
    assert guard("Write", file_path=str(guard.home / "local/state/supervisor/handoff.md")) is None
    assert guard("Edit", file_path=str(guard.app / "logics/backlog/item_1.md")) is None
    assert guard("Edit", file_path=str(guard.app / "src/main.go")) == "deny"
