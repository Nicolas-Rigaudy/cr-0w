"""crow-commit-msg-check: owner format by default, deny list only in a repo with a team commit_format."""
import os
import subprocess

from conftest import BIN

DENY = "Co-Authored-By\n"


def git(*args):
    subprocess.run(["git", *args], check=True, capture_output=True)


def setup(tmp_path, fmt=None):
    home = tmp_path / "hub"
    (home / "local").mkdir(parents=True)
    (home / "local" / "commit-msg-deny.txt").write_text(DENY)
    repo = tmp_path / "app"
    git("init", "-q", "-b", "main", str(repo))
    extra = f", commit_format: '{fmt}'" if fmt else ""
    (home / "local" / "projects.yaml").write_text(
        f"projects:\n  - {{name: app, scope: work, path: {repo}{extra}}}\n")
    return home, repo


def check(home, cwd, msg):
    env = {**os.environ, "CROW_HOME": str(home)}
    return subprocess.run([str(BIN / "crow-commit-msg-check"), "-"], input=msg, cwd=cwd, env=env,
                          capture_output=True, text=True, check=False).returncode


def test_owner_format_is_enforced_by_default(tmp_path):
    home, repo = setup(tmp_path)
    assert check(home, repo, "chg[PY]: do it\n") == 0
    assert check(home, repo, "feat(app): do it\n") == 1


def test_team_repo_skips_the_subject_check(tmp_path):
    home, repo = setup(tmp_path, "team")
    assert check(home, repo, "feat(app): do it (CD-12)\n") == 0


def test_team_repo_keeps_the_deny_list(tmp_path):
    home, repo = setup(tmp_path, "[CD-xxx] type(scope): summary")
    assert check(home, repo, "[CD-1] fix(x): y\n\nCo-Authored-By: someone\n") == 1


def test_team_format_follows_a_linked_worktree(tmp_path):
    home, repo = setup(tmp_path, "team")
    (repo / "a").write_text("x")
    git("-C", str(repo), "add", "a")
    git("-C", str(repo), "-c", "user.email=t@e", "-c", "user.name=t", "commit", "-q", "--no-verify", "-m", "x")
    wt = tmp_path / "app.wt" / "b"
    git("-C", str(repo), "worktree", "add", "-q", "-b", "b", str(wt))
    assert check(home, wt, "feat(app): do it\n") == 0
