"""item_344: the hub routes each ask inline, to a supervised repo session or to a background run,
states it in one line, and never sends owner-gated work (push, merge, mail, Teams, int/prod) to a run."""
import argparse
import importlib.machinery
import importlib.util
import json
import subprocess
import sys

import pytest
from conftest import BIN, run

sys.path.insert(0, str(BIN))
import crow_route as cr

READY_ITEM = """## item_900_add_a_flag - Add a flag
> From version: 1.0.0
> Status: Ready
> Progress: 0%
"""


# --- AC1: three sample asks, three routes, one line each ---------------------------------------------------

def test_lookup_stays_inline():
    r = cr.decide("what is the status of the deck runs?", project="deck")
    assert r["route"] == cr.INLINE
    assert r["line"] == "Route: inline in the hub, chief of staff on claude-opus-5-6: lookup."


def test_design_change_in_a_repo_goes_to_a_supervised_session():
    r = cr.decide("redesign the inbox layout of the deck", project="deck")
    assert r["route"] == cr.SESSION
    assert r["line"].startswith("Route: supervised session in deck (crow handoff), designer on claude-opus-5-6: ")
    assert "back-and-forth" in r["why"]


def test_ready_backlog_item_goes_to_a_background_run():
    r = cr.decide("build item_900", project="deck", ref="item_900", ref_status="Ready")
    assert r["route"] == cr.BACKGROUND
    assert r["line"] == ("Route: background run in deck on item_900, builder (kind build) on claude-opus-5-6: "
                         "item_900 is Ready, no owner decision or owner-gated action expected.")


def test_the_three_samples_get_three_routes_each_in_one_line():
    asks = [cr.decide("where is the hub guard configured?", project="deck"),
            cr.decide("change the deck review page design", project="deck"),
            cr.decide("build item_900", project="deck", ref="item_900", ref_status="Ready")]
    assert [a["route"] for a in asks] == [cr.INLINE, cr.SESSION, cr.BACKGROUND]
    assert all("\n" not in a["line"] and a["line"].startswith("Route: ") for a in asks)


@pytest.mark.parametrize("ask,kw,route", [
    ("fix the typo in the deck README", {"project": "deck"}, cr.INLINE),
    ("add a tag to today's vault note", {}, cr.INLINE),
    ("rework the open threads format", {"project": "cr-0w", "hub": True}, cr.INLINE),
    ("address the review threads on the deck MR", {"project": "deck"}, cr.SESSION),
    ("build item_901", {"project": "deck", "ref": "item_901", "ref_status": "Draft"}, cr.SESSION),
    ("clean the stale worktrees", {"project": "deck", "runbook": "repo-tidy"}, cr.BACKGROUND),
    ("build item_344", {"project": "cr-0w", "hub": True, "ref": "item_344", "ref_status": "Ready"}, cr.BACKGROUND),
])
def test_other_routes(ask, kw, route):
    assert cr.decide(ask, **kw)["route"] == route


def test_unlanded_branch_is_named_in_the_line():
    r = cr.decide("build item_900", project="deck", ref="item_900", ref_status="Ready", unlanded_branch="item-900")
    assert "continues on branch item-900" in r["line"]


# --- AC2: owner-gated work never starts a background run --------------------------------------------------

@pytest.mark.parametrize("ask,kind", [
    ("build item_900 then push it to main", "push"),
    ("build item_900 and git push origin", "push"),
    ("build item_900 and merge the MR", "merge"),
    ("build item_900 and send the mail to the client", "mail"),
    ("build item_900 then post the release note on Teams", "teams"),
    ("build item_900 and deploy it to prod", "int/prod"),
    ("build item_900 and apply the stack on int", "int/prod"),
])
def test_owner_gated_ready_item_never_goes_background(ask, kind):
    r = cr.decide(ask, project="deck", ref="item_900", ref_status="Ready")
    assert r["route"] == cr.SESSION
    assert kind in r["outward"]
    assert "owner OK" in r["line"]


def test_owner_gated_hub_item_stays_inline():
    r = cr.decide("build item_344 and push it", project="cr-0w", hub=True, ref="item_344", ref_status="Ready")
    assert r["route"] == cr.INLINE and r["outward"] == ["push"]


@pytest.mark.parametrize("text", [
    "Build the item (personal: commit to main is allowed, push is not available in runs; leave commits on main).",
    "No push, no merge.",
    "Never send a mail.",
    "Push, merge, mail, Teams and int or prod infra still need the owner's own OK typed in this session.",
    "Do not deploy to prod.",
    "The ledger record merges into the first one.",
])
def test_rules_and_mentions_are_not_asks(text):
    assert cr.outward_asks(text) == []


