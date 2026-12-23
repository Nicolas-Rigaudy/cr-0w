"""The shared risky-action list (item_448): share/risky-actions.json, read here for every Python reader.

Background runs and the supervisor do everything else alone. A risky action is denied there; in an
interactive session crow_approval asks the owner for the owner-only subset (push, merge, infra, mail, Teams).
"""
import json
import os
import re
import shlex
from functools import lru_cache

ENGINE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
PATH = os.path.join(ENGINE, "share", "risky-actions.json")
WRITE_TOOLS = ("Edit", "Write", "MultiEdit", "NotebookEdit")


@lru_cache(maxsize=1)
def load():
    """The parsed list with compiled patterns. A missing or broken file raises: nothing runs unguarded."""
    with open(PATH) as fh:
        d = json.load(fh)
    d["_bash"] = [(a, re.compile(rx)) for a, rx in d["bash_patterns"]]
    d["_tools"] = [(a, re.compile(rx, re.IGNORECASE)) for a, rx in d["tool_patterns"]]
    return d


def deny_rules(run=False, web=False):
    """Claude permission deny rules: each prefix as `Bash(p:*)` and `Bash(rtk p:*)`, then the denied tools.
    run=True leaves out run_hook_prefixes: the run guard decides those by repo scope.
    It also adds web_tools; web=True (a kind with `network: web`) lifts them."""
    d = load()
    skip = set(d.get("run_hook_prefixes") or []) if run else set()
    tools = list(d["deny_tools"])
    if run:
        tools = [t for t in tools if t not in d["web_tools"]] + ([] if web else list(d["web_tools"]))
    return [f"Bash({c}:*)" for p in d["deny_prefixes"] if p not in skip
            for c in (p, f"rtk {p}")] + tools


def owner_only():
    return set(load()["owner_only"])


def pattern_action(tool, inp, only=None):
    """The risky action a tool call matches by pattern (push, merge, forge, http...), else None.
    only limits the check to those action names."""
    inp = inp if isinstance(inp, dict) else {}
    d = load()
    if tool == "Bash":
        cmd = str(inp.get("command", ""))
        rows = d["_bash"]
    else:
        cmd = str(tool or "")
        rows = d["_tools"]
    for name, rx in rows:
        if (only is None or name in only) and rx.search(cmd):
            return name
    return None


_MCP_READ = re.compile(r"^(get|search|list|fetch|read|lookup|find|query)", re.IGNORECASE)


def mcp_write(tool):
    """True for an MCP tool outside crow's own core server whose verb is not a read (get, search, list...)."""
    tool = str(tool or "")
    if not tool.startswith("mcp__") or tool.startswith("mcp__core__"):
        return False
    verb = tool.split("__")[-1]
    return not _MCP_READ.match(verb)


def _inside(path, roots):
    return any(path == r or path.startswith(r.rstrip("/") + "/") for r in roots)


def _real(path, cwd):
    return os.path.realpath(os.path.join(cwd, os.path.expanduser(path)) if not os.path.isabs(path) else path)


def rm_outside(cmd, cwd, roots):
    """True when cmd removes a path outside roots (any `rm`, `rmdir`, `shred` or `find ... -delete`), or a
    removal target cannot be resolved (variables, globs at a folder's top, an unparsable line)."""
    if not re.search(r"(?:^|[\s;&|(`])(rm|rmdir|shred|unlink)\s|-delete\b", cmd):
        return False
    try:
        lex = shlex.shlex(cmd, posix=True, punctuation_chars=";&|()")
        lex.whitespace_split = True
        words = list(lex)
    except ValueError:
        return True
    roots = [os.path.realpath(r) for r in roots]
    here = cwd
    seg = []
    for w in words + [";"]:
        if w and set(w) <= set(";&|()"):
            if seg:
                head = os.path.basename(seg[0])
                while head in ("rtk", "sudo", "env", "command", "nohup") and len(seg) > 1:
                    seg = seg[1:]
                    head = os.path.basename(seg[0])
                if head == "cd":
                    here = _real(seg[1], here) if len(seg) > 1 and "$" not in seg[1] else "/"
                elif head in ("rm", "rmdir", "shred", "unlink") or (head == "find" and "-delete" in seg):
                    targets = [a for a in seg[1:] if not a.startswith("-")] if head != "find" else \
                        [a for a in seg[1:2] if not a.startswith("-")] or ["."]
                    for t in targets:
                        if any(c in t for c in "$`"):
                            return True
                        glob = re.search(r"[*?\[]", t)
                        if glob:  # the folder the glob expands in must be inside a root (a root itself is fine)
                            p = _real(os.path.dirname(t[:glob.start()]) or ".", here)
                            if not _inside(p, roots):
                                return True
                        else:  # a named path: inside a root, never the root itself
                            p = _real(t, here)
                            if not _inside(p, roots) or p in roots:
                                return True
            seg = []
        else:
            seg.append(w)
    return False


def write_outside(tool, inp, cwd, roots):
    """True when an Edit/Write-style tool call targets a file outside roots."""
    if tool not in WRITE_TOOLS:
        return False
    inp = inp if isinstance(inp, dict) else {}
    raw = inp.get("file_path") or inp.get("notebook_path") or ""
    if not raw:
        return False
    return not _inside(_real(raw, cwd), [os.path.realpath(r) for r in roots])


def action(tool, inp, cwd=None, write_roots=None, rm_roots=None):
    """The risky action a tool call is, else None: a listed pattern, an MCP write outside the read verbs,
    a removal outside rm_roots, a file write outside write_roots."""
    inp = inp if isinstance(inp, dict) else {}
    got = pattern_action(tool, inp)
    if got:
        return got
    if mcp_write(tool):
        return "mcp-write"
    cwd = cwd or os.getcwd()
    if tool == "Bash" and rm_roots is not None and rm_outside(str(inp.get("command", "")), cwd, rm_roots):
        return "rm-outside"
    if write_roots is not None and write_outside(tool, inp, cwd, write_roots):
        return "write-outside"
    return None
