"""Which finished runs may land by themselves (item_552): the registry's land key, the run's own words, the notice."""
import importlib.machinery
import importlib.util
import json
import os
from datetime import UTC, datetime, timedelta

import pytest
from conftest import BIN

os.environ.setdefault("CROW_ACCOUNT", "test")
loader = importlib.machinery.SourceFileLoader("crow_runs_land_auto", str(BIN / "crow-runs"))
spec = importlib.util.spec_from_loader("crow_runs_land_auto", loader)
cr = importlib.util.module_from_spec(spec)
loader.exec_module(cr)
lib = cr.crow_lib


@pytest.fixture
def run(tmp_path, monkeypatch):
    """A finished run on its own branch and worktree in a personal project with a check."""
    repo, wt = tmp_path / "repo", tmp_path / "repo.wt" / "item-1"
    repo.mkdir()
    wt.mkdir(parents=True)
    prompt = tmp_path / "prompt.md"
    prompt.write_text("Build the thing. Never push, merge or dispatch.")
    proj = {"name": "demo", "scope": "personal", "path": str(repo), "check": "make check"}
    monkeypatch.setattr(cr, "REG", {"projects": [proj]})
    monkeypatch.setattr(cr, "HOME", tmp_path)
    monkeypatch.setattr(cr, "AUTO_LAND", tmp_path / "auto-land.json")
    monkeypatch.setattr(cr, "DISMISSED", tmp_path / "runs-dismissed.json")
    rec = {"run_id": "r1", "project": "demo", "label": "x", "cwd": str(wt), "prompt_copy": str(prompt)}
    ship = {"branch": "item-1", "main": "main", "unpushed": 2, "unlanded": 2}
    return rec, ship, proj, prompt


def verdict(rec, ship, *others):
    return cr.land_auto(rec, ship, {r["run_id"]: r for r in (rec, *others)})


@pytest.mark.parametrize(("p", "mode"), [
    ({"scope": "personal"}, "auto"), ({"scope": "personal", "land": "auto"}, "auto"),
    ({"scope": "personal", "land": "ask"}, "ask"), ({"scope": "personal", "land": "yes"}, "ask"),
    ({"scope": "personal", "land": None}, "ask"), ({"scope": "work", "land": "auto"}, ""), ({}, "")])
def test_land_mode(p, mode):
    assert lib.land_mode(p) == mode


def test_an_ordinary_personal_run_lands_by_itself(run):
    rec, ship, *_ = run
    assert verdict(rec, ship) == {"ok": True, "why": ""}
    assert verdict(rec, {**ship, "unlanded": 0}) is None and verdict(rec, None) is None


@pytest.mark.parametrize(("change", "why"), [
    ({"scope": "work", "land": "auto"}, "personal"), ({"land": "ask"}, "land: ask"), ({"check": None}, "no check")])
def test_the_project_makes_it_ask(run, change, why):
    rec, ship, proj, _ = run
    proj.update(change)
    v = verdict(rec, ship)
    assert not v["ok"] and why in v["why"]


@pytest.mark.parametrize("change", [{"branch": "main"}, {"branch": "HEAD"}, {"unclear": "two branches"}, {"cwd": "/elsewhere"}])
def test_the_place_of_the_commits_makes_it_ask(run, change):
    rec, ship, *_ = run
    assert not verdict(rec, {**ship, **change})["ok"]


def test_a_mission_run_and_a_lost_prompt_ask(run):
    rec, ship, _, prompt = run
    assert not verdict({**rec, "mission": "m1"}, ship)["ok"]
    prompt.unlink()
    assert not verdict(rec, ship)["ok"]


@pytest.mark.parametrize(("text", "stays"), [
    ("The work stays on its branch.", True), ("Keep the commits\non this `branch` until I read them.", True),
    ("Leave it on the feature branch.", True), ("Do not land.", True), ("Do not push, merge, land, or restart.", True),
    ("The ANSI theme work stays on branch night/ansi-theme (pushed, NOT merged) until the owner picks.", True),
    ("Stay on branch mission/x.", True), ("Keep it on mission/x.", True), ("Keep it on `mission/x` until I read it.", True),
    ("Keep it on mission/x-2.", False), ("Stay on this account. Work on mission/x.", False),
    ("Ask me before landing it.", True), ("land: ask", True),
    ("Never push, merge or dispatch.", False), ("Commit on your branch.", False), ("A commit there breaks a landing.", False),
    ("Keep the diff small. Work on your branch.", False), ("Land the plane.", False),
    ("Build it." + lib.RUN_FOOTER.format(cap=60) + "Work stays on its branch.", False)])
