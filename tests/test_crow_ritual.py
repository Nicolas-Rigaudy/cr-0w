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
    assert "no pipes" in prompt and "Skip the skill's crow-log step" in prompt
    logged = "\n".join(p.read_text() for p in (hub[0] / "local" / "state").rglob("activity/*.md"))
    assert "[hub] brief (prepared)" in logged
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


def test_room_floors_and_once_a_day(hub, tmp_path):
    (hub[0] / "local" / "rituals.yaml").write_text(
        'rituals:\n  brief: {at: "07:30", days: Mon..Fri, account: main, min_5h: 30, min_week: 10, once_a_day: true}\n')
    mod = load()
    spec = mod.config(str(hub[0]))["brief"]
    row = {"remaining_5h_pct": 31, "remaining_week_pct": 10}
    assert mod.room_short(spec, "main", {"main": row}) is None
    assert "5h window" in mod.room_short(spec, "main", {"main": dict(row, remaining_5h_pct=29)})
    assert "week window" in mod.room_short(spec, "main", {"main": dict(row, remaining_week_pct=9)})
    assert "unknown" in mod.room_short(spec, "main", {})
    assert mod.room_short({}, "main", {}) is None
    env, log = _cdx(tmp_path)
    os.environ.update(env)
    try:
        import pytest
        with pytest.raises(SystemExit, match="5h window"):
            mod.run("brief", home=str(hub[0]), rows={"main": dict(row, remaining_5h_pct=5)})
        assert not log.exists()
        p = mod.out_path("brief", home=str(hub[0]))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("done")
        mod.run("brief", home=str(hub[0]), rows={"main": row})
        assert not log.exists()
    finally:
        os.environ["PATH"] = os.environ["PATH"].split(":", 1)[1]


WRITING_RITUALS = """\
rituals:
  weekly:
    at: "14:00"
    days: Thu
    account: main
    writes: [local/state/shots, {slides}]
    commands: [bin/crow-today thread, /opt/render/shell]
    budget: 6
    timeout_min: 40
"""


def test_a_writing_ritual_may_edit_its_folders_run_its_commands_and_post_one_ask(hub, tmp_path):
    slides = tmp_path / "slides"
    (hub[0] / "local" / "rituals.yaml").write_text(WRITING_RITUALS.format(slides=json.dumps(str(slides))))
    env, log = _cdx(tmp_path, text="# Week W51\\n\\n- rollup written")
    r = run(hub, "crow-ritual", "run", "weekly", env=env)
    assert r.returncode == 0, r.stderr
    args = log.read_text().splitlines()
    prompt = args[args.index("--prompt") + 1]
    shots = str(hub[0] / "local" / "state" / "shots")
    assert "Write files only under:" in prompt and shots in prompt and str(slides) in prompt
    assert "crow ask post" in prompt and "Do not send mail" in prompt and "read only" not in prompt
    assert args[args.index("--budget") + 1] == "6" and args[args.index("--timeout-seconds") + 1] == "2400"
    extra = args[args.index("--extra-args") + 1]
    assert f"--add-dir {shots}" in extra and slides.is_dir()
    sandbox = json.loads(Path(extra.split("--settings ")[1].split()[0]).read_text())
    allow, deny = sandbox["permissions"]["allow"], sandbox["permissions"]["deny"]
    assert f"Write(/{os.path.realpath(slides)}/**)" in allow and f"Edit(/{os.path.realpath(shots)}/**)" in allow
    assert "Write" not in allow and "Edit" not in allow
    for c in ("bin/crow-today thread", f"{BIN}/crow-today thread", "/opt/render/shell", "crow ask post"):
        assert f"Bash({c}:*)" in allow, c
    assert not any(a.startswith("Bash(bin/crow-today draft") for a in allow)
    for d in ("Bash(git push:*)", "Bash(curl:*)", "WebFetch"):
        assert d in deny


def test_ritual_scope_picks_work_for_work_skills():
    # item_473 S2: work rituals pick by work scope, a ritual's own scope wins, others stay on the hub
    mod = load()
    assert mod.ritual_scope({"skill": "weekly"}) == ["--scope", "work", "--scope-from", "work skill"]
    assert mod.ritual_scope({"skill": "brief"}) == ["--scope", "hub"]
    assert mod.ritual_scope({"skill": "daily", "scope": "personal"}) == ["--scope", "personal", "--scope-from", "ritual"]
