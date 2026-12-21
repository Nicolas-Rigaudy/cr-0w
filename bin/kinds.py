"""Mission kind files (share/kinds/<name>.yaml, overridden by <data home>/local/kinds/<name>.yaml): the run
block a kind's runs get (item_490). crow-core reads the same files (contract.ParseKind, contract.ResolveRun);
tests/fixtures/kind_runs.json holds what both loaders must return for every shipped kind."""
import os
import re

import yaml

ENGINE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
SHARE_KINDS = os.path.join(ENGINE, "share", "kinds")
GROUPS_FILE = os.path.join(ENGINE, "share", "kind-groups.yaml")
# A run.bash entry is a group when it names one; one shaped like a group name (a_b) must name one, so a typo
# never becomes a command prefix.
GROUP_NAME = re.compile(r"^[a-z][a-z0-9]*(_[a-z0-9]+)+$")
TOOL_NAME = re.compile(r"^[A-Z][A-Za-z]+$")
MCP_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
ENUMS = {"network": ("none", "web"), "isolate": ("rw", "ro", "none"), "checkout": ("own", "shared")}
DEFAULTS = {"network": "none", "isolate": "none", "checkout": "own"}
RUN_FIELDS = ("tools", "bash", "mcp", "network", "isolate", "checkout", "call_cap", "preamble")
# Every kind may raise a signal to the owner's inbox (item_336).
ALWAYS = ("signal",)


class KindError(ValueError):
    """A kind file that cannot be used; the message names the field."""


def kind_dirs(home=None):
    """Override folder first, then the engine's share/kinds."""
    if home is None:
        import crow_lib
        home = crow_lib.data_home()
    return [os.path.join(home, "local", "kinds"), SHARE_KINDS]


def names(dirs=None):
    """Kind names found in the folders, sorted."""
    out = set()
    for d in dirs or kind_dirs():
        if os.path.isdir(d):
            out.update(f[:-5] for f in os.listdir(d) if f.endswith(".yaml"))
    return sorted(out)


def find(name, dirs=None):
    """Path of <name>.yaml in the first folder that has it, or None."""
    for d in dirs or kind_dirs():
        p = os.path.join(d, f"{name}.yaml")
        if os.path.isfile(p):
            return p
    return None


def groups(engine=ENGINE, path=None):
    """Named Bash groups with {engine} replaced."""
    with open(path or os.path.join(engine, "share", "kind-groups.yaml")) as f:
        raw = yaml.safe_load(f) or {}
    return {k: [c.replace("{engine}", engine) for c in v] for k, v in raw.items()}


def resolve_run(run, kind_dir, engine=ENGINE, grp=None):
    """The resolved run block: tools, bash prefixes (groups expanded, signal added, duplicates dropped), mcp,
    network, isolate, checkout, call_cap and the preamble text. Raises KindError naming the bad field."""
    if not isinstance(run, dict):
        raise KindError("run: want a mapping")
    for k in run:
        if k not in RUN_FIELDS:
            raise KindError(f"run.{k}: unknown field")
    grp = groups(engine) if grp is None else grp
    tools = run.get("tools")
    if not isinstance(tools, list) or not all(isinstance(t, str) and TOOL_NAME.match(t) for t in tools):
        raise KindError("run.tools: want a list of tool names (Read, Edit, ...)")
    bash = []
    for c in (run.get("bash") or []) + list(ALWAYS):
        if not isinstance(c, str) or not c.strip():
            raise KindError("run.bash: want a list of command prefixes or group names")
        if c in grp or GROUP_NAME.match(c):
            if c not in grp:
                raise KindError(f"run.bash: unknown group {c} (groups: {', '.join(sorted(grp))})")
            bash += grp[c]
        else:
            bash.append(c)
    mcp = run.get("mcp") or []
    if not isinstance(mcp, list) or not all(isinstance(s, str) and MCP_NAME.match(s) for s in mcp):
        raise KindError("run.mcp: want a list of MCP server names")
    out = {"tools": list(dict.fromkeys(tools)), "bash": list(dict.fromkeys(bash)), "mcp": list(dict.fromkeys(mcp))}
    for k, allowed in ENUMS.items():
        v = run.get(k, DEFAULTS[k])
        if v not in allowed:
            raise KindError(f"run.{k}: want one of {', '.join(allowed)}, got {v!r}")
        out[k] = v
    cap = run.get("call_cap")
    if cap is not None and (not isinstance(cap, int) or isinstance(cap, bool) or cap < 1):
        raise KindError("run.call_cap: want a positive integer")
    out["call_cap"] = cap
    out["preamble"] = preamble_text(run.get("preamble"), kind_dir)
    return out


def preamble_text(pre, kind_dir):
    """The preamble's text: inline, or read from a file relative to the kind file. None when unset."""
    if pre is None:
        return None
    if not isinstance(pre, dict) or set(pre) - {"text", "file"} or len(pre) != 1:
        raise KindError("run.preamble: want {text: ...} or {file: ...}")
    if "text" in pre:
        if not isinstance(pre["text"], str) or not pre["text"].strip():
            raise KindError("run.preamble.text: want a non-empty string")
        return pre["text"]
    p = os.path.join(kind_dir, str(pre["file"]))
    try:
        with open(p) as f:
            return f.read()
    except OSError as e:
        raise KindError(f"run.preamble.file: cannot read {pre['file']}: {e.strerror}") from e


def load(name, dirs=None, engine=ENGINE):
    """The kind file as a dict, with "run" resolved (resolve_run). Raises KindError when missing or invalid."""
    p = find(name, dirs)
    if not p:
        raise KindError(f"unknown kind {name!r} (valid: {', '.join(names(dirs))})")
    with open(p) as f:
        data = yaml.safe_load(f) or {}
    if "run" not in data:
        raise KindError(f"{name}: no run block")
    try:
        data["run"] = resolve_run(data["run"], os.path.dirname(p), engine)
    except KindError as e:
        raise KindError(f"{os.path.basename(p)}: {e}") from None
    data["path"] = p
    return data


def run_spec(name, dirs=None):
    """The run block of a kind, plus its name: what crow_lib's sandbox and brief helpers take."""
    return {"name": name, **load(name, dirs)["run"]}
