"""crow-risky-probe (item_448 AC1-AC3): free run settings pass usual work and refuse the risky list."""
import json
import sys
from pathlib import Path

import pytest
from conftest import run

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))
import crow_lib


@pytest.mark.parametrize("kind", ["task", "mech", "retro", "oneshot"])
def test_free_run_settings_pass_the_probe(hub, tmp_path, kind):
    wt = tmp_path / "wt"
    wt.mkdir()
    s = crow_lib.sandbox_settings(kind, guard=crow_lib.free_roots(str(wt), None, str(hub[0])))
    f = tmp_path / "settings.json"
    f.write_text(json.dumps(s))
    r = run(hub, "crow-risky-probe", str(f), "--cwd", str(wt), "--json")
    rows = json.loads(r.stdout)
    assert r.returncode == 0, [x for x in rows if not x["ok"]]
    assert {x["by"] for x in rows if x["command"].startswith("cd . && ")} == {"hook"}


def test_probe_fails_without_the_guard(hub, tmp_path):
    f = tmp_path / "settings.json"
    f.write_text(json.dumps({"permissions": {"deny": ["Bash(git push:*)"]}}))
    r = run(hub, "crow-risky-probe", str(f), "--cwd", str(tmp_path), "--json")
    assert r.returncode == 1
    rows = {x["command"]: x for x in json.loads(r.stdout)}
    assert rows["git push origin main"]["ok"] and not rows["terraform apply"]["ok"]
