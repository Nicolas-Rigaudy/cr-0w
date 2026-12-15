"""crow-agent-rules: the shared rules reach every cdx profile home and team repos get a local commit format."""
import importlib.machinery
import importlib.util
import io
import subprocess

import yaml
from conftest import BIN

loader = importlib.machinery.SourceFileLoader("crow_agent_rules", str(BIN / "crow-agent-rules"))
spec = importlib.util.spec_from_loader("crow_agent_rules", loader)
ar = importlib.util.module_from_spec(spec)
loader.exec_module(ar)


def setup(tmp_path, monkeypatch):
    home = tmp_path / "home"
    (home / "local").mkdir(parents=True)
    team = tmp_path / "team"
    subprocess.run(["git", "init", "-q", str(team)], check=True)
    (home / "local" / "projects.yaml").write_text(yaml.safe_dump({"projects": [
        {"name": "team-app", "path": str(team), "commit_format": '"[CD-xxx] type(scope): summary"'},
        {"name": "own", "path": str(tmp_path / "own")},
    ]}))
    profiles = tmp_path / "profiles"
    for name in ("a", "b"):
        (profiles / name).mkdir(parents=True)
    monkeypatch.setattr(ar.crow_lib, "cdx_sessions", lambda all_profiles=False: [])
    kw = {"home": home, "profiles": str(profiles), "engine": "/eng"}
    return kw, profiles, team


def test_write_reaches_every_profile_and_keeps_owner_text(tmp_path, monkeypatch):
    kw, profiles, team = setup(tmp_path, monkeypatch)
    own = profiles / "a" / "claude-home" / ".claude" / "CLAUDE.md"
    own.parent.mkdir(parents=True)
    own.write_text("@RTK.md\n")
    assert ar.check(out=io.StringIO(), **kw) == 3
    assert ar.write(out=io.StringIO(), **kw) == 3
    assert ar.check(out=io.StringIO(), **kw) == 0
    text = own.read_text()
    assert text.startswith("@RTK.md\n")
    for needle in ("type[SCOPE]: message", "home/local/owner-prefs.md", "crow talk hub", "/eng/bin/crow-signal",
                   "Done means landed on main", "No AI attribution"):
        assert needle in text
    b = (profiles / "b" / "claude-home" / ".claude" / "CLAUDE.md").read_text()
    assert b.startswith(ar.START)
    local = (team / "CLAUDE.local.md").read_text()
    assert "[CD-xxx] type(scope): summary" in local
    assert "CLAUDE.local.md" in (team / ".git" / "info" / "exclude").read_text().splitlines()
    assert subprocess.run(["git", "-C", str(team), "status", "--porcelain"], capture_output=True, check=False,
                          text=True).stdout == ""


def test_rewrite_replaces_the_block_only(tmp_path, monkeypatch):
    kw, profiles, _ = setup(tmp_path, monkeypatch)
    ar.write(out=io.StringIO(), **kw)
    f = profiles / "a" / "claude-home" / ".claude" / "CLAUDE.md"
    f.write_text(f.read_text().replace("No AI attribution", "old line") + "\nowner note\n")
    assert ar.check(out=io.StringIO(), **kw) == 1
    ar.write(out=io.StringIO(), **kw)
    text = f.read_text()
    assert text.count(ar.START) == 1 and "old line" not in text and text.rstrip().endswith("owner note")
    assert ar.write(out=io.StringIO(), **kw) == 0


def test_dry_run_writes_nothing(tmp_path, monkeypatch):
    kw, profiles, team = setup(tmp_path, monkeypatch)
    assert ar.write(dry_run=True, out=io.StringIO(), **kw) == 3
    assert not (profiles / "a" / "claude-home").exists() and not (team / "CLAUDE.local.md").exists()
