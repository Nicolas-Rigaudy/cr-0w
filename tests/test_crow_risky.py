"""The shared risky-action list (item_448, AC4): one file, read by runs, the supervisor and the guards."""
import json
import os
import sys
from pathlib import Path

import pytest
from conftest import run

BIN = Path(__file__).resolve().parent.parent / "bin"
sys.path.insert(0, str(BIN))
import crow_approval
import crow_lib
import crow_risky

WT = "/repo.wt/item"
ROOTS = {"cwd": WT, "write_roots": [WT, "/hub", "/vault/crow"], "rm_roots": [WT]}

ALLOWED = [
    ("Bash", {"command": "git worktree add ../repo.wt/x -b x"}),
    ("Bash", {"command": "go build ./..."}),
    ("Bash", {"command": "npm test"}),
    ("Bash", {"command": "cd tools/nest && npm run build"}),
    ("Bash", {"command": "git commit -m 'chg[PY]: x'"}),
    ("Bash", {"command": "git merge-base main HEAD"}),
    ("Bash", {"command": "git rebase main"}),
    ("Bash", {"command": "rg -n 'curl ' bin/"}),
    ("Bash", {"command": "grep -rn aws docs/"}),
    ("Bash", {"command": "rm -rf build dist"}),
    ("Bash", {"command": "rm -rf node_modules/.cache/*"}),
    ("Bash", {"command": "gh pr view 7"}),
    ("Bash", {"command": "glab mr view 42"}),
    ("Bash", {"command": "bin/crow-check"}),
    ("Edit", {"file_path": WT + "/bin/x.py"}),
    ("Write", {"file_path": "/hub/logics/backlog/item_1.md"}),
    ("Write", {"file_path": "/vault/crow/Research/x.md"}),
    ("Read", {"file_path": "/etc/hosts"}),
    ("mcp__claude_ai_Gmail__search_threads", {}),
    ("mcp__core__runs", {}),
]

DENIED = [
    ("Bash", {"command": "git push origin main"}, "push"),
    ("Bash", {"command": "git push --force-with-lease"}, "push"),
    ("Bash", {"command": "cd x && git -C /r push"}, "push"),
    ("Bash", {"command": "gh pr create --fill"}, "forge"),
    ("Bash", {"command": "gh pr comment 7 -b hi"}, "forge"),
    ("Bash", {"command": "glab mr merge 42"}, "merge"),
    ("Bash", {"command": "glab mr note 42 -m x"}, "forge"),
    ("Bash", {"command": "glab api -X POST projects/1/issues"}, "forge"),
    ("Bash", {"command": "curl -X POST https://api.example.com/x"}, "http"),
    ("Bash", {"command": "echo {} | curl -d @- https://x"}, "http"),
    ("Bash", {"command": "terraform apply -auto-approve"}, "infra"),
    ("Bash", {"command": "kubectl --context prod delete pod x"}, "infra"),
    ("Bash", {"command": "aws s3 rm s3://b/k"}, "cloud"),
    ("Bash", {"command": "helm upgrade app ./chart"}, "cloud"),
    ("Bash", {"command": "jira issue create -tTask"}, "jira"),
    ("Bash", {"command": "sendmail a@b.c < m.txt"}, "mail"),
    ("Bash", {"command": "git reset --hard origin/main"}, "git-destroy"),
    ("Bash", {"command": "git clean -fdx"}, "git-destroy"),
    ("Bash", {"command": "git branch -D old"}, "git-destroy"),
    ("Bash", {"command": "git stash drop"}, "git-destroy"),
    ("Bash", {"command": "rm -rf /srv/elsewhere/project"}, "rm-outside"),
    ("Bash", {"command": "rm -rf ../other"}, "rm-outside"),
    ("Bash", {"command": "rm -rf ~"}, "rm-outside"),
    ("Bash", {"command": "rm -rf $DIR/x"}, "rm-outside"),
    ("Bash", {"command": "rm -rf ."}, "rm-outside"),
    ("Bash", {"command": "cd / && rm -rf tmp/x"}, "rm-outside"),
    ("mcp__claude_ai_Gmail__send_message", {}, "mail"),
    ("mcp__teams__post_message", {}, "teams"),
    ("mcp__atlassian__createJiraIssue", {}, "atlassian"),
    ("mcp__atlassian__updateConfluencePage", {}, "atlassian"),
    ("mcp__notion__notion-create-pages", {}, "mcp-write"),
    ("Bash", {"command": "bash -c 'curl -d x https://x'"}, "http"),
    ("Write", {"file_path": "/srv/elsewhere/.bashrc"}, "write-outside"),
    ("Edit", {"file_path": "../other-repo/x.py"}, "write-outside"),
]


@pytest.mark.parametrize("tool,inp", ALLOWED)
def test_usual_work_is_allowed(tool, inp):
    assert crow_risky.action(tool, inp, **ROOTS) is None


