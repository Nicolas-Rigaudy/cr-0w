"""`crow-runs dispatch` warns on a bare label with no end state (item_452); it never refuses."""
import importlib.machinery
import importlib.util
from types import SimpleNamespace

import pytest
from conftest import BIN


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.setenv("CROW_ACCOUNT", "main")
    loader = importlib.machinery.SourceFileLoader("crow_runs_bl", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs_bl", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def args(label, **kw):
    return SimpleNamespace(label=label, end_state=kw.get("end_state"), mission=kw.get("mission"), logics=kw.get("logics"))


@pytest.mark.parametrize("label", ["lane-d2", "lane-g", "lane"])
def test_bare_label_without_end_state_warns(cr, label):
    assert "--end-state" in cr.bare_label_warning(args(label))


@pytest.mark.parametrize("a", [args("lane-d2", end_state="rows say why"), args("lane-d2", mission="m1"),
                               args("lane-d2", logics="item_452"), args("item-452-run-rows")])
def test_named_run_does_not_warn(cr, a):
    assert cr.bare_label_warning(a) == ""


@pytest.mark.parametrize("label,logics,want", [
    ("item-509-finish", "item_509", "Land works on a finished run"),
    ("item-509-finish", None, "Land works on a finished run"),
    ("item-7-x", "item_7", "item-7-x"),  # no such item
    ("desk detail header", "item_509", "desk detail header"),
])
def test_a_run_named_after_its_item_number_takes_the_item_title(cr, tmp_path, label, logics, want):
    d = tmp_path / "logics" / "backlog"
    d.mkdir(parents=True)
    (d / "item_509_land.md").write_text("## item_509_land - Land works on a finished run\n> Status: Ready\n")
    assert cr.item_label(label, logics, tmp_path) == want


def test_a_long_item_title_is_cut_at_a_word(cr, tmp_path):
    d = tmp_path / "logics" / "backlog"
    d.mkdir(parents=True)
    (d / "item_5_x.md").write_text("## item_5_x - " + "word " * 30)
    got = cr.item_label("item-5", None, tmp_path)
    assert len(got) <= 71 and got.endswith("word…")
