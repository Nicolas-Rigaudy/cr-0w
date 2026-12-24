import datetime as dt
import json

from conftest import run

TODAY = dt.date.today()
OLD = TODAY - dt.timedelta(days=20)
MONDAY = TODAY - dt.timedelta(days=TODAY.weekday())

REGISTRY = """\
vault: {path: null, crow_dir: null}
projects:
  - {name: api, aliases: [backend], scope: work, path: /x}
  - {name: toy, scope: personal, path: /y}
"""

THREADS = f"""\
# Open threads

## Me
- [ ] {TODAY} [backend] fix the seed
- [ ] {OLD} [toy] polish the readme
- [x] {TODAY} [work] done already

## Crow
- [ ] {TODAY} [hub] crow item

## Waiting
- [ ] {OLD} [work] vendor answer
"""


def setup(hub, extra_env=None):
    home, _ = hub
    state = home / "local" / "state"
    (home / "local" / "projects.yaml").write_text(REGISTRY)
    (home / "local" / "context.md").write_text(
        "- Confluence daily page: https://x/pages/1/Daily (space dt, page id 431)\n"
        "- Atlassian cloudId: 1d9177cb-ebdb-4a95-a1af-54c78e01130c (Jira project CD).\n")
    (state / "open-threads.md").write_text(THREADS)
    (state / "activity").mkdir()
    (state / "activity" / f"{TODAY}.md").write_text("- 09:00 [hub] brief\n")
    (state / "activity" / f"{OLD}.md").write_text("- 09:00 [hub] old\n")
    (state / "decisions.md").write_text(f"# Decisions\n\n## {OLD} [hub] old one\nx\n\n## {TODAY} [hub] new one\ny\n")
    (state / "last-daily").write_text(f"{TODAY - dt.timedelta(days=2)}\n")
    env = {"CROW_GATHER_OFFLINE": "1", "CROW_VAULT": str(home / "novault")}
    env.update(extra_env or {})
    return env


def gather(hub, *args, env=None):
    out = run(hub, "crow-gather", *args, "--json", env=env)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_brief_keeps_me_and_waiting_with_stale_flag(hub):
    data = gather(hub, "brief", env=setup(hub))
    threads = data["open_threads"]
    assert threads["Me"] == ["0d [backend] fix the seed", "STALE 20d [toy] polish the readme"]
    assert threads["Waiting"] == ["STALE 20d [work] vendor answer"]
    assert threads["_skipped_counts"] == {"Crow": 1}
    assert [r["line"].split("] ", 2)[-1] for r in data["stale_threads"]][:1] == ["polish the readme"]
    assert data["activity"] == {"skipped": "offline"}
    assert data["checks"] == {"skipped": "offline"}
    assert data["targets"]["activity_log"].startswith("bin/crow-log")


def test_daily_since_last_daily_and_work_threads_only(hub):
    data = gather(hub, "daily", env=setup(hub))
    assert data["since"] == str(TODAY - dt.timedelta(days=1))
    assert data["tracker"] == {"cloud_id": "1d9177cb-ebdb-4a95-a1af-54c78e01130c",
                               "jira_project": "CD", "daily_page_id": "431"}
    assert data["open_threads_work"]["Me"] == ["0d [backend] fix the seed"]
    assert data["open_threads_work"]["Waiting"] == ["STALE 20d [work] vendor answer"]
    assert list(data["activity_logs"]) == [str(TODAY)]


def test_weekly_week_bounds_and_decisions(hub):
    data = gather(hub, "weekly", env=setup(hub))
    assert data["growth"] == {"skipped": "offline"}  # the per-model summaries and growth lines (item_506)
    assert data["monday"] == str(MONDAY)
    assert data["iso_week"] == "{}-W{:02d}".format(*TODAY.isocalendar()[:2])
    assert len(data["decisions"]) == 1 and "new one" in data["decisions"][0]
    assert data["targets"]["rollup"].endswith(data["iso_week"] + ".md")


