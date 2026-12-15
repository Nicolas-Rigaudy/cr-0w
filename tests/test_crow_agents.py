"""crow-agents: shared reviewer and verifier agents, linked into a repo like a hub skill."""
import os
import re
import subprocess
from pathlib import Path

from conftest import BIN, run

AGENTS = BIN.parent / ".claude" / "agents"


def repo(tmp_path, name="repo", ignore=None):
    r = tmp_path / name
    r.mkdir()
    subprocess.run(["git", "init", "-q", str(r)], check=True)
    if ignore is not None:
        (r / ".gitignore").write_text(ignore)
    return r


def registry(hub, path):
    home, _ = hub
    (home / "local" / "projects.yaml").write_text(
        f"projects:\n  - name: demo\n    aliases: [dm]\n    path: {path}\n")


def test_shared_agents_have_role_card_models():
    models = {p.stem: re.search(r"^model:\s*(\S+)", p.read_text(), re.M).group(1)
              for p in AGENTS.glob("cr-0w-*.md")}
    assert models == {"cr-0w-reviewer": "opus", "cr-0w-verifier": "sonnet"}
    for p in AGENTS.glob("cr-0w-*.md"):
        head = p.read_text().split("---")[1]
        assert f"name: {p.stem}" in head and "description:" in head and "tools:" in head


def test_link_by_alias_makes_absolute_links_and_excludes_them(hub, tmp_path):
    r = repo(tmp_path)
    registry(hub, r)
    out = run(hub, "crow-agents", "link", "dm")
    assert out.returncode == 0, out.stderr
    for name in ("cr-0w-reviewer", "cr-0w-verifier"):
        dst = r / ".claude" / "agents" / f"{name}.md"
        assert dst.is_symlink() and os.readlink(dst) == str(AGENTS / f"{name}.md")
    exclude = (r / ".git" / "info" / "exclude").read_text().splitlines()
    assert "/.claude/agents/cr-0w-reviewer.md" in exclude
    status = subprocess.run(["git", "-C", str(r), "status", "--porcelain"], capture_output=True, text=True).stdout
    assert status == ""


def test_link_twice_is_idempotent(hub, tmp_path):
    r = repo(tmp_path)
    assert run(hub, "crow-agents", "link", str(r)).returncode == 0
    out = run(hub, "crow-agents", "link", str(r))
    assert out.returncode == 0 and "already linked" in out.stdout
    exclude = (r / ".git" / "info" / "exclude").read_text().splitlines()
    assert exclude.count("/.claude/agents/cr-0w-verifier.md") == 1


def test_link_leaves_exclude_alone_when_gitignore_covers_claude(hub, tmp_path):
    r = repo(tmp_path, ignore=".claude/\n")
    before = (r / ".git" / "info" / "exclude").read_text()
    out = run(hub, "crow-agents", "link", str(r))
    assert out.returncode == 0, out.stderr
    assert (r / ".git" / "info" / "exclude").read_text() == before
    assert "added to" not in out.stdout


def test_link_never_overwrites_a_real_file(hub, tmp_path):
    r = repo(tmp_path)
    own = r / ".claude" / "agents" / "cr-0w-reviewer.md"
    own.parent.mkdir(parents=True)
    own.write_text("repo's own\n")
    out = run(hub, "crow-agents", "link", str(r))
    assert out.returncode == 1
    assert "cr-0w-reviewer blocked" in out.stdout
    assert own.read_text() == "repo's own\n" and not own.is_symlink()
    assert (r / ".claude" / "agents" / "cr-0w-verifier.md").is_symlink()


def test_status_and_unlink(hub, tmp_path):
    r = repo(tmp_path)
    assert "cr-0w-reviewer missing" in run(hub, "crow-agents", "status", str(r)).stdout
    run(hub, "crow-agents", "link", str(r))
    assert "cr-0w-verifier linked" in run(hub, "crow-agents", "status", str(r)).stdout
    out = run(hub, "crow-agents", "unlink", str(r))
    assert out.returncode == 0
    assert not list((r / ".claude" / "agents").iterdir())


def test_unlink_keeps_a_foreign_link(hub, tmp_path):
    r = repo(tmp_path)
    other = tmp_path / "elsewhere.md"
    other.write_text("x")
    dst = r / ".claude" / "agents" / "cr-0w-reviewer.md"
    dst.parent.mkdir(parents=True)
    dst.symlink_to(other)
    run(hub, "crow-agents", "unlink", str(r))
    assert dst.is_symlink()
    assert "cr-0w-reviewer blocked" in run(hub, "crow-agents", "status", str(r)).stdout


def test_link_into_a_worktree_uses_the_common_exclude(hub, tmp_path):
    r = repo(tmp_path)
    subprocess.run(["git", "-C", str(r), "commit", "-q", "--allow-empty", "-m", "init"], check=True,
                   env={**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
                        "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"})
    wt = tmp_path / "wt"
    subprocess.run(["git", "-C", str(r), "worktree", "add", "-q", str(wt)], check=True)
    out = run(hub, "crow-agents", "link", str(wt))
    assert out.returncode == 0, out.stderr
    assert "/.claude/agents/cr-0w-reviewer.md" in (r / ".git" / "info" / "exclude").read_text()


def test_unknown_target_fails(hub, tmp_path):
    out = run(hub, "crow-agents", "link", "no-such-project")
    assert out.returncode != 0 and "not a registered project" in out.stderr


def test_list_names_the_models(hub):
    out = run(hub, "crow-agents", "list")
    assert "cr-0w-reviewer  model=opus" in out.stdout
    assert "cr-0w-verifier  model=sonnet" in out.stdout