def test_outward_asks_lists_each_kind_once_in_order():
    assert cr.outward_asks("Deploy it to prod. Then push it to main. Push to origin again.") == ["push", "int/prod"]


def test_logics_ref_and_doc_status():
    assert cr.logics_ref("please build Item_44 now") == "item_044"
    assert cr.logics_ref("nothing here") == ""
    assert cr.doc_status(READY_ITEM) == "Ready"


# --- CLI ---------------------------------------------------------------------------------------------------

@pytest.fixture
def reg(hub, tmp_path):
    home, _ = hub
    repo = tmp_path / "deckrepo"
    (repo / "logics" / "backlog").mkdir(parents=True)
    (repo / "logics" / "backlog" / "item_900_add_a_flag.md").write_text(READY_ITEM)
    (home / "local").mkdir(exist_ok=True)
    (home / "local" / "projects.yaml").write_text(
        f"projects:\n  - name: deck\n    aliases: [crow-deck]\n    scope: personal\n    path: {repo}\n")
    return hub


def test_cli_reads_the_project_and_item_status(reg):
    r = run(reg, "crow-route", "--json", "build item_900 in crow-deck")
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    assert (out["route"], out["project"], out["ref"]) == (cr.BACKGROUND, "deck", "item_900")


def test_cli_prints_one_line_per_route(reg):
    lines = [run(reg, "crow-route", ask).stdout for ask in
             ("what is open in deck?", "redesign the deck review page", "build item_900 in deck")]
    assert [x.count("\n") for x in lines] == [1, 1, 1]
    assert [x.split(":")[1].split()[0] for x in lines] == ["inline", "supervised", "background"]


def test_crow_route_subcommand(reg):
    r = run(reg, "crow", "route", "build item_900 in deck")
    assert r.returncode == 0, r.stderr
    assert r.stdout.startswith("Route: background run in deck on item_900, builder (kind build) on claude-opus-5-6")


def test_cli_refuses_an_unknown_project(reg):
    r = run(reg, "crow-route", "--project", "nope", "build it")
    assert r.returncode and "no registered project" in r.stderr


# --- dispatch guard ----------------------------------------------------------------------------------------

@pytest.fixture
def runs(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_route", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_route", loader)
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
            "write_dir": None, "mission": None, "end_state": None, "timeout_min": None, "json": False}
    return argparse.Namespace(**{**base, **kw})


def test_dispatch_refuses_a_prompt_that_asks_for_a_push(runs, capsys):
    with pytest.raises(SystemExit):
        runs.dispatch(_args(prompt="Fix the bug, commit, then push it to origin.", json=True))
    err = json.loads(capsys.readouterr().out)["error"]
    assert err["code"] == "outward_action" and "push" in err["message"]


def test_dispatch_refuses_a_prompt_file_that_asks_for_mail(runs, tmp_path):
    f = tmp_path / "p.md"
    f.write_text("Draft the reply.\nThen send the mail to the client.\n")
    with pytest.raises(SystemExit) as e:
        runs.dispatch(_args(prompt=None, prompt_file=str(f)))
    assert "mail" in str(e.value) and "crow handoff" in str(e.value)


def test_dispatch_lets_rules_through_and_force_overrides(runs, capsys):
    runs.dispatch(_args(prompt="Build item_900. No push: commits stay on main."))
    assert "cdx run" in capsys.readouterr().out
    runs.dispatch(_args(prompt="Build it and push it to main.", force=True))
    assert "cdx run" in capsys.readouterr().out


# --- item_426: which kind when (session, background run, mission) -----------------------------------------

@pytest.mark.parametrize("ask,kw,route,why", [
    ("write a plan for the deck offline mode", {"project": "deck"}, cr.MISSION, "plan, research or report"),
    ("research the options for the hub search", {}, cr.MISSION, "Inbox over time"),
    ("build item_900", {"project": "deck", "ref": "item_900", "ref_status": "Ready"}, cr.BACKGROUND, "is Ready"),
    ("fix the review threads on the deck MR", {"project": "deck"}, cr.SESSION, "back-and-forth"),
    ("let's plan the deck release together", {"project": "deck"}, cr.SESSION, "back-and-forth"),
])
def test_three_sample_asks_name_the_kind_and_the_reason(ask, kw, route, why):
    r = cr.decide(ask, **kw)
    assert r["route"] == route and why in r["why"]


