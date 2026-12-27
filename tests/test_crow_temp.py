"""crow_temp: only the folders crow made go, and only once nothing uses them (item_568)."""
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import crow_temp
import pytest
from conftest import BIN, REPO, run

DEAD = 2 ** 22 + 1  # above the kernel's pid limit


@pytest.fixture
def root(tmp_path, monkeypatch):
    r = tmp_path / "roots"
    r.mkdir()
    monkeypatch.setenv("CROW_TEMP_ROOTS", str(r))
    return r


def leftover(path, kind="run", age=3600, files=1, names=None):
    """A folder a dead process made `age` seconds ago."""
    path.mkdir(parents=True)
    for i in range(files):
        (path / f"f{i}").write_text("x")
    (path / crow_temp.MARKER).write_text(json.dumps(
        {"path": str(names or path), "kind": kind, "pid": DEAD, "start": "1", "made": time.time() - age}))
    return path


def test_a_dead_run_folder_goes_with_its_read_only_content(root):
    d = leftover(root / "crow-run-a")
    (d / "ro").mkdir()
    (d / "ro" / "f").write_text("x")
    (d / "ro").chmod(0o500)
    assert crow_temp.sweep()["removed"] == [str(d)]
    assert not d.exists()


def test_a_report_removes_nothing(root):
    d = leftover(root / "crow-run-a")
    assert crow_temp.sweep(apply=False)["removed"] == [str(d)]
    assert d.exists()


@pytest.mark.parametrize("how", ["env", "cwd", "file", "argv"])
def test_a_folder_a_live_process_uses_stays(root, how):
    if how in ("cwd", "file") and not os.path.isdir("/proc"):
        pytest.skip("needs /proc")
    d = leftover(root / "crow-run-a")
    code, held = "print(1, flush=True); import time; time.sleep(60)", None
    kw = {"env": {**os.environ, "TMPDIR": str(d)}} if how == "env" else {"cwd": d} if how == "cwd" else {}
    if how == "file":
        held = kw["stdin"] = open(d / "f0", encoding="utf-8")  # noqa: SIM115 - the child holds it
    p = subprocess.Popen([sys.executable, "-c", code, *([f"{d}/x"] if how == "argv" else [])], stdout=subprocess.PIPE, **kw)
    if held:
        held.close()
    try:
        p.stdout.readline()
        assert crow_temp.sweep()["live"] == [str(d)]
        assert d.exists()
    finally:
        p.kill()
        p.wait()
        p.stdout.close()
    if os.path.isdir("/proc"):
        assert crow_temp.sweep()["removed"] == [str(d)]


def test_a_folder_whose_maker_lives_stays(root):
    d = Path(crow_temp.make_run_dir())
    m = json.loads((d / crow_temp.MARKER).read_text())
    assert m["pid"] == os.getpid() and d.parent == root
    assert crow_temp.sweep(now=time.time() + 3600)["live"] == [str(d)]


def test_a_longer_name_is_another_folder(root):
    a, b = leftover(root / "pytest-1"), leftover(root / "pytest-12")
    p = subprocess.Popen(["sleep", "60"], env={**os.environ, "X": str(b)})
    try:
        assert crow_temp.in_use([str(a), str(b)]) == {str(b)}
    finally:
        p.kill()
        p.wait()


def test_a_run_just_launched_has_a_grace_time(root):
    d = leftover(root / "crow-run-a", age=5)
    assert crow_temp.sweep()["kept"] == [str(d)]


def test_a_folder_with_no_known_owner_is_reported_and_left(root, monkeypatch):
    monkeypatch.setattr(crow_temp, "BIG_FILES", 5)
    d, small = root / "tmp.abc", root / "tmp.small"
    d.mkdir()
    small.mkdir()
    for i in range(6):
        (d / str(i)).write_text("x")
    assert crow_temp.sweep()["removed"] == []
    assert [r[:2] for r in crow_temp.unowned()] == [(str(d), 6)]
    assert "no known owner, left alone: " + str(d) in "\n".join(crow_temp.lines(True))
    assert d.exists() and small.exists()


def test_outside_the_temp_dir_only_a_former_temp_dir_is_reported(root, tmp_path, monkeypatch):
    monkeypatch.setattr(crow_temp, "BIG_FILES", 1)
    cache = tmp_path / "cache"
    (cache / "browser" / "data").mkdir(parents=True)
    (cache / "c1" / "pytest-of-me").mkdir(parents=True)
    monkeypatch.setenv("CROW_TEMP_ROOTS", f"{root}:{cache}")
    assert [r[0] for r in crow_temp.unowned()] == [str(cache / "c1")]


def test_a_copied_or_linked_marker_gives_no_ownership(root, tmp_path):
    copied = leftover(root / "copy", names=root / "other")
    outside = leftover(tmp_path / "outside")
    (root / "link").symlink_to(outside)
    broken = leftover(root / "broken")
    (broken / crow_temp.MARKER).write_text("{")
    assert crow_temp.sweep()["removed"] == []
    assert copied.exists() and outside.exists() and broken.exists()


