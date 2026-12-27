#!/usr/bin/env python3
"""crow_temp: the temp folders crow makes, and their removal (item_568).

  crow_temp.py [report]   what a sweep would remove, what is in use, and large folders with no known owner
  crow_temp.py sweep      remove the leftovers of dead runs and dead test suites

A folder is crow's when it holds a MARKER file naming that same folder. Nothing else is ever removed: a large
folder without one is reported. A marked folder stays while its maker lives or any process uses it (environment,
command line, working directory, open file). Dead run folders go at once. Of dead test folders (kept by a failed
suite) the KEEP newest stay for KEEP_H hours, within MAX_FILES and MAX_BYTES in total.
Roots: CROW_TEMP_ROOTS (colon separated, the first one receives new folders), else the temp dir and ~/.cache.
"""
import json
import os
import shutil
import stat
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
import crow_proc

MARKER = ".crow-temp.json"
RUN_PREFIX = "crow-run-"
DEPTH = 3               # ~/.cache/<dir>/pytest-of-<user>/pytest-N
GRACE_S = 120           # between the launch and the first process of the run
KEEP, KEEP_H = 3, 24
MAX_FILES, MAX_BYTES = 100_000, 2 << 30
BIG_FILES, BIG_BYTES = 5_000, 200 << 20   # a folder with no known owner is reported from this size
LOW_PCT = 10            # doctor warns under this share of free space or inodes
NO_PROC_AGE_S = 86400   # without /proc open files are unknown: wait this long


def base():
    """Folder that receives run folders. Inside a run it is the parent of that run's own folder."""
    if os.environ.get("CROW_TEMP_ROOTS"):
        return os.environ["CROW_TEMP_ROOTS"].split(":")[0]
    parts = tempfile.gettempdir().split(os.sep)
    cut = next((i for i, p in enumerate(parts) if p.startswith(RUN_PREFIX)), len(parts))
    return os.sep.join(parts[:cut]) or os.sep


def roots():
    if os.environ.get("CROW_TEMP_ROOTS"):
        found = os.environ["CROW_TEMP_ROOTS"].split(":")
    else:
        import crow_lib
        found = [base(), os.path.join(crow_lib.real_home(), ".cache")]
    return list(dict.fromkeys(os.path.realpath(r) for r in found if os.path.isdir(r)))


def mark(path, kind, pid=None):
    """Record that crow made path; pid (default: this process) is its maker."""
    pid = pid or os.getpid()
    path = os.path.realpath(path)
    with open(os.path.join(path, MARKER), "w", encoding="utf-8") as fh:
        json.dump({"path": path, "kind": kind, "pid": pid, "start": crow_proc.start(pid), "made": time.time()}, fh)
    return path


def make_run_dir():
    """A new marked folder for one background run."""
    os.makedirs(base(), exist_ok=True)
    return mark(tempfile.mkdtemp(prefix=RUN_PREFIX, dir=base()), "run")


def run_env():
    """Environment that puts a run's temp files in its own folder. Claude's scratchpad keeps its usual place."""
    return {"TMPDIR": make_run_dir(), "CLAUDE_CODE_TMPDIR": base()}


def _own_dir(path):
    try:
        st = os.lstat(path)
    except OSError:
        return False
    return stat.S_ISDIR(st.st_mode) and st.st_uid == os.getuid()


def read_marker(path):
    """The marker of a folder crow made, None for any other folder (a copied marker names another path)."""
    f = os.path.join(path, MARKER)
    try:
        st = os.lstat(f)
        if not _own_dir(path) or not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid():
            return None
        with open(f, encoding="utf-8") as fh:
            m = json.load(fh)
        ok = m["path"] == path == os.path.realpath(path) and m["kind"] in ("run", "pytest")
        return {**m, "made": float(m["made"]), "pid": int(m["pid"])} if ok else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _dirs(path):
    try:
        with os.scandir(path) as it:
            return [e.path for e in it if e.is_dir(follow_symlinks=False)]
    except OSError:
        return []


def marked(where=None):
    """Every folder crow made under the roots, as marker dicts."""
    out, level = [], roots() if where is None else [os.path.realpath(w) for w in where]
    for _ in range(DEPTH):
        below = []
        for d in (d for up in level for d in _dirs(up)):
            m = read_marker(d)
            if m:
                out.append(m)
            if _own_dir(d):
                below.append(d)  # a run folder holds the test folders of that run
        level = below
    return out


def _uses(pid, proc):
    """Every text that can name a folder pid uses."""
    yield from (a.decode(errors="replace") for a in crow_proc.argv(pid, proc))
    yield from crow_proc.environ(pid, proc).values()
    here = os.path.join(str(proc), str(pid))
    links = [os.path.join(here, "cwd")]
    try:
        links += [os.path.join(here, "fd", f) for f in os.listdir(os.path.join(here, "fd"))]
    except OSError:
        pass
    for ln in links:
        try:
            yield os.readlink(ln)
        except OSError:
            continue