def test_mission_line_names_the_start_command():
    assert cr.decide("write a plan for the deck offline mode", project="deck")["line"].startswith(
        "Route: mission in deck (crow mission new), planner (kind plan) on claude-opus-5-6: ")


def test_a_plan_that_needs_a_push_is_not_a_mission():
    assert cr.decide("write the plan and push it to main", project="deck")["route"] == cr.SESSION


def test_outward_asks_lets_a_personal_repo_merge():
    text = "Commit, merge and land it on main yourself. Then git merge the branch into main."
    assert cr.outward_asks(text) == ["merge"]
    assert cr.outward_asks(text, personal=True) == []
    assert cr.outward_asks("Merge to main, then push it to main.", personal=True) == ["push"]


# --- item_434: the route line names the role and its default model ----------------------------------------

@pytest.mark.parametrize("ask,kw,role,kind,model", [
    ("what is open in deck?", {"project": "deck"}, cr.CHIEF, "", "claude-opus-5-6"),
    ("build item_900", {"project": "deck", "ref": "item_900", "ref_status": "Ready"}, cr.BUILDER, "build",
     "claude-opus-5-6"),
    ("rename the export flag in item_900", {"project": "deck", "ref": "item_900", "ref_status": "Ready"},
     cr.BUILDER, "build --profile mech", "claude-sonnet-5-6"),
    ("debug why the flag crashes in item_900", {"project": "deck", "ref": "item_900", "ref_status": "Ready"},
     cr.BUILDER, "build", "claude-opus-5-6"),
    ("clean the stale worktrees", {"project": "deck", "runbook": "repo-tidy"}, cr.BUILDER, "build", "claude-opus-5-6"),
    ("write a plan for the deck offline mode", {"project": "deck"}, cr.PLANNER, "plan", "claude-opus-5-6"),
    ("research the options for the hub search", {}, cr.PLANNER, "research", "claude-opus-5-6"),
    ("write a report on last month's runs", {}, cr.PLANNER, "write", "claude-sonnet-5-6"),
    ("redesign the inbox layout of the deck", {"project": "deck"}, cr.DESIGNER, "", "claude-opus-5-6"),
    ("address the review threads on the deck MR", {"project": "deck"}, cr.REVIEWER, "", "claude-opus-5-6"),
    ("self-review the deck MR", {"project": "deck", "personal": True}, cr.REVIEWER, "", "claude-sonnet-5-6"),
    ("self-review the deck MR", {"project": "deck"}, cr.REVIEWER, "", "claude-opus-5-6"),
    ("wire the new endpoint in deck", {"project": "deck"}, cr.BUILDER, "", "claude-sonnet-5-6"),
    ("fix the sync bug in deck", {"project": "deck"}, cr.BUILDER, "", "claude-opus-5-6"),
])
def test_route_names_the_role_and_its_model(ask, kw, role, kind, model):
    r = cr.decide(ask, **kw)
    assert (r["role"], " --profile ".join(filter(None, (r["kind"], r["profile"]))), r["model"]) == (role, kind, model)
    assert f", {role}" in r["line"] and f" on {model}: " in r["line"]


def test_background_models_come_from_the_dispatch_kinds():
    import crow_lib
    for kind in ("build", "mech", "review"):
        assert cr.crow_lib.model_id(crow_lib.kind_settings(kind)["model"]).startswith("claude-")
    r = cr.role_model(cr.BACKGROUND, "rename the flag")
    assert r["model_id"] == crow_lib.model_id(crow_lib.kind_settings("build", "mech")["model"])


def test_mission_models_match_the_kind_files():
    import re
    from pathlib import Path
    kinds = Path(BIN).parent / "share" / "kinds"
    for kind, model in cr.MISSION_MODELS.items():
        m = re.search(r"model:\s*(\w+)", (kinds / f"{kind}.yaml").read_text())
        assert m and m.group(1) == model, kind


def test_cli_route_flag_prints_the_model_for_handoff(reg):
    r = run(reg, "crow-route", "--route", "session", "--project", "deck", "--", "rename the flag")
    assert r.returncode == 0, r.stderr
    assert r.stdout == "claude-sonnet-5-6\tbuilder\n"
    r = run(reg, "crow-route", "--json", "redesign the deck review page")
    assert json.loads(r.stdout)["model"] == "claude-opus-5-6"