def test_failed_suites_are_kept_within_count_age_and_size(root, monkeypatch):
    dirs = [leftover(root / "pytest-of-me" / f"pytest-{i}", "pytest", age=60 * (10 - i), files=10) for i in range(6)]
    old = leftover(root / "c1" / "pytest-of-me" / "pytest-0", "pytest", age=90000)
    r = crow_temp.sweep()
    assert r["kept"] == [str(d) for d in dirs[:2:-1]] and str(old) in r["removed"]
    monkeypatch.setattr(crow_temp, "MAX_FILES", 25)
    assert len(crow_temp.sweep()["kept"]) == 2
    monkeypatch.setattr(crow_temp, "MAX_BYTES", 0)
    assert crow_temp.sweep()["kept"] == []


def test_low_names_space_and_inodes(tmp_path):
    def fs(blocks=100, avail=50, files=1000, ffree=500):
        return lambda _p: SimpleNamespace(f_blocks=blocks, f_bavail=avail, f_frsize=2 ** 30, f_files=files, f_favail=ffree)
    assert crow_temp.low([tmp_path], fs()) == []
    assert crow_temp.low([tmp_path], fs(files=0, ffree=0)) == []  # btrfs
    assert crow_temp.low([tmp_path, tmp_path], fs(avail=9)) == [f"{tmp_path}: 9.0 GiB free (9%)"]
    assert crow_temp.low([tmp_path], fs(ffree=81)) == [f"{tmp_path}: 81 inodes free (8%)"]


def test_a_run_inside_a_run_gets_a_folder_next_to_it(tmp_path, monkeypatch):
    monkeypatch.delenv("CROW_TEMP_ROOTS")
    monkeypatch.setattr(crow_temp.tempfile, "tempdir", str(tmp_path / "crow-run-x" / "sub"))
    assert crow_temp.base() == str(tmp_path)


def test_doctor_has_a_disk_check(hub):
    out = json.loads(run(hub, "crow-doctor", "--json").stdout)
    assert [c["level"] in ("ok", "warn") for c in out["checks"] if c["area"] == "disk"] == [True]


# ---------- the suite's own folders ----------

SUITE = """
import os, time
def test_ok(tmp_path, tmp_path_factory):
    (tmp_path / "f").write_text("x"); (tmp_path_factory.mktemp("made") / "f").write_text("x")
def test_end(tmp_path):
    (tmp_path / "f").write_text("x")
    if os.environ.get("HANG"):
        print("hanging", flush=True); time.sleep(60)
    assert not os.environ.get("FAIL")
"""


@pytest.fixture
def suite(tmp_path):
    s = tmp_path / "suite"
    (s / "tests").mkdir(parents=True)
    (s / "tests" / "test_x.py").write_text(SUITE)
    (s / "tests" / "conftest.py").symlink_to(REPO / "tests" / "conftest.py")
    (s / "pytest.ini").write_text((REPO / "pytest.ini").read_text())
    tmp = tmp_path / "t"
    tmp.mkdir()

    def start(*args, **env):
        return subprocess.Popen([sys.executable, "-m", "pytest", "-q", "-s", "-p", "no:cacheprovider", *args, "tests"], cwd=s,
                                env={**os.environ, "TMPDIR": str(tmp), "PYTHONPATH": str(BIN), **env},
                                stdout=subprocess.PIPE, text=True)
    return start, tmp


def folders(tmp):
    return sorted(p.name for p in tmp.glob("pytest-of-*/pytest-*") if not p.is_symlink())


def test_a_passing_suite_leaves_no_folder(suite):
    start, tmp = suite
    for _ in range(3):
        p = start()
        assert "2 passed" in p.communicate()[0]
        assert folders(tmp) == []
    p = start(f"--basetemp={tmp / 'shard'}")
    assert "2 passed" in p.communicate()[0]
    assert not (tmp / "shard").exists()


def test_failing_suites_keep_a_bounded_number(suite):
    start, tmp = suite
    for _ in range(6):
        assert "1 failed" in start(FAIL="1").communicate()[0]
    assert 1 <= len(folders(tmp)) <= crow_temp.KEEP + 1
    last = max(tmp.glob("pytest-of-*/pytest-*[0-9]"), key=lambda p: p.stat().st_mtime)
    assert not list(last.glob("test_ok*")) and (last / "test_end0" / "f").exists()


def hang(start):
    p = start(HANG="1")
    while "hanging" not in p.stdout.readline():
        assert p.poll() is None
    return p


def test_a_stopped_suite_cleans_and_a_killed_one_is_swept(suite, monkeypatch):
    start, tmp = suite
    p = hang(start)
    p.send_signal(signal.SIGTERM)
    p.communicate(timeout=30)
    assert folders(tmp) == []
    p = hang(start)
    monkeypatch.setenv("CROW_TEMP_ROOTS", str(tmp))
    assert len(crow_temp.sweep(now=time.time() + 90000)["live"]) == 1
    p.kill()
    p.communicate()
    assert len(folders(tmp)) == 1
    crow_temp.sweep(now=time.time() + 90000)
    assert folders(tmp) == []
