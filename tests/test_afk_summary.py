"""item_233: the AFK summary schema on load, and run report titles in French or from crow.yaml."""
import importlib.util
import json
import sys
from importlib.machinery import SourceFileLoader

import pytest
from conftest import BIN, REPO, run

sys.path.insert(0, str(BIN))
import crow_lib

FIXTURE = REPO / "logics/specs/script_contract/fixtures/afk_summary.json"
FRENCH = "## Livré\n- le correctif\n\n## En attente\n- un choix\n\n## Problèmes\n- aucun"


@pytest.fixture
def runs():
    loader = SourceFileLoader("crow_runs_233", str(BIN / "crow-runs"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod


@pytest.fixture(autouse=True)
def fresh_headings():
    crow_lib.report_headings.cache_clear()
    yield
    crow_lib.report_headings.cache_clear()


def summary(tmp_path, change):
    data = json.loads(FIXTURE.read_text())
    change(data)
    p = tmp_path / "summary-2026-01-02.json"
    p.write_text(json.dumps(data))
    return p


@pytest.mark.parametrize(("change", "key"), [
    (lambda d: d["projects"][0]["decisions"][0].pop("q"), "projects[0].decisions[0]: missing required field 'q'"),
    (lambda d: d.pop("start"), "missing required field 'start'"),
    (lambda d: d.update(end="2026-01-02T06:00:00"), "$.end"),
])
def test_check_names_the_bad_key(hub, tmp_path, change, key):
    r = run(hub, "crow-afk-summary", "check", str(summary(tmp_path, change)))
    assert r.returncode == 1 and key in r.stderr and "summary-2026-01-02.json" in r.stderr


def test_running_queue_and_projects_by_name_load(tmp_path):
    def change(d):
        d.pop("end")
        d["projects"] = {"proj": {"tldr": "x"}}
    assert crow_lib.load_afk_summary(str(summary(tmp_path, change)))["projects"] == [{"name": "proj", "tldr": "x"}]


def codex_report(cr, monkeypatch, tmp_path, *texts):
    out = tmp_path / "o.log"
    out.write_text("".join(json.dumps({"type": "item.completed", "item": {
        "id": f"i{n}", "type": "agent_message", "text": t}}) + "\n" for n, t in enumerate(texts)))
    row = {"run_id": "abc123", "ended_at": "t", "provider": "codex", "artifacts": {"stdout_path": str(out)}}
    monkeypatch.setattr(cr, "finished", lambda since: {"abc123": row})
    monkeypatch.setattr(cr, "sh", lambda *a, **k: json.dumps({"report": {"final_message": texts[-1]}}))
    monkeypatch.setattr(cr, "mark_seen", lambda *a: None)
    return cr.report("abc")


def test_french_report_keeps_its_sections(runs, monkeypatch, tmp_path):
    assert codex_report(runs, monkeypatch, tmp_path, FRENCH, "Vérifié\nTout est propre.") == FRENCH


def test_titles_from_crow_yaml_add_to_the_defaults(monkeypatch, tmp_path):
    (tmp_path / "crow.yaml").write_text(
        "version: 1\nmodules:\n  core:\n    report_headings: {shipped: Geliefert}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    assert crow_lib.report_headings()["shipped"] == ["Shipped", "Livré", "Geliefert"]
    assert crow_lib.report_shaped("## Geliefert") and not crow_lib.report_shaped("## Done")
