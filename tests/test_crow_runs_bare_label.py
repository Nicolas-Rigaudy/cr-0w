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
