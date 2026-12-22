"""A relaunched session keeps the name of the session it continues (item_507)."""
import importlib.machinery
import importlib.util
import json

import pytest
from conftest import BIN

loader = importlib.machinery.SourceFileLoader("crow_usage_relaunch", str(BIN / "crow-usage"))
spec = importlib.util.spec_from_loader("crow_usage_relaunch", loader)
cu = importlib.util.module_from_spec(spec)
loader.exec_module(cu)


@pytest.fixture
def relaunch(tmp_path, monkeypatch):
    monkeypatch.setattr(cu, "STATE", str(tmp_path))

    def make(source, name="entry"):
        path = tmp_path / f"{name}.json"
        path.write_text(json.dumps({"transcript": {"conversation_id": source}}))
        prompt = f'Recover work in workspace "/w/hub". Read handoff entry "{path}" for source metadata.\nBefore any modification:'
        return {"cwd": "/w/hub", "prompts": [prompt[:300]]}
    return make


def test_the_title_follows_the_continued_session(relaunch):
    titles = {"old": {"title": "Shared kit", "source": "haiku", "prompts": 9},
              "new": {"title": "hub: Recover work in workspace…", "source": "prompt", "prompts": 0}}
    meta = relaunch("old")
    assert cu.session_title("new", meta, "main", titles) == "Shared kit"
    assert titles["new"]["title"] == "Shared kit"  # stored: crow-runs reads the row's title there
    assert cu.titled_by_rule("new", meta, titles)  # the titler leaves it alone
    titles["old"]["title"] = "Shared kit and flows"
    assert cu.session_title("new", meta, "main", titles) == "Shared kit and flows"
    # A second relaunch follows the chain.
    assert cu.session_title("newer", relaunch("new", "second"), "main", titles) == "Shared kit and flows"
    # The owner's /rename wins.
    assert cu.session_title("new", {**meta, "title": "mine"}, "main", titles) == "mine"


def test_an_unknown_source_falls_back(relaunch, tmp_path):
    meta = relaunch("gone")
    assert cu.session_title("new", meta, "main", {}).startswith("hub: Recover work")
    assert not cu.titled_by_rule("new", meta, {})
    (tmp_path / "children.json").write_text(json.dumps({"children": {"c": {"conversation_id": "gone", "task": "fix the kit"}}}))
    assert cu.session_title("new", meta, "main", {}) == "hub: fix the kit"
