"""Open Threads reconcile (item_451): bin/crow_threads.py."""
import subprocess
import sys

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_threads as ct


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True,
                          env={"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "PATH": "/usr/bin:/bin"}).stdout


def make_repo(tmp_path):
    r = tmp_path / "demo"
    (r / "logics" / "backlog").mkdir(parents=True)
    git(r, "init", "-q", "-b", "main")
    for k, v in (("user.email", "a@b.c"), ("user.name", "A"), ("commit.gpgsign", "false")):
        git(r, "config", k, v)
    (r / "logics" / "backlog" / "item_001_done.md").write_text("## item_001 - x\n> Status: Done\n")
    (r / "logics" / "backlog" / "item_002_open.md").write_text("## item_002 - y\n> Status: Ready\n")
    git(r, "add", "-A")
    git(r, "commit", "-q", "-m", "chg[MD]: first")
    git(r, "branch", "feat-merged")
    return r


# AC1: Done item and merged branch dropped, open item and owner lines kept, two log lines.
def test_reconcile_drops_landed_keeps_the_rest(tmp_path):
    repo = make_repo(tmp_path)
    note = tmp_path / "threads.md"
    note.write_text("## Me\n- [ ] 2026-12-01 [demo] item_001: mine\n## Crow\n"
                    "- [ ] 2026-12-01 [demo] item_001: finish it\n"
                    "- [ ] 2026-12-01 [demo] land feat-merged next\n"
                    "- [ ] 2026-12-01 [demo] item_002: still open\n"
                    "## Waiting\n- [ ] 2026-12-01 [demo] Bob: waits\n")
    logged = []
    dropped, proposed = ct.run_reconcile(note, apply=True, home=tmp_path, repos={"demo": str(repo)}, log=logged.append)
    assert [r for _, r in dropped] == ["item_001 is Done", "branch feat-merged merged into main"]
    assert len(logged) == 2 and all("done:" in m for m in logged)
    text = note.read_text()
    assert "finish it" not in text and "feat-merged" not in text
    assert "item_002: still open" in text and "Bob: waits" in text and "mine" in text
    assert any("mine" in ln for ln, _ in proposed)


def test_dry_run_writes_nothing(tmp_path):
    repo = make_repo(tmp_path)
    note = tmp_path / "threads.md"
    note.write_text("## Crow\n- [ ] 2026-12-01 [demo] item_001: x\n")
    before = note.read_text()
    dropped, _ = ct.run_reconcile(note, apply=False, repos={"demo": str(repo)})
    assert len(dropped) == 1 and note.read_text() == before


# AC3: the daily run needs no hub session, runs once a day and shows in the brief.
def test_daily_runs_once_and_feeds_the_brief(tmp_path, monkeypatch):
    import crow_pending as cp
    repo = make_repo(tmp_path)
    note = tmp_path / "threads.md"
    note.write_text("## Crow\n- [ ] 2026-12-01 [demo] item_001: x\n")
    monkeypatch.setattr(ct.crow_lib, "crow_path", lambda *a, **k: note)
    monkeypatch.setattr(ct.crow_lib, "machine_dir", lambda *a, **k: tmp_path)
    assert ct.daily(tmp_path, today="2026-12-15", repos={"demo": str(repo)}, log=lambda t: None) == 1
    assert ct.daily(tmp_path, today="2026-12-15", repos={"demo": str(repo)}, log=lambda t: None) is None
    out = cp.brief(cp.config({}), str(note))
    assert len(out["reconcile"]["dropped"]) == 1


# item_400 freshness: stale ask, close to Closed Threads, refresh.
NOTE = ("## Me\n- [ ] 2026-12-01 [demo] old mine → do it\n- [ ] 2026-12-14 [demo] fresh\n"
        "## Crow\n- [ ] 2026-11-20 [demo] item_002: in Logics\n- [ ] 2026-11-25 [demo] older crow\n"
        "## Waiting\n- [ ] 2026-12-03 [demo] Bob: answer\n- [ ] 2026-12-05 [demo] Ann: reply\n")


def test_stale_lines_skip_fresh_and_logics_oldest_first():
    rows = ct.stale_lines(NOTE, "2026-12-15")
    assert [ln.split("[demo] ", 1)[1] for _, ln, _ in rows] == ["older crow", "old mine → do it", "Bob: answer",
                                                           "Ann: reply"]
    assert rows[0][0] == "Crow" and rows[0][2] == 20


# AC2: at most 3 a day; a second call the same day asks nothing new.
def test_ask_today_caps_at_three_per_day(tmp_path):
    note = tmp_path / "Open Threads.md"
    note.write_text(NOTE)
    first = ct.ask_today(note, home=tmp_path, today="2026-12-15")
    assert len(first) == 3 and "Ann: reply" not in " ".join(r["line"] for r in first)
    ct.close_line(note, "older crow", "done", today="2026-12-15", log=lambda t: None)
    again = ct.ask_today(note, home=tmp_path, today="2026-12-15")
    assert [r["line"] for r in again] == [r["line"] for r in first[1:]]
    nxt = ct.ask_today(note, home=tmp_path, today="2026-12-16")
    assert len(nxt) == 3 and any("Ann: reply" in r["line"] for r in nxt)


# AC3: close archives with a reason under a dated heading; refresh re-dates in place.
def test_close_and_refresh(tmp_path):
    note = tmp_path / "Open Threads.md"
    note.write_text(NOTE)
    logged = []
    ct.close_line(note, "Bob: answer", "Bob replied 10/12", today="2026-12-15", log=logged.append, done=True)
    ct.close_line(note, "older crow", "no longer wanted", today="2026-12-15", log=logged.append)
    closed = (tmp_path / "Closed Threads.md").read_text()
    assert closed.startswith("---\ntype: crow-threads-closed\n---")
    assert closed.count("## 2026-12-15 brief") == 1
    assert "- [ ] 2026-12-03 [demo] Bob: answer  ← closed 2026-12-15: Bob replied 10/12\n" in closed
    assert closed.index("Bob: answer") < closed.index("older crow")
    assert "Bob: answer" not in note.read_text() and "older crow" not in note.read_text()
    assert logged[0].startswith("[demo] done: Bob: answer") and logged[1].startswith("[demo] dropped:")
    new = ct.refresh_line(note, "old mine", today="2026-12-15", log=logged.append)
    assert new == "- [ ] 2026-12-15 [demo] old mine → do it"
    assert new in note.read_text().split("\n")
    assert logged[2] == "[demo] still on: old mine → do it"


def test_close_needs_one_match(tmp_path):
    note = tmp_path / "Open Threads.md"
    note.write_text(NOTE)
    import pytest
    with pytest.raises(ValueError):
        ct.close_line(note, "[demo]", "x", log=lambda t: None)
    with pytest.raises(ValueError):
        ct.refresh_line(note, "nothing here", log=lambda t: None)
