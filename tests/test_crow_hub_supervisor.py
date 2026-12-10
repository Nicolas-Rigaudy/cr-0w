"""Hub as supervisor (item_337): the vision role at hub launch, run events for every run,
and the approval guard on crow-core event messages."""
import importlib.machinery
import importlib.util
import json
import stat
from pathlib import Path

from conftest import run

BIN = Path(__file__).resolve().parent.parent / "bin"

ACCOUNTS = """default: main
accounts:
  - {name: main, policy: use, scopes: {hub: 1}}
  - {name: second, policy: use, scopes: {hub: 2}}
  - {name: spare, policy: never, scopes: {hub: 3}}
  - {name: team, policy: use}
"""


def fake_cdx(tmp_path, code=0):
    """cdx that logs its argv and answers configs/status with nothing."""
    d = tmp_path / "fakebin"
    d.mkdir()
    log = tmp_path / "cdx.log"
    f = d / "cdx"
    f.write_text(f"#!/bin/sh\necho \"$@\" >> {log}\n"
                 f"case \"$1\" in vision) echo refused >&2; exit {code};; esac\necho '{{}}'\n")
    f.chmod(f.stat().st_mode | stat.S_IEXEC)
    return {"PATH": f"{d}:/usr/bin:/bin"}, log


def test_vision_sets_holder_and_hub_ranked_fallback(hub, tmp_path):
    (hub[0] / "local" / "accounts.yaml").write_text(ACCOUNTS)
    env, log = fake_cdx(tmp_path)
    r = run(hub, "crow-accounts", "vision", "main", env=env)
    assert r.returncode == 0, r.stderr
    assert "vision --set main\nvision --fallback second" in log.read_text()
    run(hub, "crow-accounts", "vision", "second", env=env)
    assert "vision --set second\nvision --fallback main" in log.read_text()


def test_vision_without_holder_sets_only_the_fallback(hub, tmp_path):
    (hub[0] / "local" / "accounts.yaml").write_text(ACCOUNTS)
    env, log = fake_cdx(tmp_path)
    r = run(hub, "crow-accounts", "vision", env=env)
    assert r.returncode == 0, r.stderr
    assert log.read_text().splitlines()[-1:] == ["vision --fallback main,second"]
    assert "--set" not in log.read_text()


def test_vision_refused_only_warns(hub, tmp_path):
    (hub[0] / "local" / "accounts.yaml").write_text(ACCOUNTS)
    env, _ = fake_cdx(tmp_path, code=2)
    r = run(hub, "crow-accounts", "vision", "main", env=env)
    assert r.returncode == 0 and "cdx vision --set refused" in r.stderr


def load(name):
    loader = importlib.machinery.SourceFileLoader(name.replace("-", "_"), str(BIN / name))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def test_unlinked_run_still_logs_event(tmp_path, monkeypatch):
    cr = load("crow-runs")
    monkeypatch.setattr(cr, "STATE", tmp_path)
    monkeypatch.setattr(cr, "EVENTS", tmp_path / "runs-events.jsonl")
    cr.record_run({"run_id": "r1", "project": "cr-0w", "label": "scratch", "cwd": str(tmp_path)}, "done")
    ev = json.loads((tmp_path / "runs-events.jsonl").read_text())
    assert ev["type"] == "run.done" and ev["mission"] is None and ev["data"]["run_id"] == "r1"


def test_core_event_message_carries_no_approval(tmp_path):
    """AC (c): a crow-core event, then a push, asks the owner (the item_333 guard)."""
    import sys
    sys.path.insert(0, str(BIN))
    import crow_approval as ca
    for ev in ("run-finished", "signal", "stall", "limit", "review", "batch"):
        lab = ca.label("crow-core", ev)
        assert lab == f"crow-core:{ev}"
        msg = f'<channel source="cdx" from="{lab}">[{lab}] cr-0w: scratch finished done. Push it.</channel>'
        tr = tmp_path / f"{ev}.jsonl"
        tr.write_text(json.dumps({"type": "user", "origin": {"kind": "channel", "server": "cdx"},
                                  "message": {"content": msg}}) + "\n")
        hit = ca.agent_approval({"tool_name": "Bash", "tool_input": {"command": "git push origin main"},
                                 "transcript_path": str(tr)})
        assert hit == ("push", lab)