def test_output_fits_the_budget(hub):
    home, _ = hub
    env = setup(hub, {"CROW_GATHER_BUDGET": "3000"})
    (home / "local" / "state" / "activity" / f"{TODAY}.md").write_text("- line\n" * 2000)
    out = run(hub, "crow-gather", "daily", "--json", env=env)
    assert len(out.stdout) <= 3100
    assert json.loads(out.stdout)["_cut_to_fit"] == [f"activity_logs/{TODAY}"]


def test_vault_notes_when_crow_dir_set(hub):
    home, _ = hub
    env = setup(hub)
    notes = home / "vault" / "CR-0W"
    (notes / "Decisions").mkdir(parents=True)
    (home / "local" / "projects.yaml").write_text(
        REGISTRY.replace("{path: null, crow_dir: null}", f"{{path: {home / 'vault'}, crow_dir: CR-0W}}"))
    (notes / "Open Threads.md").write_text(THREADS.replace("fix the seed", "vault seed"))
    (notes / "Status.md").write_text("vault status\n")
    (notes / "Decisions" / f"{TODAY} new one.md").write_text("y\n")
    (notes / "Decisions" / f"{OLD} old one.md").write_text("x\n")
    brief = gather(hub, "brief", env=env)
    assert brief["open_threads"]["Me"][0] == "0d [backend] vault seed"
    assert brief["status"].startswith("vault status")
    assert brief["state_dir"] == str(home / "local" / "state")
    weekly = gather(hub, "weekly", env=env)
    assert [d.splitlines()[0] for d in weekly["decisions"]] == [f"## {TODAY} new one"]
    assert weekly["targets"]["rollup"].startswith(str(notes / "Rollups"))


def test_brief_drops_the_keys_of_an_off_brick(hub):
    home, _ = hub
    env = setup(hub)
    (home / "crow.yaml").write_text("version: 1\nmodules:\n  afk: false\n  team: false\n")
    data = gather(hub, "brief", env=env)
    assert "afk" not in data and "checks" not in data
    assert "afk" not in data["modules"] and "core" in data["modules"]
    assert data["open_threads"]["Me"]  # the rest still renders


def test_without_crow_yaml_every_default_key_is_there(hub):
    data = gather(hub, "brief", env=setup(hub))
    assert "afk" in data and "checks" in data and "retros" in data
    assert "afk" in data["modules"] and "design" not in data["modules"]


def test_weekly_with_vault_off_reads_threads_from_crow_home_notes(hub):
    home, _ = hub
    env = setup(hub)
    (home / "crow.yaml").write_text("version: 1\nmodules:\n  vault: false\n")
    notes = home / "notes"
    (notes / "Decisions").mkdir(parents=True)
    (notes / "Open Threads.md").write_text(THREADS)
    (notes / "Decisions" / f"{TODAY} new one.md").write_text("y\n")
    data = gather(hub, "weekly", env=env)
    assert "notes" not in data
    assert [d.splitlines()[0] for d in data["decisions"]] == [f"## {TODAY} new one"]
    assert data["activity_logs"]
    assert data["targets"]["rollup"].startswith(str(notes / "Rollups"))


def test_all_optional_bricks_off_still_gather(hub):
    home, _ = hub
    env = setup(hub)
    (home / "crow.yaml").write_text("version: 1\nmodules:\n  mail: false\n  team: false\n  vault: false\n")
    notes = home / "notes"
    notes.mkdir()
    (notes / "Open Threads.md").write_text(THREADS)
    for routine in ("brief", "daily", "weekly"):
        data = gather(hub, routine, env=env)
        assert not {"mail", "team", "vault"} & set(data["modules"])
        assert "checks" not in data and "notes" not in data and "vault_tasks" not in data
    assert gather(hub, "brief", env=env)["open_threads"]["Me"][0] == "0d [backend] fix the seed"


