"""The accounts and run limits `crow-accounts plan` hands to the queue preview (item_443)."""
import importlib.machinery
import importlib.util
import sys
from datetime import datetime

import pytest
from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib

BOTH = {"work": 1, "personal": 1}


@pytest.fixture
def mod(tmp_path, monkeypatch):
    loader = importlib.machinery.SourceFileLoader("crow_accounts_limits", str(BIN / "crow-accounts"))
    m = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(m)
    monkeypatch.setattr(m, "HOME", str(tmp_path))  # no learned dollars per point
    return m


def row(name, used, **kw):
    return {"name": name, "policy": "use", "min_room": 10, "scopes": BOTH, "used_5h_pct": used, **kw}


def test_window_and_room_follow_the_shared_limits(mod):
    got = mod.run_limits({}, [row("free", 10), row("tight", 72), row("full", 80), row("blind", None)])
    assert got["free"] == {"slots": 2, "slots_named": 2, "window": None, "runs_fit": None}
    assert (got["tight"]["window"], got["tight"]["runs_fit"]) == (None, 1)  # 18 points to spend, 10 a run
    assert "80% of its 5h window" in got["full"]["window"]
    assert (got["blind"]["window"], got["blind"]["runs_fit"]) == (None, None)


def test_an_ask_first_account_has_slots_only_when_named(mod):
    got = mod.run_limits({}, [row("shared", 0, policy="ask-first")])["shared"]
    assert (got["slots"], got["slots_named"]) == (0, 2)


def test_targets_list_every_account_a_dispatch_can_move_to(mod):
    now = datetime.now().astimezone()
    accts = [{"name": n, "policy": p, "scopes": {"personal": i}, "min_room": 10}
             for i, (n, p) in enumerate([("main", "use"), ("spare", "use"), ("shared", "ask-first")], 1)]
    rows = {a["name"]: {"remaining_5h_pct": 90, "remaining_week_pct": 90, "updated_at": now.isoformat()} for a in accts}
    st = crow_lib.pick_accounts(accts, rows, "main", now, "personal")
    assert mod.run_targets(st, "main", "personal") == ["main", "spare"]
