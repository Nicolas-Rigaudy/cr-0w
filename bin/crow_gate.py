"""Autopilot gate (item_498): which Ready backlog items may start, and in which order.

An item is held when one of its dependencies is not Done on main or still has an unlanded
branch, when it carries the `> Gate: owner` header, or when its own work sits on an unlanded
branch. Order: the active roadmap first, then the request's `# Backlog` order, then the input order.
"""
import os
import re
import subprocess

import crow_lib

ITEM_REF = re.compile(r"(?<![A-Za-z0-9])item[_-](\d+)(?![0-9])")
DEP_VERB = re.compile(r"(?i)\b(depends on|needs|requires|waits on|after)\b")
GATE_OWNER = re.compile(r"(?im)^>\s*Gate:\s*owner\b")
REQ_REF = re.compile(r"(?<![A-Za-z0-9])req_\d+")
DONE = {"Done", "Archived"}
FAR = 10 ** 6


def _ref(n):
    return f"item_{int(n):03d}"


def section(text, name):
    """Body of a `# name` heading, up to the next top heading."""
    m = re.search(rf"(?m)^# {re.escape(name)}\s*$", text)
    if not m:
        return ""
    rest = text[m.end():]
    nxt = re.search(r"(?m)^# ", rest)
    return rest[:nxt.start()] if nxt else rest


def _clauses(line):
    return [c for c in re.split(r"[.;]\s", line) if c.strip()]


def dependencies(text, own=""):
    """Item refs this item waits on: `# Dependencies` lines (a clause with a dependency verb, or a
    bare ref list) and `# Links` clauses with a dependency verb ("Depends on item_490")."""
    out = []

    def add(refs):
        for n in refs:
            r = _ref(n)
            if r != own and r not in out:
                out.append(r)
    for line in section(text, "Dependencies").splitlines():
        for c in _clauses(line.strip().lstrip("-* ").strip()):
            v = DEP_VERB.search(c)
            if v:
                add(ITEM_REF.findall(c[v.end():]))
            elif ITEM_REF.match(c.strip("` ")):
                add(ITEM_REF.findall(c))
    for line in section(text, "Links").splitlines():
        for c in _clauses(line):
            v = DEP_VERB.search(c)
            if v:
                add(ITEM_REF.findall(c[v.end():]))
    return out


def owner_gate(text):
    return bool(GATE_OWNER.search(text))


def request_of(text):
    """The `- Request:` ref of an item's Links."""
    for line in section(text, "Links").splitlines():
        if line.lstrip("- ").lower().startswith("request"):
            m = REQ_REF.search(line)
            if m:
                return m.group(0)
    return ""


def _git(repo, *args):
    r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=15, check=False)
    return r.stdout if r.returncode == 0 else ""


def base_branch(repo):
    """The branch work lands on, as crow_lib.unlanded reads it."""
    base = _git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").strip()
    return base or next((b for b in ("main", "master") if _git(repo, "rev-parse", "--verify", "-q", b).strip()), "")


