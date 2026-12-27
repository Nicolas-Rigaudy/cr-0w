"""Shared fixtures: run bin/ scripts against a throwaway hub home and cdx profiles dir."""
import json
import os
import shutil
import signal
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
BIN = REPO / "bin"
FIXTURES = REPO / "tests" / "fixtures"

sys.path.insert(0, str(BIN))
import crow_temp


def _stop(signum, _frame):
    pytest.exit(f"stopped by signal {signum}", returncode=128 + signum)


def pytest_sessionstart(session):
    """Mark this suite's temp folder as crow's, and clear those of dead suites next to it (item_568)."""
    base = session.config._tmp_path_factory.getbasetemp()
    crow_temp.mark(base, "pytest")
    crow_temp.sweep(kinds=("pytest",), where=[base.parent])
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGHUP, _stop)


@pytest.hookimpl(trylast=True)
def pytest_sessionfinish(session, exitstatus):
    """A failed suite keeps the folders of its failed tests; any other end keeps nothing."""
    if exitstatus != pytest.ExitCode.TESTS_FAILED:
        crow_temp.remove(session.config._tmp_path_factory.getbasetemp())


@pytest.fixture(autouse=True)
def _own_temp_roots(monkeypatch, tmp_path_factory):
    """Run folders a test makes, and the sweeps it starts, stay in the suite's own folder."""
    root = tmp_path_factory.getbasetemp() / "temp-roots"
    root.mkdir(exist_ok=True)
    monkeypatch.setenv("CROW_TEMP_ROOTS", str(root))

TPL = """---
type: daily
created: <% tp.date.now("YYYY-MM-DD", 0, tp.file.title, "YYYY-MM-DD") %>
---

# <% tp.date.now("dddd D MMMM YYYY", 0, tp.file.title, "YYYY-MM-DD") %>

## 🎯 Focus
- [ ] <% tp.file.cursor() %>

## 📥 Capture (dump anything, triage later)
- 

## ✅ Tasks
```tasks
not done
```

## 📆 Meetings & notes
- 

## 🌙 End of day
- **Shipped:** 
- **Blocked / carry over:** 
"""


@pytest.fixture(autouse=True)
def _no_service_env(monkeypatch):
    """A test run started under a systemd unit must not wrap commands in systemd-run (crow_term.own_scope)."""
    monkeypatch.delenv("INVOCATION_ID", raising=False)


@pytest.fixture(autouse=True)
def _own_git_facts(request, monkeypatch, tmp_path_factory):
    """A test that reads the run list keeps its git answers out of the live state folder (item_551)."""
    if hasattr(getattr(request.module, "cr", None), "GIT_FACTS"):
        d = tmp_path_factory.mktemp("facts")
        monkeypatch.setattr(request.module.cr, "GIT_FACTS", d / "facts.json")
        yield
        shutil.rmtree(d, ignore_errors=True)
    else:
        yield


@pytest.fixture
def vault(tmp_path):
    v = tmp_path / "vault"
    (v / "90 Templates").mkdir(parents=True)
    (v / "90 Templates" / "Daily Note.md").write_text(TPL)
    (v / "40 Journal" / "Daily").mkdir(parents=True)
    (v / "00 Inbox").mkdir()
    (v / "10 Work").mkdir()
    return v


ACCOUNTS = """\
default: main
accounts:
  - {name: main,   policy: use,       memory: permanent}
  - {name: shared, policy: ask-first, memory: session}
  - {name: mate,   policy: never}
  - {name: typo,   policy: usee}
  - {name: spare,  policy: use,       memory: permanent}
"""


def _python_with_yaml():
    """First interpreter that has PyYAML: the running one, then the system ones."""
    for cand in (sys.executable, shutil.which("python3"), "/usr/bin/python3"):
        if cand and subprocess.run([cand, "-c", "import yaml"], check=False, capture_output=True).returncode == 0:
            return cand
    return None


PYTHON = _python_with_yaml()


def _is_python_script(path):
    with open(path, "rb") as f:
        return b"python" in f.readline()


@pytest.fixture
def hub(tmp_path):
    """A hub home with local/accounts.yaml and an empty cdx profiles dir."""
    home = tmp_path / "hub"
    (home / "local" / "state").mkdir(parents=True)
    (home / "local" / "accounts.yaml").write_text(ACCOUNTS)
    (home / "bin").symlink_to(BIN)
    profiles = tmp_path / "profiles"
    profiles.mkdir()
    return home, profiles


def run(hub, script, *args, input=None, env=None):
    home, profiles = hub
    # CROW_LAUNCH_QUEUED: a run drained from the launch queue sets it; a test launch must not inherit it.
    # CROW_CHILD_*, CROW_PARENT, CROW_BUTLER_*: set in a session core or butler started; tests set their own.
    e = {k: v for k, v in os.environ.items() if k not in ("CROW_ACCOUNT", "CROW_SESSION_ACCOUNT", "CROW_TERMINAL", "TMUX",
                                                       "INVOCATION_ID", "CROW_LAUNCH_QUEUED", "CROW_CHILD_ID",
                                                       "CROW_CHILD_PARENT", "CROW_CHILD_END", "CROW_PARENT",
                                                       "CROW_BUTLER_CONV", "CROW_BUTLER_TURN")}
    # The core is a fake by default: no test reaches a real `crow mission` (fixtures/fake_core.py).
    # CROW_CDX_HOME: crow-handoff-guard locks there, never in the real ~/.cdx (item_450)
    e.update(CROW_HOME=str(home), CDX_PROFILES=str(profiles), CROW_CDX_HOME=str(home / ".cdx"),
             CROW_CORE_CMD=f"{PYTHON or sys.executable} {FIXTURES / 'fake_core.py'}", **(env or {}))
    cmd = [str(BIN / script), *args]
    if _is_python_script(BIN / script):
        if PYTHON is None:
            pytest.skip("no python with PyYAML found (pip install pyyaml)")
        cmd = [PYTHON, *cmd]
    return subprocess.run(cmd, check=False, capture_output=True, text=True,
                          input=input, env=e)


def write_jsonl(path, events):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(e) + "\n" for e in events))
