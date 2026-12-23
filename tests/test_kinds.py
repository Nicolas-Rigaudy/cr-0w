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
MAPPED = {"research": "review", "write": "review", "review": "review", "build": "build", "design": "build",
          "plan": "build", "repair": "build", "review-fix": "build", "retro": "retro", "oneshot": "oneshot",
          "ritual": "ritual"}
# What each old `crow dispatch --kind` gave before the lists moved to the kind files (item_491).
BEFORE = json.loads((FIXTURES / "dispatch_kinds.json").read_text())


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
    """Moving the lists into the kind files changed no run's rights."""
    run = _resolve(name)
    box = BEFORE[{"build": "task"}.get(MAPPED[name], MAPPED[name])]
    tools = [t for t in run["tools"] if t not in kinds.WEB_TOOLS] if name == "research" else run["tools"]
    assert (tools, run["bash"], run["mcp"]) == (box["tools"], box["bash"], box["mcp"])


@pytest.mark.parametrize("name", SHIPPED)
def test_only_research_reaches_the_web(name):
    """item_492: research gets WebSearch and WebFetch; every other kind has both denied and not allowed."""
    spec = kinds.run_spec(name)
    perms = crow_lib.sandbox_settings(MAPPED[name], spec=spec)["permissions"]
    web = set(kinds.WEB_TOOLS)
    if name == "research":
        assert spec["network"] == "web" and spec["mcp"] == []
        assert web <= set(perms["allow"]) and not web & set(perms["deny"])
        assert set(crow_lib.run_deny()) - set(perms["deny"]) == web  # nothing else is lifted
    else:
        assert spec["network"] == "none"
        assert web <= set(perms["deny"]) and not web & set(perms["allow"])


@pytest.mark.parametrize("kind", crow_lib.DISPATCH_KINDS)
def test_dispatch_kinds_have_no_web(kind):
    """item_492 AC3: a run without a mission kind, build first, has the web tools denied."""
    perms = crow_lib.sandbox_settings(kind)["permissions"]
    assert set(kinds.WEB_TOOLS) <= set(perms["deny"]) and not set(kinds.WEB_TOOLS) & set(perms["allow"])


def test_web_with_mcp_or_a_secret_fails_to_load(monkeypatch):
    """item_492 AC4."""
    run = yaml.safe_load((REPO / "share" / "kinds" / "research.yaml").read_text())["run"]
    with pytest.raises(kinds.KindError, match=r"run\.mcp: .*network: web"):
        kinds.resolve_run({**run, "mcp": ["context7"]}, str(REPO / "share" / "kinds"))
    with pytest.raises(kinds.KindError, match=r"run\.tools: .*needs network: web"):
        kinds.resolve_run({**run, "network": "none"}, str(REPO / "share" / "kinds"))
    spec = kinds.run_spec("research")
    with pytest.raises(ValueError, match="takes no MCP server"):
        crow_lib.sandbox_settings("review", spec={**spec, "mcp": ["context7"]})
    for key in ("review", "research"):
        monkeypatch.setattr(crow_lib, "RUN_KEEP_ENV", {key: ["GH_TOKEN"]})
        with pytest.raises(ValueError, match="GH_TOKEN"):
            crow_lib.sandbox_settings("review", spec=spec)
        crow_lib.sandbox_settings("review")  # a kind without web may keep an approved one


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
    src = (REPO / "share" / "kinds" / "research.yaml").read_text().replace("effort: medium", "effort: low")
    (tmp_path / "local" / "kinds" / "research.yaml").write_text(src)
    dirs = kinds.kind_dirs(str(tmp_path))
    assert kinds.load("research", dirs)["effort"] == "low"
    assert kinds.load("build", dirs)["path"].startswith(kinds.SHARE_KINDS)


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
    brief = crow_lib.run_brief("build", "Fix X.", kinds.run_spec("build"))
    assert "If 60 tool calls pass without a confirmed cause" in brief
    assert brief.count("Run budget") == 1


