"""Hub automatic handoff through cdx (item_339): threshold, status line chain, note filing."""
import json
import shlex

import pytest
import yaml
from conftest import BIN, run

FAKE_CDX = r"""#!/usr/bin/env python3
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(json.dumps(argv) + "\n")
if argv[:1] == ["configs"]:
    print(open(os.environ["FAKE_CONFIGS"]).read())
"""


@pytest.fixture
def cdx(hub, tmp_path):
    d = tmp_path / "fakebin"
    d.mkdir()
    (d / "cdx").write_text(FAKE_CDX)
    (d / "cdx").chmod(0o755)
    log, configs = tmp_path / "cdx.log", tmp_path / "configs.json"
    configs.write_text(json.dumps({"sessions": [{"name": "main", "launch": {}}]}))
    env = {"PATH": f"{d}:/usr/bin:/bin", "FAKE_LOG": str(log), "FAKE_CONFIGS": str(configs)}

    def calls():
        return [json.loads(l) for l in log.read_text().splitlines()] if log.exists() else []
    return env, configs, calls


def profile(hub, name="main"):
    p = hub[1] / name / "claude-home"
    (p / ".claude").mkdir(parents=True, exist_ok=True)
    return p


def config_calls(calls):
    return [c for c in calls() if c[:1] == ["config"]]


def test_handoff_turns_cdx_handoff_on_at_120k_of_a_200k_window(hub, cdx):
    env, _, calls = cdx
    r = run(hub, "crow-accounts", "handoff", "main", env=env)
    assert r.returncode == 0, r.stderr
    assert config_calls(calls) == [["config", "main", "handoff", "on"], ["config", "main", "handoff-threshold", "60"]]


def test_threshold_follows_the_window_the_hub_reported(hub, cdx):
    env, _, calls = cdx
    (profile(hub) / ".crow-handoff-window.json").write_text(json.dumps({"size": 1_000_000}))
    run(hub, "crow-accounts", "handoff", "main", env=env)
    assert ["config", "main", "handoff-threshold", "12"] in config_calls(calls)


def test_threshold_ignores_the_window_of_other_sessions(hub, cdx):
    # item_450: a 1M repo session wrote the profile-wide record and set 12% for a 200k hub
    env, _, calls = cdx
    (profile(hub) / ".cdx-context.json").write_text(json.dumps({"used_pct": 3, "size": 1_000_000}))
    run(hub, "crow-accounts", "handoff", "main", env=env)
    assert ["config", "main", "handoff-threshold", "60"] in config_calls(calls)


def test_statusline_records_the_window_only_in_the_handoff_launch(hub, tmp_path):
    home = tmp_path / "phome"
    home.mkdir()
    payload = json.dumps({"context_window": {"context_window_size": 1_000_000}})
    quiet = {"HOME": str(home), "CROW_CDX_STATUS_LINE": str(tmp_path / "none.py")}
    run(hub, "crow-statusline", "true", input=payload, env={**quiet, "CDX_HANDOFF_CONTEXT_PATH": ""})
    assert not (home / ".crow-handoff-window.json").exists()
    r = run(hub, "crow-statusline", "true", input=payload, env={**quiet, "CDX_HANDOFF_CONTEXT_PATH": str(tmp_path / "c")})
    assert r.returncode == 0, r.stderr
    assert json.loads((home / ".crow-handoff-window.json").read_text()) == {"size": 1_000_000}


def test_handoff_is_quiet_when_cdx_already_matches(hub, cdx):
    env, configs, calls = cdx
    configs.write_text(json.dumps({"sessions": [{"name": "main", "launch": {"handoff": True, "handoff_threshold": 60}}]}))
    r = run(hub, "crow-accounts", "handoff", "main", env=env)
    assert r.returncode == 0 and config_calls(calls) == [] and "handoff on" not in r.stderr


def test_handoff_chains_the_status_line_once(hub, cdx):
    env, _, _ = cdx
    settings = profile(hub) / ".claude" / "settings.json"
    hud = "'/usr/bin/node' '/x/claude-hud/statusline.mjs'"
    settings.write_text(json.dumps({"statusLine": {"type": "command", "command": hud, "padding": 0}, "model": "opus"}))
    run(hub, "crow-accounts", "handoff", "main", env=env)
    data = json.loads(settings.read_text())
    assert shlex.split(data["statusLine"]["command"]) == ["python3", str(BIN / "crow-statusline"), hud]
    assert data["statusLine"]["padding"] == 0 and data["model"] == "opus"
    run(hub, "crow-accounts", "handoff", "main", env=env)
    assert json.loads(settings.read_text()) == data