@pytest.mark.parametrize("tool,inp,want", DENIED)
def test_risky_actions_are_named(tool, inp, want):
    assert crow_risky.action(tool, inp, **ROOTS) == want


def test_owner_only_subset_is_unchanged():
    assert crow_approval.approval_action("Bash", {"command": "git push"}) == "push"
    assert crow_approval.approval_action("Bash", {"command": "gh pr merge 1"}) == "merge"
    assert crow_approval.approval_action("Bash", {"command": "tofu destroy"}) == "infra"
    assert crow_approval.approval_action("mcp__m365__send_mail", {}) == "mail"
    assert crow_approval.approval_action("mcp__teams__send", {}) == "teams"
    # an agent answering a permission prompt with allow is the owner's call (item_462)
    assert crow_approval.approval_action("Bash", {"command": "bin/crow-prompt answer --pid 1 --prompt p --option allow --confirm x"}) == "approve"
    assert crow_approval.approval_action("Bash", {"command": "bin/crow-prompt answer --pid 1 --prompt p --option deny"}) is None
    # risky for runs, still the session's own call in an interactive session
    assert crow_approval.approval_action("Bash", {"command": "curl https://x"}) is None
    assert crow_approval.approval_action("Bash", {"command": "git reset --hard"}) is None


def test_deny_rules_come_from_the_one_file():
    d = json.loads((BIN.parent / "share" / "risky-actions.json").read_text())
    rules = crow_risky.deny_rules()
    for p in d["deny_prefixes"]:
        assert f"Bash({p}:*)" in rules and f"Bash(rtk {p}:*)" in rules
    assert set(d["deny_tools"]) <= set(rules)
    assert crow_lib.RUN_DENY == crow_risky.deny_rules(run=True)
    assert "Bash(git merge:*)" in rules and "Bash(git merge:*)" not in crow_lib.RUN_DENY
    assert set(d["owner_only"]) <= {a for a, _ in d["bash_patterns"] + d["tool_patterns"]}


def test_free_run_settings_carry_the_guard(tmp_path):
    write, rm = crow_lib.free_roots(str(tmp_path / "wt"), None, str(tmp_path / "hub"))
    assert rm == [os.path.realpath(tmp_path / "wt")]
    assert os.path.realpath(tmp_path / "hub") in write
    s = crow_lib.sandbox_settings("task", guard=(write, rm))
    assert "Bash(git push:*)" in s["permissions"]["deny"] and "WebFetch" in s["permissions"]["deny"]
    cmd = s["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
    assert "crow-run-guard" in cmd and "--rm-root" in cmd
    assert "hooks" not in crow_lib.sandbox_settings("review")


@pytest.mark.parametrize("kind,provider,perm,isolate,want", [
    ("task", "claude", "full", False, True),
    ("retro", "claude", "full", False, True),
    ("review", "claude", "full", False, False),
    ("ritual", "claude", "full", False, False),
    ("task", "codex", "full", False, False),
    ("task", "claude", "default", False, False),
    ("task", "claude", "full", True, False),
])
def test_which_runs_are_free(kind, provider, perm, isolate, want):
    assert crow_lib.free_run(kind, provider, perm, isolate) is want


def test_run_guard_hook(hub, tmp_path):
    wt = tmp_path / "wt"
    wt.mkdir()

    def go(tool, **inp):
        r = run(hub, "crow-run-guard", "--write-root", str(wt), "--rm-root", str(wt),
                input=json.dumps({"tool_name": tool, "tool_input": inp, "cwd": str(wt)}))
        assert r.returncode == 0, r.stderr
        return json.loads(r.stdout)["hookSpecificOutput"]["permissionDecision"] if r.stdout.strip() else None
    assert go("Bash", command="git worktree add ../wt2 -b b") is None
    assert go("Bash", command="go build ./...") is None
    assert go("Bash", command="git push") == "deny"
    assert go("Bash", command="rm -rf /etc") == "deny"
    assert go("Write", file_path=str(wt / "a.py")) is None
    assert go("Write", file_path=str(tmp_path / "elsewhere.py")) == "deny"


def test_run_guard_lets_runs_land_in_personal_repos():
    import importlib.util
    from importlib.machinery import SourceFileLoader
    loader = SourceFileLoader("crow_run_guard", str(BIN / "crow-run-guard"))
    guard = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(guard)
    projects = [{"path": "/home/me/mine", "scope": "personal"}, {"path": "/work/app", "scope": "work"}]

    def go(cmd, cwd):
        ev = {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": cwd}
        got = guard.decide(ev, [cwd], [cwd], projects)
        return got[0] if got else None
    assert go("git merge --ff-only item-1", "/home/me/mine") is None
    assert go("git -C /home/me/mine merge --ff-only item-1", "/home/me/mine.wt/item-1") is None
    assert go("git merge --ff-only item-1", "/work/app") == "deny"
    assert go("git -C /work/app merge item-1", "/home/me/mine") == "deny"
    assert go("gh pr merge 3", "/home/me/mine") == "deny"
    assert go("git push", "/home/me/mine") == "deny"
