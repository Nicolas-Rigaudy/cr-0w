"""crow-routine run --account: the service command runs once in its own unit with CROW_ACCOUNT set."""
import json
import os

from conftest import run

UNIT = ("# /u/crow-retro.service\\n[Service]\\nType=oneshot\\nEnvironment=PATH=/usr/bin:/bin\\n"
        "ExecStart=/x/bin/crow-retro run \"two words\"\\nWorkingDirectory=!/home/u\\n")


def _stubs(tmp_path, active=False):
    d = tmp_path / "stubs"
    d.mkdir()
    log = tmp_path / "calls"
    (d / "systemctl").write_text(f"""#!/bin/sh
echo "systemctl $*" >> {log}
case "$2" in
  list-unit-files) echo "crow-retro.timer enabled enabled" ;;
  is-active) exit {0 if active else 3} ;;
  cat) printf '{UNIT}' ;;
esac
""")
    (d / "systemd-run").write_text(f"#!/bin/sh\necho \"systemd-run $*\" >> {log}\n")
    for f in d.iterdir():
        f.chmod(0o755)
    return {"PATH": f"{d}:{os.environ['PATH']}"}, log


def _routine(hub, env, *args):
    r = run(hub, "crow-routine", *args, env=env)
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_run_with_account_starts_the_command_with_crow_account(hub, tmp_path):
    env, log = _stubs(tmp_path)
    assert _routine(hub, env, "run", "retro", "--account", "main") == {"ok": True, "message": "started retro on main"}
    sr = [l for l in log.read_text().splitlines() if l.startswith("systemd-run")][0]
    assert "--setenv=CROW_ACCOUNT=main" in sr and "--setenv=PATH=/usr/bin:/bin" in sr
    assert "--working-directory=/home/u" in sr and sr.endswith("/x/bin/crow-retro run two words")
    assert "start" not in log.read_text()


def test_run_with_account_refuses_a_never_account_and_a_busy_routine(hub, tmp_path):
    env, log = _stubs(tmp_path)
    r = _routine(hub, env, "run", "retro", "--account", "mate")
    assert not r["ok"] and r["error"]["code"] == "account_refused"
    assert _routine(hub, env, "run", "retro", "--account", "a b")["error"]["code"] == "bad_account"
    (tmp_path / "busy").mkdir()
    env, log = _stubs(tmp_path / "busy", active=True)
    assert _routine(hub, env, "run", "retro", "--account", "main")["error"]["code"] == "busy"
    assert "systemd-run" not in log.read_text()


def test_run_without_account_keeps_systemctl_start(hub, tmp_path):
    env, log = _stubs(tmp_path)
    assert _routine(hub, env, "run", "crow-retro.timer")["ok"]
    assert "systemctl --user start --no-block crow-retro.service" in log.read_text()