def test_cdx_own_status_line_is_left_alone(hub, cdx):
    env, _, _ = cdx
    settings = profile(hub) / ".claude" / "settings.json"
    own = {"statusLine": {"type": "command", "command": "'/v/bin/python' '/v/cdx_manager/claude_status_line.py'"}}
    settings.write_text(json.dumps(own))
    run(hub, "crow-accounts", "handoff", "main", env=env)
    assert json.loads(settings.read_text()) == own


def test_statusline_feeds_the_recorder_and_prints_the_wrapped_line(hub, tmp_path):
    recorder = tmp_path / "rec.py"
    got = tmp_path / "got.json"
    recorder.write_text(f"import sys; open({str(got)!r}, 'w').write(sys.stdin.read()); print('quota ?')\n")
    payload = json.dumps({"session_id": "s1", "context_window": {"used_percentage": 42}})
    r = run(hub, "crow-statusline", "cat; echo ' hud'", input=payload, env={"CROW_CDX_STATUS_LINE": str(recorder)})
    assert r.returncode == 0, r.stderr
    assert r.stdout == payload + " hud\n"
    assert got.read_text() == payload


def test_statusline_without_recorder_still_prints(hub, tmp_path):
    r = run(hub, "crow-statusline", "echo hud", input="{}", env={"CROW_CDX_STATUS_LINE": str(tmp_path / "none.py")})
    assert r.returncode == 0 and r.stdout == "hud\n"


@pytest.fixture
def notes(hub, vault):
    home, _ = hub
    (home / "local/projects.yaml").write_text(yaml.safe_dump({"projects": [], "vault": {"path": str(vault), "crow_dir": "CR-0W"}}))
    crow = vault / "CR-0W"
    crow.mkdir()
    (crow / "Open Threads.md").write_text("# Open Threads\n\n## Me\n- [ ] 2026-12-01 [cr-0w] mine\n\n"
                                          "## Crow\n- [ ] 2026-12-02 [cr-0w] old thread → next\n\n## Waiting\n")
    return crow


def hook(hub, note):
    prompt = f"Read the handoff note at {json.dumps(str(note))} before acting. Continue the work."
    return run(hub, "crow-ctx", "handoff-hook", input=json.dumps({"prompt": prompt}))


def test_hook_files_the_note_and_adds_one_crow_thread(hub, notes, tmp_path):
    note = tmp_path / "main.md"
    note.write_text("# Handoff\n- Open: finish item_339\n")
    r = hook(hub, note)
    assert r.returncode == 0, r.stderr
    (copy,) = (notes / "Handoffs").iterdir()
    assert copy.read_text() == note.read_text() and copy.name.endswith("hub handoff.md")
    out = json.loads(r.stdout)["hookSpecificOutput"]
    assert out["hookEventName"] == "UserPromptSubmit" and "Open Threads" in out["additionalContext"]
    text = (notes / "Open Threads.md").read_text()
    crow = text.split("## Crow\n")[1].split("## Waiting")[0]
    assert crow.splitlines()[0].endswith("old thread → next")
    assert f"[[Handoffs/{copy.stem}]]" in crow.splitlines()[1] and "[cr-0w] Hub handoff " in crow


def test_a_second_handoff_replaces_the_line(hub, notes, tmp_path):
    note = tmp_path / "main.md"
    note.write_text("one\n")
    hook(hub, note)
    first = (notes / "Open Threads.md").read_text()
    line = next(l for l in first.splitlines() if "Hub handoff" in l).replace("Hub handoff", "Hub handoff old")
    (notes / "Open Threads.md").write_text(first.replace(next(l for l in first.splitlines() if "Hub handoff" in l), line))
    hook(hub, note)
    text = (notes / "Open Threads.md").read_text()
    assert text.count("Hub handoff") == 1 and "Hub handoff old" not in text


def test_hook_ignores_other_prompts(hub, notes):
    r = run(hub, "crow-ctx", "handoff-hook", input=json.dumps({"prompt": "hello"}))
    assert r.returncode == 0 and r.stdout == "" and not (notes / "Handoffs").exists()


def test_handoff_file_by_hand(hub, notes, tmp_path):
    note = tmp_path / "main.md"
    note.write_text("x\n")
    r = run(hub, "crow-ctx", "handoff-file", str(note))
    assert r.returncode == 0 and r.stdout.strip().endswith("hub handoff.md")
    assert run(hub, "crow-ctx", "handoff-file", str(tmp_path / "missing.md")).returncode == 1