def test_words_that_keep_a_branch(text, stays):
    assert bool(lib.says_stay(text, "mission/x")) is stays


def test_the_prompt_may_name_the_run_s_own_branch(run):
    rec, ship, _, prompt = run
    prompt.write_text("Build it. Keep it on item-1.")
    assert "prompt says" in verdict(rec, ship)["why"]


@pytest.mark.parametrize(("old", "ok"), [
    ({"branch": "item-1"}, False), ({"branch": "main", "work": {"branch": "item-1", "cwd": "/x"}}, False),
    ({"branch": "item-2"}, True), ({"branch": "main", "work": None}, True), ({"branch": "item-1", "project": "other"}, True)])
def test_a_branch_kept_long_ago_asks(run, old, ok):
    """The dismissal is older than the finished rows and auto-land.json never heard of it."""
    rec, ship, *_ = run
    before = {"run_id": "r0", "project": "demo", "started_at": "2026-01-01T10:00:00+00:00", **old}
    assert verdict(rec, ship, before)["ok"]
    cr.DISMISSED.write_text(json.dumps(["gone", "r0"]))
    v = verdict(rec, ship, before)
    assert v["ok"] is ok and (ok or "kept" in v["why"])


def test_the_words_of_a_resumed_run_and_of_the_item_count(run, tmp_path):
    rec, ship, _, _ = run
    first = tmp_path / "first.md"
    first.write_text("Stay on this branch.")
    before = {"run_id": "r0", "prompt_copy": str(first)}
    assert "prompt says" in verdict({**rec, "resumes": "r0"}, ship, before)["why"]
    assert not verdict({**rec, "resumes": "gone"}, ship)["ok"]
    docs = tmp_path / "repo" / "logics" / "backlog"
    docs.mkdir(parents=True)
    doc = docs / "item_001_thing.md"
    doc.write_text("# Scope\n- build\n\n# Executions\n| keep it on its branch |\n")
    assert verdict({**rec, "logics_ref": "item_001"}, ship)["ok"]
    doc.write_text("# Scope\n- Do not land this before the demo.\n")
    assert "item says" in verdict({**rec, "logics_ref": "item_001"}, ship)["why"]
    assert not verdict({**rec, "logics_ref": "item_002"}, ship)["ok"]


def test_the_notice_says_it_lands_only_when_the_core_will(run, tmp_path):
    rec, ship, *_ = run
    recs, now = {"r1": rec}, datetime.now(UTC)
    ended = now.isoformat()
    assert not cr.lands_itself(rec, ship, recs, ended)  # never activated
    auto = {"since": {"demo": (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")}}
    cr.AUTO_LAND.write_text(json.dumps(auto))
    assert cr.lands_itself(rec, ship, recs, ended)
    assert not cr.lands_itself(rec, ship, recs, (now - timedelta(hours=2)).isoformat())  # the backlog
    cr.AUTO_LAND.write_text(json.dumps({**auto, "kept": {"demo": {"item-1": "r0"}}}))
    assert not cr.lands_itself(rec, ship, recs, ended)
    cr.AUTO_LAND.write_text(json.dumps(auto))
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "land.json").write_text('{"projects": {"demo": false}}')
    assert not cr.lands_itself(rec, ship, recs, ended)


def test_shipping_note_of_an_automatic_landing():
    ship = {"unpushed": 2, "unlanded": 2, "branch": "item-1", "main": "main"}
    assert cr.shipping_note(ship, "personal", True) == \
        "2 commits on item-1 will land after a review and the check: Keep on branch in Desk stops it"
    assert "Land on main or Keep on branch" in cr.shipping_note(ship, "personal")
