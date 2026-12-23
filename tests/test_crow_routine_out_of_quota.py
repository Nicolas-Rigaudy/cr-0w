"""Toolwatch and retro runs on an account with no quota left (item_474): real scripts and account pick, fake cdx."""
import json

import pytest
import yaml
from conftest import run

FAKE_CDX = r"""#!/usr/bin/env python3
import json, os, sys
state = json.load(open(os.environ["FAKE_STATE"]))
cmd = sys.argv[1]
if cmd == "status":
    print(json.dumps({"rows": state["rows"]}))
elif cmd == "sessions":
    print(json.dumps({"sessions": []}))
elif cmd == "configs":
    print(json.dumps({"sessions": []}))
elif cmd == "run":
    name = sys.argv[2]
    with open(os.environ["FAKE_STATE"] + ".runs", "a") as fh:
        fh.write(name + "\n")
    what = state["runs"][name]
    log = os.environ["FAKE_STATE"] + "." + name + ".log"
    tokens = 0 if what == "limit" else 900
    result = {"type": "result", "is_error": what == "limit", "result": "## beta\nnote body"}
    if what == "limit":
        result.update(api_error_status=429, result="You've hit your weekly limit, resets 5pm")
    open(log, "w").write(json.dumps(result) + "\n")
    out = {"ok": what == "ok", "run_id": "r1", "stdout_path": log,
           "attempts": [{"usage": {"total_tokens": tokens}}], "usage": {"total_tokens": tokens}}
    if what != "ok":
        out["error"] = {"code": "budget_unverifiable", "message": "Measured usage cannot be priced"}
    print(json.dumps(out))
    sys.exit(0 if what == "ok" else 125)
"""
FAKE_GH = """#!/bin/sh
echo '[{"tag_name": "v2.1.0", "body": "new flag", "draft": false, "prerelease": false}]'
"""


def row(name, left):
    return {"session_name": name, "provider": "claude", "enabled": True, "auth_status": "authenticated",
            "remaining_5h_pct": 90, "remaining_week_pct": left}


@pytest.fixture
def routine(hub, tmp_path):
    home, _ = hub
    d = tmp_path / "fakebin"
    d.mkdir()
    for name, text in (("cdx", FAKE_CDX), ("gh", FAKE_GH)):
        (d / name).write_text(text)
        (d / name).chmod(0o755)
    (home / "local/accounts.yaml").write_text(yaml.safe_dump({"default": "main", "accounts": [
        {"name": "main", "policy": "use", "scopes": {"hub": 1}}, {"name": "second", "policy": "use", "scopes": {"hub": 2}}]}))
    (home / "local/tools.yaml").write_text(yaml.safe_dump({"tools": {"beta": {
        "version": "echo 2.0.1", "source": {"github_releases": "o/beta"}, "uses": "beta", "last_read": "2.0.1"}}}))
    state = tmp_path / "state.json"

    def go(script, *args, left=(80, 80), runs=("ok", "ok"), **env):
        state.write_text(json.dumps({"rows": [row("main", left[0]), row("second", left[1])],
                                     "runs": dict(zip(("main", "second"), runs))}))
        log = tmp_path / "state.json.runs"
        log.unlink(missing_ok=True)
        r = run(hub, script, *args, env={"PATH": f"{d}:/usr/bin:/bin", "FAKE_STATE": str(state), **env})
        return r, log.read_text().split() if log.exists() else []
    go.home = home
    return go


def alerts(home, watcher):
    return json.loads((home / "local/state/alerts" / f"{watcher}.json").read_text())["alerts"]


def test_toolwatch_skips_the_empty_default_account(routine):
    r, ran = routine("crow-toolwatch", "run", left=(0, 80), runs=("limit", "ok"))
    assert r.returncode == 0, r.stdout + r.stderr
    assert ran == ["second"]
    assert alerts(routine.home, "toolwatch") == []


def test_toolwatch_moves_once_when_the_reading_was_wrong(routine):
    """cdx still shows room, the provider refuses: the masked limit is seen and the next account runs."""
    r, ran = routine("crow-toolwatch", "run", runs=("limit", "ok"))
    assert r.returncode == 0, r.stdout + r.stderr
    assert ran == ["main", "second"]
    assert "last_read: 2.1.0" in (routine.home / "local/tools.yaml").read_text()


def test_toolwatch_exits_75_and_alerts_when_every_account_is_out(routine):
    r, ran = routine("crow-toolwatch", "run", runs=("limit", "limit"))
    assert r.returncode == 75 and ran == ["main", "second"]
    assert "budget_unverifiable" not in r.stdout
    (a,) = alerts(routine.home, "toolwatch")
    assert "main" in a["title"] and "second" in a["title"] and "hit your weekly limit" in a["title"]
    r, ran = routine("crow-toolwatch", "run", left=(0, 0))
    assert r.returncode == 75 and ran == []
    r, _ = routine("crow-toolwatch", "run")
    assert r.returncode == 0 and alerts(routine.home, "toolwatch") == []


def test_forced_account_never_moves(routine):
    r, ran = routine("crow-toolwatch", "run", runs=("ok", "limit"), CROW_ACCOUNT="second")
    assert r.returncode == 75 and ran == ["second"]


def test_unpriced_run_that_used_tokens_is_a_real_failure(routine):
    r, ran = routine("crow-toolwatch", "run", runs=("unpriced", "ok"))
    assert r.returncode == 1 and ran == ["main"]
    (a,) = alerts(routine.home, "toolwatch")
    assert "(main)" in a["title"] and "budget_unverifiable" in a["title"]