def test_sandbox_settings_take_the_kind_file(tmp_path, monkeypatch):
    monkeypatch.setitem(crow_lib.MCP_SERVERS, "context7", {"command": "c7"})
    spec = {**kinds.run_spec("research"), "tools": ["Read"], "bash": ["git status"], "mcp": ["context7"], "network": "none"}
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
    base = {"project": "repo", "label": "t", "prompt": "go", "prompt_file": None, "kind": "build", "power": None,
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
    src = (REPO / "share" / "kinds" / "research.yaml").read_text().replace("mcp: []", "mcp: [nowhere]").replace(
        "WebSearch, WebFetch, ", "").replace("network: web", "network: none")
    (tmp_path / "local" / "kinds" / "research.yaml").write_text(src)
    monkeypatch.setattr(cr.kinds, "kind_dirs", lambda home=None: [str(tmp_path / "local" / "kinds"), str(REPO / "share" / "kinds")])
    with pytest.raises(SystemExit, match=r"run\.mcp: no server config for nowhere"):
        cr.dispatch(_args(kind="review", mission_kind="research"))


@pytest.mark.parametrize("old", sorted(BEFORE))
def test_old_kind_names_keep_their_settings(old):
    """item_491 AC2: same tools, model, effort, budget and caps as before the kind files."""
    kind, profile = crow_lib.canonical_kind(old)
    got, want = kinds.dispatch_settings(kind, profile), BEFORE[old]
    for k in ("model", "effort", "budget_usd", "time_min", "call_cap"):
        assert got[k] == want[k], k
    run = _resolve(kind)
    for k in ("tools", "bash", "mcp", "isolate", "checkout"):
        assert run[k] == want[k], k
    assert (kind in crow_lib.FREE_KINDS) == want["free"]


@pytest.mark.parametrize("old,new", [("task", "build"), ("mech", "build --profile mech")])
def test_an_old_kind_name_hints_once_and_runs(cr, capsys, monkeypatch, old, new):
    """AC3; a queued launch re-run by the drain already said it."""
    monkeypatch.delenv("CROW_LAUNCH_QUEUED", raising=False)  # set in a run the launch queue started
    cr.dispatch(_args(kind=old))
    r = capsys.readouterr()
    assert r.err.count(f"crow: kind '{old}' is now '{new}'") == 1
    assert "is now" not in r.out and "/build-free-" in r.out
    monkeypatch.setenv("CROW_LAUNCH_QUEUED", "q1")
    cr.dispatch(_args(kind=old))
    assert "is now" not in capsys.readouterr().err


def test_new_kind_names_print_no_hint(cr, capsys):
    cr.dispatch(_args(kind="build", profile="mech"))
    r = capsys.readouterr()
    assert "is now" not in r.err and "claude-sonnet" in r.out


def test_an_unknown_profile_is_refused(cr):
    with pytest.raises(SystemExit, match=r"unknown profile 'nope' \(valid: mech\)"):
        cr.dispatch(_args(kind="build", profile="nope"))


def test_a_restarted_run_keeps_its_kind_and_profile(cr):
    assert cr.kind_args({"kind": "build", "profile": "mech"}) == ["--kind", "build", "--profile", "mech"]
    assert cr.kind_args({"kind": "mech"}) == ["--kind", "build", "--profile", "mech"]  # rows from before the rename
    assert cr.kind_args({"kind": "task"}) == cr.kind_args({}) == ["--kind", "build"]
    assert cr.kind_args({"kind": "ritual"}) == ["--kind", "ritual"]


@pytest.mark.parametrize("change,field", [
    ({"mech": {"model": "gpt"}}, "profiles.mech.model"), ({"mech": {"effort": "max"}}, "profiles.mech.effort"),
    ({"mech": {"budget_usd": 0}}, "profiles.mech.budget_usd"), ({"mech": {"tools": ["Bash"]}}, "profiles.mech.tools"),
    ({"mech": 3}, "profiles.mech")])
def test_a_malformed_profile_names_the_field(change, field):
    with pytest.raises(kinds.KindError, match=field.replace(".", r"\.")):
        kinds.check_profiles(change)


def test_mech_reads_its_own_overrides_and_build_the_old_names():
    env = {"CROW_TASK_BUDGET": "9", "CROW_MECH_BUDGET": "4"}

    def budget(kind, profile=None):
        flags, _ = crow_lib.run_flags(kind, "claude", env=env, profile=profile)
        return flags[flags.index("--budget") + 1]

    assert budget("build") == budget("task") == "9"
    assert budget("build", profile="mech") == budget("mech") == "4"
    env["CROW_BUILD_BUDGET"] = "11"
    assert budget("task") == "11"
