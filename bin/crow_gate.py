"""Autopilot gate (item_498): which Ready backlog items may start, and in which order.

An item is held when one of its dependencies is not Done on main or still has an unlanded
branch, when its `> Gate:` header is owner, not a known value, malformed or there twice, or when its own
work sits on an unlanded branch. Order: projects in registry order, then inside each project its roadmap
(crow_lib.roadmap_doc), then unplaced items, then parked work. Ties follow the request's `# Backlog`
order, then the input order. crow-ready and autopilot both sort with `order`.

Header fields (item_524): `> Gate:` is unattended (the default), prep, live or owner; autopilot acts on
prep and live (tools/crow-core/internal/autopilot/gates.go). `> Kind:` is the work kind, `> Source:`
where the item came from, for example `github#12`, and `> Touches:` the paths it changes, comma separated.
"""
import os
import re
import subprocess
from pathlib import Path

import crow_lib

ITEM_REF = re.compile(r"(?<![A-Za-z0-9])item[_-](\d+)(?![0-9])")
DEP_VERB = re.compile(r"(?i)\b(depends on|needs|requires|waits on|after)\b")
GATE_OWNER = re.compile(r"(?im)^>\s*Gate:\s*owner\b")
GATE_LINE = re.compile(r"(?im)^[ \t>*_-]*gates?\b.*$")  # any header line that looks like a gate
GATE_OK = re.compile(r"(?i)^>[ \t]*Gate:[ \t]*\S")
GATES = ("unattended", "prep", "live", "owner")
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


def _head(text):
    return re.split(r"(?m)^# ", text, maxsplit=1)[0]


def gate_fault(text):
    """Why the header's Gate line cannot be trusted ("" when it can)."""
    lines = [ln.strip() for ln in GATE_LINE.findall(_head(text))]
    bad = [ln for ln in lines if not GATE_OK.match(ln)]
    if bad:
        return f"malformed Gate line: {bad[0]}"
    return f"{len(lines)} Gate lines, keep one" if len(lines) > 1 else ""


def areas(value):
    """Path prefixes of a `> Touches:` line: `bin/, tools/core` -> ["bin", "tools/core"]. "" is the whole repo."""
    parts = (p.strip(" \t`") for p in value.split(","))
    return ["" if (n := os.path.normpath(p).strip("/")) == "." else n for p in parts if p]


def overlap(a, b):
    """True when two lists of areas can share a file. An item that names no area may touch any file."""
    if not a or not b:
        return True
    return any(x == y or not x or not y or x.startswith(y + "/") or y.startswith(x + "/") for x in a for y in b)


def fields(text):
    """{gate, kind, source, touches} of an item, from its header lines. All but gate only when set.
    gate is "invalid" when gate_fault finds something, so no reader takes it for unattended."""
    head = _head(text)
    out = {"gate": "owner" if owner_gate(text) else "unattended"}
    for name, value in re.findall(r"(?im)^>[ \t]*(Gate|Kind|Source|Touches):[ \t]*(\S.*?)[ \t]*$", head):
        name = name.lower()
        if name == "source":
            out[name] = value
        elif name == "touches":
            out[name] = areas(value)
        elif name == "kind" or out["gate"] != "owner":
            out[name] = re.split(r"[\s,;(]", value.lower(), maxsplit=1)[0]
    if out["gate"] != "owner" and gate_fault(text):
        out["gate"] = "invalid"
    return out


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
        self._base = None
        self._unlanded_fn = unlanded
        self._unlanded = None
        self._main_files = None
        self._status = {}
        self._roadmap = None
        self._requests = {}

    @property
    def base(self):
        if self._base is None:
            self._base = base_branch(self.root)
        return self._base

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
        """(open, parked): position of each ref the repo's roadmap names, parked work after open work.
        A roadmap kept in another repo names that repo's refs and is ignored."""
        if self._roadmap is None:
            todo, parked = {}, {}
            doc = crow_lib.roadmap_doc(self.root)
            if doc and doc.resolve().is_relative_to(Path(self.root).resolve()):
                try:
                    text = _read(doc)
                except UnicodeDecodeError:  # an unreadable roadmap orders nothing
                    text = ""
                for refs, lines in zip((todo, parked), roadmap_lines(section(text, "Milestones") or text)):
                    for line in lines:
                        for m in re.finditer(r"(?<![A-Za-z0-9])(item|req|task)_(\d+)", line):
                            refs.setdefault(f"{m.group(1)}_{int(m.group(2)):03d}", len(todo) + len(parked))
            self._roadmap = todo, parked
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
    """(open, parked) lines in order. An aside in brackets on an open line places nothing."""
    todo, parked, in_parked = [], [], False
    for line in body.splitlines():
        if line.startswith("## "):
            in_parked = bool(PARKED.search(line))
        elif in_parked or PARKED.search(line.split(":", 1)[0]):
            parked.append(line)
        else:
            todo.append(re.sub(r"\([^()]*\)", "", line))
    return todo, parked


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
    elif fault := gate_fault(text):
        held.append(fault)
    elif (g := fields(text)["gate"]) not in GATES:
        held.append(f"unknown gate: {g}")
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
    """(sort position, request position, why). The item's own ref places it, open or parked, before
    its request does. Parked work sorts after unplaced items (FAR)."""
    todo, parked = repo.roadmap()
    req = request_of(text)
    pos, via, note = next(((road[r], r, note) for r in (ref, req)
                           for road, note in ((todo, ""), (parked, " parked")) if r in road), (FAR, ref, ""))
    rpos = repo.request_order(req).get(ref, FAR) if req else FAR
    why = []
    if pos < FAR:
        why.append(f"roadmap {pos + 1}{note}" + ("" if via == ref else f" via {req}"))
    if rpos < FAR:
        why.append(f"{req} backlog {rpos + 1}")
    return pos + (FAR + 1 if note else 0), rpos, ", ".join(why) or "no roadmap or request order"


def short(ref):
    """item_491_dispatch_kinds -> item_491."""
    m = ITEM_REF.match(ref or "")
    return _ref(m.group(1)) if m else ref


def _place(items, roots, unlanded, held):
    repos = {}
    keyed = []
    projects = {name: n for n, name in enumerate(roots)}
    for i, it in enumerate(items):
        root = roots.get(it.get("project"))
        if it.get("kind") == "ticket":  # sprint tickets keep their Jira rank, ahead of Logics items
            keyed.append(((-1, -1, -1, i), it))
            continue
        if not root or not it.get("path"):
            keyed.append(((projects.get(it.get("project"), FAR), FAR, FAR, i), it))
            continue
        repo = repos.get(root) or repos.setdefault(root, Repo(root, unlanded))
        text = _read(it["path"])
        ref = short(it.get("ref", ""))
        if held:
            it["held"] = gate_item(repo, ref, text)
            it.update(fields(text))
        pos, rpos, it["order"] = rank(repo, ref, text)
        keyed.append(((projects[it["project"]], pos, rpos, i), it))
    keyed.sort(key=lambda k: k[0])
    return [it for _, it in keyed]


def order(items, roots):
    """Adds order (why) to each crow-ready item and sorts them: project, roadmap, request backlog
    order, then the input order. roots maps a project name to its checkout, in registry order."""
    return _place(items, roots, crow_lib.unlanded, held=False)


def gate(items, roots, unlanded=crow_lib.unlanded):
    """`order`, plus held (reasons), gate, kind and source on each item."""
    return _place(items, roots, unlanded, held=True)