class Repo:
    """Cached reads of one repo: statuses on main, unlanded branches, roadmap and request order."""

    def __init__(self, root, unlanded=crow_lib.unlanded):
        self.root = root
        self.base = base_branch(root)
        self._unlanded_fn = unlanded
        self._unlanded = None
        self._main_files = None
        self._status = {}
        self._roadmap = None
        self._requests = {}

    def main_status(self, ref):
        """Status of a backlog item in the base branch tree ("" when it is not there)."""
        if ref in self._status:
            return self._status[ref]
        if self._main_files is None:
            names = _git(self.root, "ls-tree", "--name-only", self.base, "logics/backlog/").split() if self.base else []
            self._main_files = {os.path.basename(n): n for n in names}
        path = next((p for n, p in self._main_files.items() if n.startswith(ref + "_") or n == ref + ".md"), "")
        st = ""
        if path:
            m = re.search(r"(?m)^>\s*Status:\s*(.+?)\s*$", _git(self.root, "show", f"{self.base}:{path}"))
            st = m.group(1) if m else ""
        self._status[ref] = st
        return st

    def unlanded(self, ref):
        """Unlanded branches whose name or commits name ref."""
        if self._unlanded is None:
            self._unlanded = self._unlanded_fn(self.root) or []
        return [f["branch"] for f in self._unlanded if ref in (f.get("refs") or [])]

    def roadmap(self):
        """Refs in the order the active roadmaps name them."""
        if self._roadmap is None:
            order = {}
            d = os.path.join(self.root, "logics", "roadmap")
            for name in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                text = _read(os.path.join(d, name))
                if not re.search(r"(?m)^>\s*Status:\s*Active\b", text):
                    continue
                for line in roadmap_lines(section(text, "Milestones") or text):
                    for m in re.finditer(r"(?<![A-Za-z0-9])(item|req|task)_(\d+)", line):
                        order.setdefault(f"{m.group(1)}_{int(m.group(2)):03d}", len(order))
            self._roadmap = order
        return self._roadmap

    def request_order(self, req):
        """Item refs in the order the request's `# Backlog` section lists them."""
        if req not in self._requests:
            d = os.path.join(self.root, "logics", "request")
            name = next((n for n in (sorted(os.listdir(d)) if os.path.isdir(d) else [])
                         if n.startswith(req + "_") or n == req + ".md"), "")
            order = {}
            for n in ITEM_REF.findall(section(_read(os.path.join(d, name)), "Backlog") if name else ""):
                order.setdefault(_ref(n), len(order))
            self._requests[req] = order
        return self._requests[req]


PARKED = re.compile(r"(?i)\b(parked|later)\b")


def roadmap_lines(body):
    """Lines that place work in order: parked milestones and lines, and asides in brackets, do not."""
    out, parked = [], False
    for line in body.splitlines():
        if line.startswith("## "):
            parked = bool(PARKED.search(line))
            continue
        head = line.split(":", 1)[0]
        if parked or PARKED.search(head):
            continue
        out.append(re.sub(r"\([^()]*\)", "", line))
    return out


def _read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def gate_item(repo, ref, text):
    """Reasons the item is held (empty: it may start)."""
    held = []
    if owner_gate(text):
        held.append("owner gate")
    for dep in dependencies(text, own=ref):
        st = repo.main_status(dep)
        if st not in DONE:
            held.append(f"needs {dep}: {st or 'missing'} on main")
        for br in repo.unlanded(dep):
            held.append(f"needs {dep}: unlanded branch {br}")
    for br in repo.unlanded(ref):
        held.append(f"own work on unlanded branch {br}")
    return held


def rank(repo, ref, text):
    """(roadmap position, request position, why) for sorting."""
    road = repo.roadmap()
    req = request_of(text)
    pos = road.get(ref, road.get(req, FAR) if req else FAR)
    rpos = repo.request_order(req).get(ref, FAR) if req else FAR
    why = []
    if pos < FAR:
        why.append(f"roadmap {pos + 1}" + ("" if ref in road else f" via {req}"))
    if rpos < FAR:
        why.append(f"{req} backlog {rpos + 1}")
    return pos, rpos, ", ".join(why) or "no roadmap or request order"


def short(ref):
    """item_491_dispatch_kinds -> item_491."""
    m = ITEM_REF.match(ref or "")
    return _ref(m.group(1)) if m else ref


def gate(items, roots, unlanded=crow_lib.unlanded):
    """Adds held (reasons) and order (why) to each crow-ready item and sorts them: roadmap, then
    request backlog order, then the input order. roots maps a project name to its checkout."""
    repos = {}
    keyed = []
    for i, it in enumerate(items):
        root = roots.get(it.get("project"))
        if not root or it.get("kind") == "ticket" or not it.get("path"):
            keyed.append(((FAR, FAR, i), it))
            continue
        repo = repos.get(root) or repos.setdefault(root, Repo(root, unlanded))
        text = _read(it["path"])
        ref = short(it.get("ref", ""))
        it["held"] = gate_item(repo, ref, text)
        pos, rpos, why = rank(repo, ref, text)
        it["order"] = why
        keyed.append(((pos, rpos, i), it))
    keyed.sort(key=lambda k: k[0])
    return [it for _, it in keyed]
