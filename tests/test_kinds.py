"""item_490: mission kind files carry the run block (tools, Bash prefixes, MCP, preamble)."""
import argparse
import importlib.machinery
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest
import yaml
from conftest import BIN, FIXTURES, REPO

sys.path.insert(0, str(BIN))
import crow_lib
import kinds

SHIPPED = sorted(p.stem for p in (REPO / "share" / "kinds").glob("*.yaml"))
MAPPED = {"research": "review", "write": "review", "review": "review", "build": "task", "design": "task",
          "plan": "task", "repair": "task", "review-fix": "task"}


def _resolve(name, engine="/ENGINE"):
    p = REPO / "share" / "kinds" / f"{name}.yaml"
    grp = kinds.groups(engine, REPO / "share" / "kind-groups.yaml")
    return kinds.resolve_run(yaml.safe_load(p.read_text())["run"], str(p.parent), grp=grp)


def test_every_shipped_kind_matches_the_shared_fixture():
    """AC2: the Go test (contract.TestKindRunsMatchFixture) checks the same file."""
    want = json.loads((FIXTURES / "kind_runs.json").read_text())
    assert sorted(want) == SHIPPED
    for name in SHIPPED:
        assert _resolve(name) == want[name], name


@pytest.mark.parametrize("name", SHIPPED)
def test_kind_keeps_the_sandbox_of_its_crow_runs_kind(name):
    """Moving the lists into the kind files changes no run's rights (RUN_SANDBOX goes in item_491)."""
    run = kinds.run_spec(name)
    box = crow_lib.RUN_SANDBOX[MAPPED[name]]
    assert (run["tools"], run["bash"], run["mcp"]) == (box["tools"], box["bash"], box["mcp"])


@pytest.mark.parametrize("change,field", [
    ({"network": "wifi"}, "run.network"),
    ({"isolate": "maybe"}, "run.isolate"),
    ({"checkout": "theirs"}, "run.checkout"),
    ({"tools": ["read"]}, "run.tools"),
    ({"tools": None}, "run.tools"),
    ({"bash": ["no_such_group"]}, "run.bash"),
    ({"mcp": ["bad name"]}, "run.mcp"),
    ({"call_cap": 0}, "run.call_cap"),
    ({"preamble": {"file": "missing.md"}}, "run.preamble.file"),
    ({"preamble": {"text": "a", "file": "b"}}, "run.preamble"),
    ({"colour": "red"}, "run.colour"),
])
def test_a_malformed_run_block_names_the_field(change, field):
    run = {**yaml.safe_load((REPO / "share" / "kinds" / "research.yaml").read_text())["run"], **change}
    with pytest.raises(kinds.KindError, match=field.replace(".", r"\.")):
        kinds.resolve_run(run, str(REPO / "share" / "kinds"))


def test_local_kinds_override_shipped(tmp_path):
    (tmp_path / "local" / "kinds").mkdir(parents=True)
    src = (REPO / "share" / "kinds" / "research.yaml").read_text().replace("network: none", "network: web")
    (tmp_path / "local" / "kinds" / "research.yaml").write_text(src)
    assert kinds.run_spec("research", kinds.kind_dirs(str(tmp_path)))["network"] == "web"
    assert kinds.run_spec("build", kinds.kind_dirs(str(tmp_path)))["network"] == "none"


def test_unknown_kind_is_refused():
    with pytest.raises(kinds.KindError, match="unknown kind"):
        kinds.run_spec("nope")


def test_research_brief_gets_the_short_preamble(monkeypatch):
    """AC4: the research preamble replaces the build footer and is shorter."""
    monkeypatch.delenv("CROW_REVIEW_CALL_CAP", raising=False)
    monkeypatch.delenv("CROW_TASK_CALL_CAP", raising=False)
    spec = kinds.run_spec("research")
    brief = crow_lib.run_brief("review", "Find X.", spec)
    assert spec["preamble"].strip() in brief
    assert "Run budget" not in brief
    old = crow_lib.RUN_FOOTER.format(cap=60)
    assert len(spec["preamble"]) < len(old)


