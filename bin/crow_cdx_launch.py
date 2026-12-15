"""Raw cdx launches from a crow session (item_432).

An agent that starts another agent with `cdx run`, `cdx <account>`, `cdx start` or `cdx resume` skips
crow: no run id, no Desk detail, no account policy. launch() names such a command; the guards
(crow-agent-guard, crow-hub-guard, crow-run-guard) deny it with REASON. Read-only and settings calls
(status, list, runs, usage, set, send...) stay allowed.
"""
import os
import re
import shlex

# Subcommands that start a new agent session.
LAUNCH = {"run", "start", "resume", "handoff", "rescue"}
# Subcommands that read state, change settings or talk to a live session. Anything else is a profile name.
OTHER = {
    "list", "ls", "serve", "call", "status", "next", "agents", "vision", "reset", "auth", "select", "runs",
    "run-status", "run-report", "sessions", "run-tail", "run-signals", "schema", "context", "memory", "disk",
    "config", "show", "configs", "power", "perm", "fast", "model", "set", "unset", "history", "stats", "last",
    "conversation", "can-resume", "retro", "send", "restart", "add", "cp", "ren", "label", "login", "logout",
    "disable", "enable", "rmv", "clean", "export", "import", "doctor", "repair", "view", "tray", "update",
    "ready", "mcp", "usage", "help", "version",
}
INFO_FLAGS = {"--json", "--help", "-h", "--version", "-V"}
# Words that run the command after them: `env X=1 cdx`, `nohup cdx`, `timeout 60 cdx`, `rtk cdx`.
WRAPPERS = {"env", "command", "exec", "nohup", "setsid", "nice", "time", "timeout", "sudo", "rtk", "stdbuf", "ionice", "xargs"}
SEPARATORS = set(";&|()`\n")

RULE = ("Starting more work goes through crow: `crow dispatch <project> <label> --prompt ...` for a background "
        "run, `crow handoff <project> --task ... --end-state ...` for a repo session. Never start an agent "
        "with a raw `cdx run` or `cdx <account>`: it gets no run id, no Desk entry and skips the account policy.")

REASON = ("Raw cdx launch refused (`{cmd}`). Start agents through crow: `crow dispatch <project> <label> "
          "--prompt ...` for a background run, `crow handoff <project> --task ... --end-state ...` for a repo "
          "session. Both get a run id, show on the Desk and follow the account policy. Read-only cdx calls "
          "(status, list, runs, usage, set) stay allowed (crow_cdx_launch).")


def _segments(command):
    """Simple commands of a shell line as word lists. Quotes keep their text whole: a commit message
    that names `cdx run` is one word."""
    lex = shlex.shlex(command, posix=True, punctuation_chars=";&|()`\n")
    lex.whitespace = " \t\r"
    lex.whitespace_split = True
    seg = []
    try:
        for tok in lex:
            if tok and set(tok) <= SEPARATORS:
                yield seg
                seg = []
            else:
                seg.append(tok)
    except ValueError:  # unbalanced quote: judge the words read so far
        pass
    yield seg


def _strip(words):
    """The words after env assignments and wrapper commands (with their option values)."""
    i = 0
    while i < len(words):
        w = words[i]
        if re.match(r"^[A-Za-z_]\w*=", w):
            i += 1
        elif w in ("{", "!", "$"):
            i += 1
        elif os.path.basename(w) in WRAPPERS:
            i += 1
            while i < len(words) and (words[i].startswith("-") or re.match(r"^[\d.]+[smhd]?$", words[i])
                                      or re.match(r"^[A-Za-z_]\w*=", words[i])):
                i += 1
        else:
            break
    return words[i:]


def _launch_args(args):
    """True when cdx with these arguments starts an agent session."""
    if not args:
        return True  # bare `cdx` opens the session picker
    first = args[0]
    if first.startswith("-"):
        return not all(a in INFO_FLAGS for a in args)
    if first == "call":
        return bool(args[1:]) and _launch_args(args[1:])
    if first in LAUNCH:
        return True
    return first not in OTHER  # `cdx <account> ...` starts a session on that account


def launch(command):
    """The first cdx command in a shell line that starts an agent, else None."""
    for seg in _segments(str(command or "")):
        words = _strip(seg)
        if words and os.path.basename(words[0]) == "cdx" and _launch_args(words[1:]):
            return " ".join(words[:3])
    return None


def decide(event):
    """The deny reason for a Bash hook event that launches cdx raw, else None."""
    if (event or {}).get("tool_name") != "Bash":
        return None
    got = launch((event.get("tool_input") or {}).get("command", ""))
    return REASON.format(cmd=got) if got else None
