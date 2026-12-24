#!/usr/bin/env python3
"""Count the bin/ scripts a crow-core process starts, by sampling /proc (read only).

usage: script-starts.py <core pid> <seconds>
Direct children only: one row per script and arguments, with starts per hour and CPU seconds.
CPU is the last sample of each process and its reaped children, a floor within one sample.
"""
import collections
import json
import os
import sys
import time

HZ = os.sysconf("SC_CLK_TCK")
EVERY = 0.03


def children(pid):
    out = []
    for tid in os.listdir(f"/proc/{pid}/task"):
        try:
            with open(f"/proc/{pid}/task/{tid}/children") as f:
                out += f.read().split()
        except OSError:
            pass
    return out


def name(pid):
    with open(f"/proc/{pid}/cmdline") as f:
        argv = f.read().split("\0")
    for i, a in enumerate(argv[:3]):
        if "/bin/crow-" in a:
            return " ".join([os.path.basename(a)] + argv[i + 1:i + 3]).strip()
    return ""


def cpu(pid):
    with open(f"/proc/{pid}/stat") as f:
        s = f.read().rsplit(")", 1)[1].split()
    return s[19], sum(int(x) for x in s[11:15]) / HZ


def main():
    core, secs = sys.argv[1], float(sys.argv[2])
    seen, t0 = {}, time.time()
    while time.time() - t0 < secs:
        for p in children(core):
            try:
                start, used = cpu(p)
                n = name(p)
            except (OSError, IndexError):
                continue
            if n:
                seen[p, start] = (n, used)
        time.sleep(EVERY)
    took = time.time() - t0
    n, c = collections.Counter(), collections.Counter()
    for k, used in seen.values():
        n[k] += 1
        c[k] += used
    print(json.dumps({"seconds": round(took), "starts": sum(n.values()), "starts_per_hour": round(sum(n.values()) * 3600 / took),
                      "cpu_s_per_hour": round(sum(c.values()) * 3600 / took)}))
    for k, v in n.most_common():
        print(f"{v:5d} starts {v * 3600 / took:7.0f}/h {c[k]:8.2f} cpu s  {k}")


main()