def test_build_brief_keeps_the_budget_line(monkeypatch):
    monkeypatch.delenv("CROW_TASK_CALL_CAP", raising=False)
    brief = crow_lib.run_brief("task", "Fix X.", kinds.run_spec("build"))
    assert "If 60 tool calls pass without a confirmed cause" in brief
    assert brief.count("Run budget") == 1


def test_sandbox_settings_take_the_kind_file(tmp_path, monkeypatch):
    monkeypatch.setitem(crow_lib.MCP_SERVERS, "context7", {"command": "c7"})
    spec = {**kinds.run_spec("research"), "tools": ["Read"], "bash": ["git status"], "mcp": ["context7"]}
    allow = crow_lib.sandbox_settings("review", spec=spec)["permissions"]["allow"]
    assert "Read" in allow and "Grep" not in allow and "Bash(git status:*)" in allow
    args = crow_lib.sandbox_args("review", state=str(tmp_path), spec=spec)
    assert (tmp_path / "run-sandbox" / "kind-research.json").is_file()
    assert (tmp_path / "run-sandbox" / "kind-research.mcp.json").is_file()
    assert "--mcp-config" in args


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_kinds", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_kinds", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    repo = tmp_path / "repo"
    (repo / ".git").mkdir(parents=True)
    monkeypatch.setattr(mod, "project", lambda name: {"name": "repo", "path": str(repo)})
    monkeypatch.setattr(mod, "pick_account", lambda a: "main")
    monkeypatch.setattr(mod, "running_runs", list)
    monkeypatch.setattr(mod.crow_lib, "provider_of", lambda acct, status=None: "claude")
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 0))
    return mod


def _args(**kw):
    base = {"project": "repo", "label": "t", "prompt": "go", "prompt_file": None, "kind": "task", "power": None,
            "model": None, "budget": None, "context": "day", "dry_run": True, "permission": None, "force": False,
            "logics": None, "resumes": None, "cwd": None, "account": None, "isolate": False, "continue_run": None,
            "write_dir": None, "mission": None, "end_state": None, "timeout_min": None, "json": False,
            "mission_kind": None}
    return argparse.Namespace(**{**base, **kw})


@pytest.mark.parametrize("name", SHIPPED)
def test_dry_run_shows_the_kind_settings(cr, capsys, name):
    """AC3: a mission run of each kind gets the tools its file lists."""
    cr.dispatch(_args(kind=MAPPED[name], mission_kind=name))
    out = capsys.readouterr().out
    run = kinds.run_spec(name)
    assert f"kind {name}: tools {', '.join(run['tools'])};" in out
    cmd = out.split()
    settings = cmd[cmd.index("--settings") + 1] if "--settings" in cmd else next(
        c.split("--settings")[1].split()[0] for c in cmd if "--settings" in c)
    assert f"kind-{name}" in settings
    allow = json.loads(Path(settings).read_text())["permissions"]["allow"]
    assert set(run["tools"]) <= set(allow)
    assert {f"Bash({c}:*)" for c in run["bash"] if not c.endswith("/")} <= set(allow)


def test_dry_run_refuses_an_unknown_kind(cr):
    with pytest.raises(SystemExit, match="unknown kind"):
        cr.dispatch(_args(mission_kind="nope"))


def test_dry_run_refuses_an_mcp_server_without_config(cr, tmp_path, monkeypatch):
    (tmp_path / "local" / "kinds").mkdir()
    src = (REPO / "share" / "kinds" / "research.yaml").read_text().replace("mcp: []", "mcp: [nowhere]")
    (tmp_path / "local" / "kinds" / "research.yaml").write_text(src)
    monkeypatch.setattr(cr.kinds, "kind_dirs", lambda home=None: [str(tmp_path / "local" / "kinds")])
    with pytest.raises(SystemExit, match=r"run\.mcp: no server config for nowhere"):
        cr.dispatch(_args(kind="review", mission_kind="research"))