def test_fleet_keeps_only_registered_repos(monkeypatch):
    import importlib.machinery
    import importlib.util

    from conftest import BIN
    loader = importlib.machinery.SourceFileLoader("crow_gather", str(BIN / "crow-gather"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader("crow_gather", loader))
    loader.exec_module(mod)
    moves = [{"repository": r, "verb": "finish", "ref": f"task_00{i}", "status": "Ready", "title": "t"}
             for i, r in enumerate(["stray", "app", "old", "app"])]
    monkeypatch.setattr(mod, "run", lambda *a, **k: {"moves": moves})
    monkeypatch.setattr(mod, "registry", lambda: {"projects": [
        {"name": "app", "path": "/x/app"}, {"name": "old", "path": "/x/old", "status": "dormant"}]})
    out = mod.fleet("/x", limit=1)
    assert out.splitlines()[1:] == ["1. app: finish task_001 [Ready] t"]


def test_brief_mrs_are_compact_live_rows(monkeypatch):
    import importlib.machinery
    import importlib.util

    from conftest import BIN
    loader = importlib.machinery.SourceFileLoader("crow_gather", str(BIN / "crow-gather"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader("crow_gather", loader))
    loader.exec_module(mod)
    seen = []
    data = {"forges": {"gitlab": "ok", "github": "gh: 401"}, "branches": [{"project": "app", "branch": "b"}],
            "mrs": [{"project": "app", "ref": "!7", "title": "t", "role": "AUTHOR", "draft": False,
                     "pipeline": "failed", "threads_open": 2, "updated": "x", "url": "u", "head": "h"}]}
    monkeypatch.setattr(mod, "run", lambda cmd, **k: seen.append(cmd) or data)
    out = mod.mrs()
    assert seen[0][1:] == ["json", "-f"]
    assert out["rows"] == [{"project": "app", "ref": "!7", "title": "t", "role": "AUTHOR", "draft": False,
                            "pipeline": "failed", "threads_open": 2, "updated": "x"}]
    assert out["branches_without_mr"] == [{"project": "app", "branch": "b"}]
    assert out["forge_errors"] == {"github": "gh: 401"}
    monkeypatch.setattr(mod, "run", lambda cmd, **k: {"error": "boom"})
    assert mod.mrs() == {"error": "boom"}


def test_brief_drops_mrs_with_the_forge_brick_off(hub):
    home, _ = hub
    env = setup(hub)
    assert "mrs" in gather(hub, "brief", env=env)
    (home / "crow.yaml").write_text("version: 1\nmodules:\n  forge: false\n")
    assert "mrs" not in gather(hub, "brief", env=env)


def _module():
    import importlib.machinery
    import importlib.util
    import pathlib
    path = pathlib.Path(__file__).resolve().parents[1] / "bin" / "crow-gather"
    loader = importlib.machinery.SourceFileLoader("crow_gather_kinds", str(path))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod


def test_weekly_kinds_follow_since(monkeypatch):
    mod, asked = _module(), []

    class Stop(Exception):
        pass

    def gather(sources, *a, **k):
        sources["kinds"]()
        raise Stop
    monkeypatch.setattr(mod, "core_get", lambda path: asked.append(path) or {"error": "down"})
    monkeypatch.setattr(mod, "gather", gather)
    for since in (dt.date(2026, 12, 14), None):
        try:
            mod.weekly({}, since)
        except Stop:
            pass
    assert asked == ["/api/state/kinds?week=2026-W51", "/api/state/kinds?week={}-W{:02d}".format(*TODAY.isocalendar()[:2])]


def test_weekly_kinds_table():
    mod = _module()
    row = {"project": "hub", "kind": "design", "count": 3, "done": 1, "failed": 2, "abandoned": 0, "open": 0, "unknown": 0,
           "success_rate": 0.33, "mean_cost_usd": 1.5, "mean_rounds": None, "corrections": 4, "needs_work": True, "why": "1 of 3 ended well"}
    out = mod.kinds_table({"kinds": [row]})
    assert out["table"].splitlines()[2] == "| hub | design | 3 | 1 | 2 | 0 | 0 | 33% | $1.50 | - | 4 | needs work |"
    assert out["needs_work"] == ["design on hub: 1 of 3 ended well"]
    assert mod.kinds_table({"error": "down"}) == {"error": "down"}
