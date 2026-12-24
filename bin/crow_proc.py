"""crow_proc: what the system says about a pid. Reads /proc, else asks ps and sysctl (macOS has no /proc).

proc is a parameter for the tests: only the real /proc has a fallback, a fake tree never does."""
import ctypes
import os
import struct
import subprocess

PROC = "/proc"
CTL_KERN, KERN_ARGMAX, KERN_PROCARGS2 = 1, 8, 49  # <sys/sysctl.h> on macOS


def no_proc(proc=PROC):
    """True on a system without /proc."""
    return str(proc) == PROC and not os.path.isdir(PROC)


def ps(*args):
    """Output of ps, "" when it fails or names no process."""
    try:
        return subprocess.run(["ps", *args], check=False, capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def _sysctl(mib, buf, size):
    """Bytes the macOS sysctl wrote to buf, or None."""
    n = ctypes.c_size_t(size)
    try:
        rc = ctypes.CDLL(None, use_errno=True).sysctl((ctypes.c_int * len(mib))(*mib), ctypes.c_uint(len(mib)),
                                                      buf, ctypes.byref(n), None, ctypes.c_size_t(0))
    except (OSError, AttributeError):
        return None
    return n.value if rc == 0 else None


def _procargs(pid):
    """The raw KERN_PROCARGS2 block of pid, None when gone or owned by another user."""
    top = ctypes.c_int(0)
    if _sysctl((CTL_KERN, KERN_ARGMAX), ctypes.byref(top), ctypes.sizeof(top)) is None or top.value <= 0:
        return None
    buf = ctypes.create_string_buffer(top.value)
    n = _sysctl((CTL_KERN, KERN_PROCARGS2, int(pid)), buf, top.value)
    return ctypes.string_at(buf, n) if n else None


def split_procargs(raw):
    """(argv, environ) of a KERN_PROCARGS2 block: argc, the executable path, NUL padding, argv, environ, an empty string."""
    if not raw or len(raw) < 4:
        return [], []
    argc = struct.unpack("=i", raw[:4])[0]
    rest = raw[4:].partition(b"\0")[2].lstrip(b"\0")
    parts = rest.split(b"\0")
    env = parts[argc:]
    return parts[:argc], env[:env.index(b"")] if b"" in env else env


def _read(pid, name, proc):
    try:
        with open(os.path.join(proc, str(pid), name), "rb") as fh:
            return fh.read()
    except OSError:
        return None


def pids(proc=PROC):
    """Every pid (macOS: the user's own), as int."""
    if no_proc(proc):
        return [int(p) for p in ps("-xo", "pid=").split() if p.isdigit()]
    try:
        return [int(d) for d in os.listdir(proc) if d.isdigit()]
    except OSError:
        return []


def argv(pid, proc=PROC):
    """pid's command line as a list of bytes, [] when unreadable."""
    if no_proc(proc):
        return split_procargs(_procargs(pid))[0]
    raw = _read(pid, "cmdline", proc)
    return raw.removesuffix(b"\0").split(b"\0") if raw else []


def environ(pid, proc=PROC):
    """The environment pid started with, {} when unreadable."""
    if no_proc(proc):
        items = split_procargs(_procargs(pid))[1]
    else:
        items = (_read(pid, "environ", proc) or b"").split(b"\0")
    return dict(i.decode(errors="replace").split("=", 1) for i in items if b"=" in i)


def exists(pid, proc=PROC):
    """True while pid is in the process table, a zombie included."""
    if not no_proc(proc):
        return bool(pid) and os.path.isdir(os.path.join(proc, str(pid)))
    try:
        if int(pid or 0) <= 0:
            return False
        os.kill(int(pid), 0)
    except PermissionError:
        return True
    except (OSError, OverflowError, ValueError):
        return False
    return True


def start(pid, proc=PROC):
    """Start time of a running pid as text (a reused pid has another one), None when gone or a zombie."""
    if no_proc(proc):
        state, _, began = ps("-o", "stat=", "-o", "lstart=", "-p", str(pid)).partition(" ")
        return None if not state or state.startswith("Z") else began.strip()
    try:
        f = (_read(pid, "stat", proc) or b"").decode(errors="replace").rsplit(")", 1)[1].split()
        return None if f[0] == "Z" else f[19]
    except IndexError:
        return None
