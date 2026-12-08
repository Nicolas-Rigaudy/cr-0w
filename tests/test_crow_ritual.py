"""crow-ritual: a timer run is read only, saves the final message with front matter and prints a summary last."""
import importlib.machinery
import importlib.util
import json
import os
from pathlib import Path

from conftest import BIN, run

RITUALS = """\
rituals:
  brief: {at: "07:30", days: Mon..Fri, account: main}
  mgmt-weekly: {at: "07:45", days: Mon, account: main}
"""


def _cdx(tmp_path, ok=True, text="# Brief, Tuesday\\n\\n- Top 3: ship the timers"):
    d = tmp_path / "stubs"
    d.mkdir()
    log, out = tmp_path / "cdx-args", tmp_path / "run.stdout"
    out.write_text(json.dumps({"type": "result", "result": text.replace("\\n", "\n")}) + "\n")
    res = {"ok": ok, "run_id": "r-123", "provider": "claude", "stdout_path": str(out)}
    if not ok:
        res["error"] = "usage limit"
    (d / "cdx").write_text(f"#!/bin/sh\nfor a in \"$@\"; do echo \"$a\"; done > {log}\necho '{json.dumps(res)}'\n")
    (d / "cdx").chmod(0o755)
    return {"PATH": f"{d}:{os.environ['PATH']}"}, log


def _setup(hub):
    (hub[0] / "local" / "rituals.yaml").write_text(RITUALS)


def test_run_saves_the_output_with_front_matter_and_prints_a_summary(hub, tmp_path):
    _setup(hub)
    env, log = _cdx(tmp_path)
    r = run(hub, "crow-ritual", "run", "brief", env=env)
    assert r.returncode == 0, r.stderr
    path, summary = r.stdout.strip().splitlines()[-2:]
    assert summary == "brief: Brief, Tuesday"
    body = Path(path).read_text()
    assert path.endswith(" brief.md") and body.startswith("---\nkind: brief\nskill: brief\n")
    assert "account: main\n" in body and 'run_id: r-123' in body and "status: draft\n" in body
    assert body.rstrip().endswith("- Top 3: ship the timers")
    args = log.read_text().splitlines()
    prompt = args[args.index("--prompt") + 1]
    assert prompt.startswith("/brief ") and "read only" in prompt and "do not post" in prompt
    sandbox = json.loads(Path(args[args.index("--extra-args") + 1].split("--settings ")[1].split()[0]).read_text())
    allow = sandbox["permissions"]["allow"]
    assert "Write" not in allow and "Edit" not in allow and "Bash(bin/crow-gather:*)" in allow
    assert "Bash(git push:*)" in sandbox["permissions"]["deny"]


def test_a_failed_run_exits_non_zero_and_saves_nothing(hub, tmp_path):
    _setup(hub)
    env, _ = _cdx(tmp_path, ok=False)
    r = run(hub, "crow-ritual", "run", "brief", env=env)
    assert r.returncode == 1 and "usage limit" in r.stderr
    assert not list((hub[0] / "local" / "state").glob("rituals/*.md"))


def test_unknown_ritual_and_list(hub, tmp_path):
    _setup(hub)
    assert run(hub, "crow-ritual", "run", "nope").returncode != 0
    out = run(hub, "crow-ritual", "list").stdout
    assert "brief" in out and "mgmt-weekly" in out and "07:45" in out


def load():
    loader = importlib.machinery.SourceFileLoader("crow_ritual", str(BIN / "crow-ritual"))
    spec = importlib.util.spec_from_loader("crow_ritual", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def test_install_adds_one_routine_per_ritual(hub, monkeypatch):
    _setup(hub)
    # install calls bin/crow-routine next to crow-ritual: check the arguments it builds instead.
    mod = load()
    calls = []
    monkeypatch.setattr(mod.subprocess, "run", lambda cmd, **kw: calls.append(cmd) or
                        type("R", (), {"returncode": 0, "stdout": "ok", "stderr": ""})())
    mod.install([], home=str(hub[0]))
    assert [c[2] for c in calls] == ["ritual-brief", "ritual-mgmt-weekly"]
    m = calls[1]
    assert m[m.index("--at") + 1] == "07:45" and m[m.index("--days") + 1] == "Mon" and m[m.index("--lock") + 1] == "ritual"
    assert m[-3:] == [str(BIN / "crow-ritual"), "run", "mgmt-weekly"]


def test_denials_read_from_result_envelope(tmp_path):
    mod = load()
    log = tmp_path / "out.log"
    log.write_text('{"type":"assistant"}\nnot json\n'
                   '{"type":"result","permission_denials":[{"tool_name":"Bash","tool_input":{"command":"x y"}},'
                   '{"tool_name":"Write","tool_input":{}}]}\n')
    assert mod.denials(str(log)) == ["x y", "Write"]
    assert mod.denials(str(tmp_path / "missing")) == []
