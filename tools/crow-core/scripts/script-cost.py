#!/usr/bin/env python3
"""Wall and CPU seconds of one run of each section script (read only). Run from the repo root."""
import resource
import subprocess
import time

CMDS = ["crow-prompt json", "crow-sessions list --json", "crow-runs json", "crow-children json", "crow-accounts json",
        "crow-accounts plan", "crow-accounts slots", "crow-usage --json", "crow-today json", "crow-mrs json",
        "crow-checks json", "crow-registry json", "crow-portfolio json", "crow-ready json", "crow-pending inbox"]
for c in CMDS:
    a, t = resource.getrusage(resource.RUSAGE_CHILDREN), time.time()
    try:
        r = subprocess.run(["bin/" + c.split()[0], *c.split()[1:]], capture_output=True, timeout=40, check=False)
        rc, size = r.returncode, len(r.stdout)
    except subprocess.TimeoutExpired:
        rc, size = "timeout", 0
    b = resource.getrusage(resource.RUSAGE_CHILDREN)
    print(f"{c:28s} wall {time.time() - t:6.2f} cpu {b.ru_utime + b.ru_stime - a.ru_utime - a.ru_stime:6.2f} rc {rc} bytes {size}", flush=True)