def in_use(paths, proc=crow_proc.PROC):
    """The paths some process names or holds open."""
    paths, live = set(paths), set()
    for pid in crow_proc.pids(proc) if paths else []:
        if pid == os.getpid():
            continue
        text = "\0".join(_uses(pid, proc)) + "\0"
        for p in paths - live:
            i = text.find(p)
            while i >= 0 and (text[i + len(p)].isalnum() or text[i + len(p)] in "-_"):  # pytest-1 is not pytest-12
                i = text.find(p, i + 1)
            if i >= 0:
                live.add(p)
    return live


def size(path, stop=None):
    """(files, bytes on disk) under path; stops counting past `stop` files."""
    files = used = 0
    todo = [path]
    while todo and (stop is None or files < stop):
        try:
            with os.scandir(todo.pop()) as it:
                for e in it:
                    files += 1
                    used += e.stat(follow_symlinks=False).st_blocks * 512
                    if e.is_dir(follow_symlinks=False):
                        todo.append(e.path)
        except OSError:
            continue
    return files, used


def remove(path):
    """Delete a folder, read-only ones inside it too. True when it is gone."""
    def retry(fn, p, _exc):
        try:
            os.chmod(os.path.dirname(p), 0o700)
            if not os.path.islink(p):
                os.chmod(p, 0o700)
            shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else fn(p)
        except OSError:
            pass
    shutil.rmtree(path, onerror=retry)
    return not os.path.lexists(path)


def sweep(apply=True, kinds=("run", "pytest"), where=None, now=None):
    """{removed, live, kept, failed}: lists of paths. Without apply, `removed` is what would go."""
    now = now or time.time()
    found = [m for m in marked(where) if m["kind"] in kinds]
    used = in_use([m["path"] for m in found])
    out = {"removed": [], "live": [], "kept": [], "failed": []}
    drop, tests = [], []
    for m in sorted(found, key=lambda m: -m["made"]):
        age = now - m["made"]
        maker = m.get("start") and crow_proc.start(m["pid"]) == m["start"]
        if m["path"] in used or maker or (crow_proc.no_proc() and age < NO_PROC_AGE_S):
            out["live"].append(m["path"])
        elif m["kind"] == "pytest":
            tests.append(m)
        elif age < GRACE_S:
            out["kept"].append(m["path"])
        else:
            drop.append(m["path"])
    files = used_bytes = kept = 0
    for m in tests:  # newest first
        n, b = size(m["path"])
        if kept < KEEP and now - m["made"] < KEEP_H * 3600 and files + n <= MAX_FILES and used_bytes + b <= MAX_BYTES:
            files, used_bytes, kept = files + n, used_bytes + b, kept + 1
            out["kept"].append(m["path"])
        else:
            drop.append(m["path"])
    for p in drop:
        out["removed" if not apply or not os.path.lexists(p) or remove(p) else "failed"].append(p)
    return out


def unowned():
    """[(path, files, bytes)] of the user's large folders that crow did not make, largest first: any in the temp
    dir, and in the other roots only those that served as a temp dir."""
    out, where = [], roots()
    for d in (d for r in where for d in _dirs(r)):
        if not _own_dir(d) or read_marker(d):
            continue
        if os.path.dirname(d) != where[0] and not any(
                os.path.basename(c).startswith(("pytest-of-", "go-build")) for c in _dirs(d)):
            continue
        n, b = size(d)
        if n >= BIG_FILES or b >= BIG_BYTES:
            out.append((d, n, b))
    return sorted(out, key=lambda r: -r[1])


def low(paths, statvfs=os.statvfs):
    """One line per file system of paths that is short of space or inodes."""
    out, seen = [], set()
    for p in paths:
        try:
            dev, s = os.stat(p).st_dev, statvfs(p)
        except OSError:
            continue
        if dev in seen:
            continue
        seen.add(dev)
        if s.f_blocks and s.f_bavail * 100 < LOW_PCT * s.f_blocks:
            out.append(f"{p}: {s.f_bavail * s.f_frsize / 2**30:.1f} GiB free ({s.f_bavail * 100 // s.f_blocks}%)")
        if s.f_files and s.f_favail * 100 < LOW_PCT * s.f_files:  # btrfs reports no inode count
            out.append(f"{p}: {s.f_favail} inodes free ({s.f_favail * 100 // s.f_files}%)")
    return out


def lines(apply):
    """Report lines for crow tidy, empty when there is nothing to say."""
    r = sweep(apply)
    out = [f"- {'✔ removed' if apply else 'to remove:'} {len(r['removed'])} temp folder(s) of dead runs"] if r["removed"] else []
    out += [f"- could not remove {p}" for p in r["failed"]]
    out += [f"- no known owner, left alone: {p} ({n} files, {b / 2**20:.0f} MiB)" for p, n, b in unowned()]
    return ["## temp files", *out] if out else []


def main(argv):
    if argv not in ([], ["report"], ["sweep"]):
        print(__doc__)
        return 0 if argv in (["-h"], ["--help"], ["help"]) else 2
    print("\n".join(lines(argv == ["sweep"])) or "No temp leftovers.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
