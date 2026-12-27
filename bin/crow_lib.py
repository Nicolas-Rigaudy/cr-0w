"""crow_lib: helpers shared by the crow scripts."""
import difflib
import functools
import glob
import json
import os
import pwd
import re
import shlex
import subprocess
import sys
from collections import Counter
from pathlib import Path

import crow_proc


def real_home():
    return pwd.getpwuid(os.getuid()).pw_dir


def cdx_env(env=None):
    """Env for a `cdx` subprocess. A cdx session remaps HOME to its profile home, where cdx finds an
    empty registry: CDX_HOME pins it to the real one."""
    env = dict(os.environ if env is None else env)
    env.setdefault("CDX_HOME", os.path.join(real_home(), ".cdx"))
    return env


ENGINE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))


def data_home(env=None):
    """Owner data root (holds local/): CROW_HOME, else the checkout when it has local/,
    else $XDG_CONFIG_HOME/crow (default ~/.config/crow)."""
    env = os.environ if env is None else env
    if env.get("CROW_HOME"):
        return env["CROW_HOME"]
    if os.path.isdir(os.path.join(ENGINE, "local")):
        return ENGINE
    xdg = env.get("XDG_CONFIG_HOME") or os.path.join(env.get("HOME") or real_home(), ".config")
    return os.path.join(xdg, "crow")


# Owner-facing notes: kind -> (name under the vault crow folder, legacy name under local/state).
NOTES = {
    "threads": ("Open Threads.md", "open-threads.md"),
    "status": ("Status.md", "status.md"),
    "decisions": ("Decisions", "decisions.md"),
    "rollups": ("Rollups", "weekly"),
    "drafts": ("Drafts", "drafts"),
    "research": ("Research", "research"),
    "retros": ("Retros", "retros"),
    "toolwatch": ("Tool updates", "tool-updates"),
    "rituals": ("Rituals", "rituals"),
    "queue": ("Queue reports", "queue/reports"),
    "handoffs": ("Handoffs", "handoffs"),
}


def registry(home=None):
    """local/projects.yaml as a dict ({} when missing)."""
    import yaml
    path = os.path.join(home or data_home(), "local", "projects.yaml")
    try:
        with open(path) as f:
            return yaml.safe_load(f) or {}
    except FileNotFoundError:
        return {}


def pinned_roadmap(root, home=None):
    """Path the registry's release.roadmap names for a repo (it may not exist), or None."""
    root = Path(root).resolve()
    try:
        projects = registry(home).get("projects") or []
    except Exception:  # noqa: BLE001 - no readable registry means no pinned doc
        projects = []
    docs = [(p.get("path"), (p.get("release") or {}).get("roadmap")) for p in projects]
    return next((root / doc for path, doc in docs if path and doc and Path(path).resolve() == root), None)


def roadmap_doc(root, home=None):
    """Path of a repo's one roadmap doc, or None: the registry's release.roadmap, else the newest Active
    doc in logics/roadmap/. A pinned doc that is missing or marked Superseded gives way to the Active one."""
    root = Path(root).resolve()
    pinned = pinned_roadmap(root, home)
    if pinned and not pinned.is_file():
        pinned = None

    def status(doc):
        try:
            m = re.search(r"(?m)^> Status:\s*(\w+)", doc.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError):  # an unreadable doc has no status
            return ""
        return m.group(1) if m else ""
    if pinned and status(pinned) != "Superseded":
        return pinned
    active = [d for d in sorted((root / "logics" / "roadmap").glob("road_*.md")) if status(d) == "Active"]
    return active[-1] if active else pinned


def repo_root(path):
    """Main checkout of the git repo holding path (a linked worktree maps to its main repo), or ""."""
    import subprocess
    r = subprocess.run(["git", "-C", str(path), "rev-parse", "--path-format=absolute", "--git-common-dir"],
                       capture_output=True, text=True, check=False)
    if r.returncode != 0 or not r.stdout.strip():
        return ""
    common = os.path.realpath(r.stdout.strip())
    return os.path.dirname(common) if os.path.basename(common) == ".git" else common


def repo_project(path, home=None):
    """The projects.yaml entry of the registered repo holding path, or None."""
    root = repo_root(path)
    if not root:
        return None
    for p in registry(home).get("projects") or []:
        if isinstance(p, dict) and p.get("path") and os.path.realpath(p["path"]) == root:
            return p
    return None


def commit_format(path, home=None):
    """Team commit format of the registered repo holding path ("" = the owner's type[SCOPE] format).
    Any non-empty `commit_format` in projects.yaml (a format string, or `team`) switches the hook to deny-list only."""
    p = repo_project(path, home)
    return str((p or {}).get("commit_format") or "").strip()


def machine_dir(home=None):
    """Machine state (JSON, caches, locks, queues, handoffs, renders): always local/state."""
    from pathlib import Path
    return Path(home or data_home()) / "local" / "state"


def crow_dir(reg=None, home=None):
    """Vault folder for owner-facing notes (vault.path / vault.crow_dir), or None when unset.
    With the vault brick off: CROW_HOME/notes."""
    from pathlib import Path
    if not brick_on("vault", home):
        return Path(home or data_home()) / "notes"
    reg = registry(home) if reg is None else reg
    vault = reg.get("vault") or {}
    name = vault.get("crow_dir")
    if not name:
        return None
    path = Path(os.path.expanduser(str(name)))
    if not path.is_absolute() and vault.get("path"):
        path = Path(vault["path"]) / path
    return path


def crow_path(kind, reg=None, home=None):
    """Path of an owner-facing note kind: in the vault crow folder when set, else the legacy local/state name."""
    vault_name, legacy = NOTES[kind]
    notes = crow_dir(reg, home)
    return notes / vault_name if notes else machine_dir(home) / legacy


def rollup_path(week, reg=None, home=None):
    """Weekly rollup file for an ISO week label like 2026-W45."""
    root = crow_path("rollups", reg, home)
    return root / (f"{week} rollup.md" if crow_dir(reg, home) else f"{week}.md")


def profiles_dir(env=None):
    """cdx profiles dir: CDX_PROFILES, else CDX_HOME/profiles, else ~/.cdx/profiles."""
    env = os.environ if env is None else env
    if env.get("CDX_PROFILES"):
        return os.path.expanduser(env["CDX_PROFILES"])
    root = env.get("CDX_HOME") or os.path.join(real_home(), ".cdx")
    return os.path.join(os.path.expanduser(root), "profiles")


CDX_AGENT_STATES = ("working", "waiting", "done", "failed", "limit")


def cdx_agents_dir(env=None):
    """Where cdx hooks keep agent state (`cdx agents`): next to the profiles dir, under state/agents."""
    return os.path.join(os.path.dirname(profiles_dir(env).rstrip("/")), "state", "agents")


def _json_file(path):
    try:
        with open(path) as fh:
            doc = json.load(fh)
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) else None


def cdx_agent_record(account, launcher_pid, env=None):
    """The cdx state record of one launch (`cdx launch` pid, CDX_AGENT_PID in the agent's env), or None.

    cdx writes launches/<account>@<pid>.json per launch and <account>.json for the latest one;
    a record from another launch of the same account does not count.
    """
    if not account or not str(launcher_pid or "").isdigit() or os.path.basename(account) != account:
        return None
    base = cdx_agents_dir(env)
    for path in (os.path.join(base, "launches", f"{account}@{launcher_pid}.json"), os.path.join(base, f"{account}.json")):
        rec = _json_file(path)
        if rec and str(rec.get("pid")) == str(launcher_pid) and rec.get("state") in CDX_AGENT_STATES:
            return rec
    return None


def cdx_limit_records(env=None):
    """Account records cut on a usage limit (state limit, or ended while on limit) with their reset."""
    base = cdx_agents_dir(env)
    out = []
    try:
        names = sorted(os.listdir(base))
    except OSError:
        return out
    for name in names:
        rec = _json_file(os.path.join(base, name)) if name.endswith(".json") else None
        if rec and rec.get("state") == "limit":
            out.append(rec)
    return out


def cdx_reset_epoch(value, ref=None):
    """A cdx reset time as epoch seconds: epoch, ISO, or the status row's "Dec 8 07:00" (local, next one)."""
    from datetime import datetime, timedelta
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return int(value)
    text = str(value).strip()
    if text.isdigit():
        return int(text)
    try:
        dt = datetime.fromisoformat(text)
        return int((dt if dt.tzinfo else dt.astimezone()).timestamp())
    except ValueError:
        pass
    ref = ref or datetime.now().astimezone()
    for fmt in ("%b %d %H:%M", "%H:%M"):
        try:
            t = datetime.strptime(text, fmt)
        except ValueError:
            continue
        dt = ref.replace(month=t.month, day=t.day, hour=t.hour, minute=t.minute, second=0, microsecond=0) \
            if fmt != "%H:%M" else ref.replace(hour=t.hour, minute=t.minute, second=0, microsecond=0)
        if dt < ref - timedelta(hours=1):  # already past: the next one (tomorrow, next year)
            dt = dt + timedelta(days=1) if fmt == "%H:%M" else dt.replace(year=dt.year + 1)
        return int(dt.timestamp())
    return None


def launch_session(launcher_pid, proc="/proc"):
    """(pid, Claude's session meta) of the live agent launched by cdx pid launcher_pid (CDX_AGENT_PID), or (None, None)."""
    for pid in crow_proc.pids(proc):
        if crow_proc.environ(pid, proc).get("CDX_AGENT_PID") != str(launcher_pid):
            continue
        meta = session_meta(pid, proc)
        if meta and meta.get("sessionId"):
            return pid, meta
    return None, None


@functools.cache
def _cdx_sessions(all_profiles, path_env):
    """Rows of `cdx sessions [--all] --json`, or None when cdx is missing or fails (path_env keys the cache)."""
    cmd = ["cdx", "sessions", "--json"] + (["--all"] if all_profiles else [])
    try:
        r = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=20)
        doc = json.loads(r.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    rows = doc.get("sessions") if isinstance(doc, dict) and doc.get("ok") else None
    return tuple(rows) if isinstance(rows, list) else None


def cdx_sessions(all_profiles=False):
    """cdx session rows (session, provider, active, pid, cwd, conversation_id, profile_dir, transcripts_dir)."""
    return list(_cdx_sessions(all_profiles, os.environ.get("PATH", "")) or [])


def _layout_profile(profiles, name):
    """Fallback for cdx < 0.23 or no cdx: the claude-home layout cdx used so far."""
    return {"name": name, "provider": "claude", "profile_dir": os.path.join(profiles, name),
            "transcripts_dir": os.path.join(profiles, name, "claude-home", ".claude", "projects")}


def _layout_profiles(profiles):
    if not os.path.isdir(profiles):
        return []
    return [_layout_profile(profiles, n) for n in sorted(os.listdir(profiles))
            if not n.startswith(".") and os.path.isdir(os.path.join(profiles, n))]


def cdx_profiles(profiles=None):
    """cdx profiles under the profiles dir: name, provider, profile_dir, transcripts_dir.

    Read from `cdx sessions --all --json`. Only rows whose profile_dir sits in `profiles` count,
    so a temp profiles dir never mixes with the real ones; none at all falls back to the layout."""
    profiles = profiles or profiles_dir()
    root = os.path.realpath(profiles)
    out = [{"name": r["session"], "provider": r.get("provider") or "claude", "profile_dir": r["profile_dir"],
            "transcripts_dir": r["transcripts_dir"]}
           for r in cdx_sessions(all_profiles=True)
           if r.get("session") and r.get("profile_dir") and r.get("transcripts_dir")
           and os.path.realpath(os.path.dirname(r["profile_dir"])) == root]
    return sorted(out, key=lambda p: p["name"]) or _layout_profiles(profiles)


def account_transcripts_dir(account, profiles=None):
    """Transcripts dir of one account (the layout path when cdx does not list it, which may not exist yet)."""
    profiles = profiles or profiles_dir()
    p = next((p for p in cdx_profiles(profiles) if p["name"] == account), None)
    return (p or _layout_profile(profiles, account))["transcripts_dir"]


def transcript_dirs(profiles=None, provider="claude"):
    """(account, transcripts_dir) for every cdx profile of `provider` whose transcripts dir exists."""
    return [(p["name"], p["transcripts_dir"]) for p in cdx_profiles(profiles)
            if p["provider"] == provider and os.path.isdir(p["transcripts_dir"])]


def find_transcripts(session_id, profiles=None, codex=False):
    """(account, path) of every Claude transcript named <session_id>.jsonl in any cdx profile.
    With codex, also the Codex rollouts (<sessions>/YYYY/MM/DD/rollout-<time>-<session_id>.jsonl)."""
    hits = []
    for acct, base in transcript_dirs(profiles):
        for slug in sorted(os.listdir(base)):
            path = os.path.join(base, slug, session_id + ".jsonl")
            if os.path.isfile(path):
                hits.append((acct, path))
    if codex and re.fullmatch(r"[A-Za-z0-9_-]+", session_id):
        for acct, base in transcript_dirs(profiles, "codex"):
            hits += [(acct, p) for p in sorted(glob.glob(os.path.join(base, "**", f"rollout-*-{session_id}.jsonl"),
                                                         recursive=True))]
    return hits


def claude_transcripts(profiles=None):
    """(account, path) for every top-level Claude transcript in every cdx profile."""
    for acct, base in transcript_dirs(profiles):
        for slug in sorted(os.listdir(base)):
            d = os.path.join(base, slug)
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if f.endswith(".jsonl"):
                    yield acct, os.path.join(d, f)


def _json_objects(text):
    """Objects from a JSON document, a JSON array or JSON lines; other lines are skipped."""
    try:
        doc = json.loads(text)
        docs = doc if isinstance(doc, list) else [doc]
    except ValueError:
        docs = []
        for line in text.splitlines():
            try:
                docs.append(json.loads(line))
            except ValueError:
                continue
    return [d for d in docs if isinstance(d, dict)]


def final_text(text, provider="claude"):
    """Final message of a cdx run's stdout. Claude: the `result` envelope. Codex: the last
    agent_message event (`item.completed` or the older `msg` shape). Other output: its tail."""
    objs = _json_objects(text)
    found = None
    for o in objs:
        if provider == "claude" and o.get("type") == "result":
            found = o.get("result")
        elif provider == "codex":
            item = o.get("item") if o.get("type") == "item.completed" else o.get("msg")
            if isinstance(item, dict) and item.get("type") == "agent_message":
                found = item.get("text") or item.get("message")
    return found if found else text[-4000:]


def closest_name(name, names):
    """The registered name a mistyped one most likely meant: a name containing it, else the nearest spelling."""
    low = name.lower()
    hits = [n for n in names if low and low in n.lower()]
    if hits:
        return min(hits, key=len)
    near = difflib.get_close_matches(low, names, n=1, cutoff=0.6)
    return near[0] if near else None


def codex_messages(text):
    """Every agent_message text of a Codex run's stdout, in order."""
    out = []
    for o in _json_objects(text):
        item = o.get("item") if o.get("type") == "item.completed" else o.get("msg")
        if isinstance(item, dict) and item.get("type") == "agent_message" and (item.get("text") or item.get("message")):
            out.append(item.get("text") or item.get("message"))
    return out


# ---------- providers ----------

PROVIDERS = ("claude", "codex")
CLAUDE_MODEL = re.compile(r"^(claude|opus|sonnet|haiku|fable)", re.IGNORECASE)
CODEX_MODEL = re.compile(r"^(gpt|o\d|codex)", re.IGNORECASE)
# Read first by a provider that does not load CLAUDE.md or @imports itself.
READ_FIRST = ("share/agent-rules.md", "CLAUDE.md", "AGENTS.md", "LOGICS.md", "local/owner-prefs.md",
              "local/context.md", "local/memory/MEMORY.md")


def provider_of(account, status=None):
    """Provider of a cdx account (claude when cdx does not say)."""
    if status is None:
        try:
            r = subprocess.run(["cdx", "status", "--cached", "--json"], check=False, capture_output=True, text=True,
                               env=cdx_env())
            status = json.loads(r.stdout).get("rows", [])
        except (OSError, ValueError):
            status = []
    row = next((x for x in status if x.get("session_name") == account), {})
    return row.get("provider") if row.get("provider") in PROVIDERS else "claude"


def check_model(provider, model):
    """Refuse a model name that belongs to the other provider; return None when fine."""
    if model and provider == "codex" and CLAUDE_MODEL.match(model):
        return f"model '{model}' is a Claude model; the account runs Codex"
    if model and provider == "claude" and CODEX_MODEL.match(model):
        return f"model '{model}' is a Codex model; the account runs Claude"
    return None


def read_first(hub, cwd=None):
    """Instruction files Codex must read first (it does not follow CLAUDE.md or @imports)."""
    refs = [os.path.join(hub, f) for f in READ_FIRST if os.path.exists(os.path.join(hub, f))]
    if cwd and os.path.realpath(cwd) != os.path.realpath(hub):
        refs += [os.path.join(cwd, f) for f in ("AGENTS.md", "CLAUDE.md") if os.path.exists(os.path.join(cwd, f))]
    return refs


def skill_file(hub, name):
    for d in (".claude/skills", "skills", "local/skills"):
        p = os.path.join(hub, d, name, "SKILL.md")
        if os.path.exists(p):
            return p
    return None


def oneshot_prompt(provider, hub, skill, args=""):
    """Prompt that runs a hub skill. Claude takes the slash command; Codex gets the skill file
    and the read-first list. Exits when Codex has no skill file to follow."""
    if provider == "claude":
        return f"/{skill} {args}".strip()
    path = skill_file(hub, skill)
    if not path:
        sys.exit(f"crow: no skill file for '{skill}' under {hub}; Codex cannot run it")
    refs = ", ".join(read_first(hub))
    return (f"Read these files first: {refs}. Then read {path} and follow it as the `{skill}` skill. "
            f"{args}").strip()


HEADLESS_PERMISSIONS = ("default", "full")


def permission(provider, env=None):
    """cdx permission for headless runs, fresh or continued: `permission` in local/headless.json, else default.
    In default mode Claude runs only the kind's sandbox allowlist; Codex keeps writes in the workspace, no network.
    Same value for both providers. Exits on an unreadable file or an unknown value."""
    path = os.path.join(data_home(env), "local", "headless.json")
    try:
        with open(path) as fh:
            value = json.load(fh).get("permission", "default")
    except FileNotFoundError:
        return "default"
    except (OSError, ValueError, AttributeError) as e:
        sys.exit(f"crow: {path}: {e}")
    if value not in HEADLESS_PERMISSIONS:
        sys.exit(f"crow: {path}: permission must be one of {', '.join(HEADLESS_PERMISSIONS)}, not {value!r}")
    return value


def hub_session_refusal(provider):
    """Why an interactive hub session cannot run on this provider (None when it can)."""
    if provider == "codex":
        return ("the hub guard (crow-hub-guard) is a Claude hook; an interactive Codex hub session would run "
                "unguarded. Use a Claude account, or `crow open <project>` for repo work.")
    return None


# ---------- keyring (secret-tool, attributes service + user) ----------

def secret_lookup(service, user=None):
    """Value stored for service (and user), "" when missing or the keyring is unreachable."""
    args = ["secret-tool", "lookup", "service", service] + (["user", user] if user else [])
    try:
        r = subprocess.run(args, check=False, capture_output=True, text=True)
    except OSError:
        return ""
    return r.stdout.rstrip("\n") if r.returncode == 0 else ""


def secret_store(service, user, value, label):
    """Store value on stdin (never argv); True on success."""
    args = ["secret-tool", "store", "--label", label, "service", service, "user", user]
    try:
        return subprocess.run(args, check=False, input=value, capture_output=True, text=True).returncode == 0
    except OSError:
        return False


def secret_clear(service, user):
    args = ["secret-tool", "clear", "service", service, "user", user]
    try:
        return subprocess.run(args, check=False, capture_output=True, text=True).returncode == 0
    except OSError:
        return False


def secret_items(service=None):
    """Keyring items as dicts (label, created, modified, service, user), values dropped.
    Without service: every generic item that carries a service attribute."""
    query = ["service", service] if service else ["xdg:schema", "org.freedesktop.Secret.Generic"]
    try:
        # secret-tool prints attributes on stderr: one pipe keeps each item's lines together.
        r = subprocess.run(["secret-tool", "search", "--all", *query], check=False, stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, text=True)
    except OSError:
        return []
    items, cur = [], None
    for line in r.stdout.splitlines():
        if line.startswith("["):
            cur = {}
            items.append(cur)
            continue
        key, sep, val = line.partition(" = ")
        if cur is None or not sep or key == "secret":
            continue
        if key in ("label", "created", "modified"):
            cur[key] = val
        elif key.startswith("attribute."):
            cur[key[len("attribute."):]] = val
    return [i for i in items if i.get("service")]


# ---------- account picking (limits, policies, shared-account caps) ----------

NEARLY_OUT_PCT = 95   # 5h use at which crow stops starting new runs on an account
AUTO_FALLBACK_PCT = 90  # every `use` account past this: a `fallback: auto` account needs no OK


def used_pct(row, key):
    """Points used of a cdx status window (remaining_5h_pct / remaining_week_pct), None when unknown."""
    left = (row or {}).get(key)
    return None if left is None else 100 - left


def fresh_row(row, now):
    """A cdx status row with every window whose reset time has passed counted as full again:
    a cached sample read just after a reset still shows the old window."""
    if not row:
        return row
    out = dict(row)
    for key, at in (("remaining_5h_pct", "reset_5h_at_iso"), ("remaining_week_pct", "reset_week_at_iso")):
        left = minutes_to(row.get(at), now)
        if left is not None and left < 0 and out.get(key) is not None:
            out[key] = 100
    return out


QUOTA_FRESHNESS_SECONDS = 600  # cdx's default `quota_freshness_seconds` when the envelope does not say


def quota_freshness(row, now=None, limit=QUOTA_FRESHNESS_SECONDS):
    """How far a cdx status row's quota figures can be trusted: (state, reason).

    state is fresh, stale, auth_locked (a live session holds the account, a refresh cannot help) or unknown.
    cdx's `quota_fresh` / `quota_reason` decide; a cdx without them falls back to the age of `updated_at`
    against `limit` (cdx `quota_freshness_seconds`). A provider without quota (quota_fresh null) is unknown."""
    from datetime import datetime
    if not row:
        return "unknown", "unknown to cdx"
    if "quota_fresh" in row:
        q = row["quota_fresh"]
        if q is True:
            return "fresh", None
        if q is None:
            return "unknown", "no quota windows"
        reason = row.get("quota_reason") or "quota unavailable"
        windows = (row.get("quota_windows") or {}).values()
        if row.get("active") or any((w or {}).get("reason") == "auth_locked" for w in windows):
            return "auth_locked", f"{reason}, a live session holds the account"
        if row.get("remaining_5h_pct") is None and row.get("remaining_week_pct") is None:
            return "unknown", reason
        return "stale", reason
    at = row.get("updated_at")
    if not at:
        return "unknown", "no reading time"
    try:
        then = datetime.fromisoformat(str(at))
        now = now or datetime.now().astimezone()
        age = (now - then).total_seconds()
    except (TypeError, ValueError):
        return "unknown", "no reading time"
    if age < limit:
        return "fresh", None
    reason = f"reading is {int(age // 60)} min old"
    return ("auth_locked", f"{reason}, a live session holds the account") if row.get("active") else ("stale", reason)


def quota_untrusted(row, now=None, limit=QUOTA_FRESHNESS_SECONDS):
    """Why a pick must not trust this row's figures (stale, or cdx says unavailable), else None.
    auth_locked is reported, not skipped: the account is in use and its reading cannot be refreshed."""
    state, reason = quota_freshness(row, now, limit)
    if state == "stale" or (state == "unknown" and (row or {}).get("quota_fresh") is False):
        return f"quota {state}: {reason}"
    return None


def status_rows(mode=None):
    """`cdx status --json` rows by account name plus the envelope's quota_freshness_seconds.
    mode: None (default probes), "cached" or "fresh" (re-measure stale readings). ({}, limit) when cdx does not answer."""
    try:
        out = subprocess.run(["cdx", "status", *([f"--{mode}"] if mode else []), "--json"], check=False,
                             capture_output=True, text=True, timeout=120 if mode == "fresh" else 30, env=cdx_env()).stdout
        data = json.loads(out)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return {}, QUOTA_FRESHNESS_SECONDS
    rows = {r["session_name"]: r for r in data.get("rows") or [] if r.get("session_name")}
    return rows, data.get("quota_freshness_seconds") or QUOTA_FRESHNESS_SECONDS


def refresh_stale(rows, names, limit=QUOTA_FRESHNESS_SECONDS, fetch=None):
    """Rows with stale readings of the accounts in `names` re-measured (`cdx status --fresh`).
    auth_locked accounts are not refreshed. Accounts whose reading turned fresh carry `crow_refreshed: True`.
    fetch: status_rows stand-in for tests. Returns (rows, limit)."""
    stale = [n for n in names if quota_untrusted(rows.get(n), limit=limit)]
    if not stale:
        return rows, limit
    new, new_limit = (fetch or status_rows)("fresh")
    if not new:
        return rows, limit
    out = dict(rows)
    for n, r in new.items():
        r = dict(r)
        if n in stale and quota_freshness(r, limit=new_limit)[0] == "fresh":
            r["crow_refreshed"] = True
        out[n] = r
    return out, new_limit


def minutes_to(iso, now):
    if not iso:
        return None
    from datetime import datetime
    try:
        return (datetime.fromisoformat(iso) - now).total_seconds() / 60
    except ValueError:
        return None


def hard_block(row):
    """Why cdx cannot serve work on the account at all, else None."""
    if not row:
        return "unknown to cdx"
    if row.get("enabled") is False:
        return "disabled"
    if row.get("auth_status") not in (None, "authenticated"):
        return f"auth {row['auth_status']}"
    if row.get("remaining_5h_pct") == 0:
        return f"5h limit (resets {row.get('reset_5h_at')})"
    if row.get("remaining_week_pct") == 0:
        return f"weekly limit (resets {row.get('reset_week_at')})"
    return None


def cap_block(acct, row, now):
    """Why crow leaves a shared account alone (max_5h_pct / max_week_pct in accounts.yaml), else None.
    Past the 5h cap the account stays usable when its 5h window resets within free_5h_min minutes
    and the week is under its cap: nobody else is likely to need the rest of that window."""
    u5, uw = used_pct(row, "remaining_5h_pct"), used_pct(row, "remaining_week_pct")
    mx5, mxw = acct.get("max_5h_pct"), acct.get("max_week_pct")
    if mxw is not None and uw is not None and uw >= mxw:
        return f"week {uw}% used, crow's cap is {mxw}%"
    if mx5 is not None and u5 is not None and u5 >= mx5:
        left = minutes_to((row or {}).get("reset_5h_at_iso"), now)
        free = acct.get("free_5h_min")
        if free and left is not None and 0 <= left <= free:
            return None
        return f"5h {u5}% used, crow's cap is {mx5}% (resets {(row or {}).get('reset_5h_at')})"
    return None


DAY_MOVE_MIN = 60  # daytime: a reset further away than this moves the run to the next account


def limit_policy(context, left_min, has_target):
    """What to do with a run cut by a usage limit: ("wait", reason) or ("move", reason).
    afk (night batch): always wait for the reset on the same account, a long wait is fine.
    day (default): restart cold on the next allowed account when the reset is more than DAY_MOVE_MIN
    away and one is free; otherwise wait. left_min None means the reset time is unknown."""
    left = "unknown" if left_min is None else f"{round(left_min)} min"
    if context == "afk" and not (left_min is None and has_target):  # unknown reset (weekly limit): move if possible
        return "wait", f"afk run: waits for the reset ({left}) on the same account"
    if left_min is not None and left_min <= DAY_MOVE_MIN:
        return "wait", f"day run: reset in {left}, within {DAY_MOVE_MIN} min, waits"
    if has_target:
        return "move", f"day run: reset in {left}, over {DAY_MOVE_MIN} min, restarts on the next account"
    return "wait", f"day run: reset in {left} but no account is free, waits"


LIMIT_KEYS = ("scopes", "min_room", "max_runs", "max_live", "weekend", "free_reset_until")  # what crow_limits.check reads of an account


def pick_accounts(accts, rows, current, now, scope=None, limit=QUOTA_FRESHNESS_SECONDS):
    """Every allowed account with its state and the targets crow may pick.

    scope (registry scope or `hub`): when any account carries a `scopes` map, an account without a rank
    for it, or under its `scope_min_room` for it, gets a `scope_skip` reason and is never picked.
    `min_room` (per account, default from the top of accounts.yaml) does the same for any scope.

    accts: crow-accounts json entries; rows: cdx status rows by name. Returns
    {current, current_blocked, accounts[], auto_target, recommended}: auto_target needs no OK
    (policy use, or `fallback: auto` once every use account is blocked or past AUTO_FALLBACK_PCT);
    recommended is the best unblocked account, ask-first included.
    Each account carries freshness / freshness_reason (quota_freshness) and quota_skip: a stale or
    unavailable reading is never picked (refresh_stale first); auth_locked stays pickable and says so."""
    out = []
    scoped = bool(scope) and any(a.get("scopes") for a in accts)
    for a in accts:
        if a["policy"] == "never":
            continue
        raw = rows.get(a["name"])
        fresh_state, fresh_why = quota_freshness(raw, now, limit) if raw else (None, None)
        quota_skip = quota_untrusted(raw, now, limit) if raw else None
        row = fresh_row(raw, now)
        rank, skip = 0, None
        left = min((row or {}).get("remaining_5h_pct") or 0, (row or {}).get("remaining_week_pct") or 0)
        if scoped:
            rank = (a.get("scopes") or {}).get(scope)
            floor = (a.get("scope_min_room") or {}).get(scope)
            if rank is None:
                skip = f"no rank for scope {scope}"
            elif floor is not None and left < floor:
                skip = f"{left}% left, under the {floor}% minimum for scope {scope}"
        # min_room: a floor for every scope (and no scope), so an account nearly out is never picked.
        floor = a.get("min_room")
        if not skip and row and floor is not None and left < floor:
            skip = f"{left}% left, under the {floor}% minimum"
        out.append({"name": a["name"], "policy": a["policy"], "fallback": a.get("fallback"),
                    "priority": a.get("priority") or 0, "rank": rank, "scope_skip": skip,
                    **{k: a.get(k) for k in LIMIT_KEYS},
                    "freshness": fresh_state, "freshness_reason": fresh_why, "quota_skip": quota_skip,
                    "refreshed": bool((raw or {}).get("crow_refreshed")),
                    "current": a["name"] == current,
                    "blocked": hard_block(row) or cap_block(a, row, now),
                    "used_5h_pct": used_pct(row, "remaining_5h_pct"), "used_week_pct": used_pct(row, "remaining_week_pct"),
                    "remaining_5h_pct": (row or {}).get("remaining_5h_pct"),
                    "remaining_week_pct": (row or {}).get("remaining_week_pct"),
                    "reset_5h_at": (row or {}).get("reset_5h_at"), "reset_5h_at_iso": (row or {}).get("reset_5h_at_iso"),
                    "reset_week_at": (row or {}).get("reset_week_at"),
                    "reset_week_at_iso": (row or {}).get("reset_week_at_iso")})
    uses = [a for a in out if a["policy"] == "use"]
    uses_spent = all(a["blocked"] or (a["used_5h_pct"] or 0) >= AUTO_FALLBACK_PCT for a in uses)
    for a in out:
        a["auto_ok"] = a["policy"] == "use" or (a["fallback"] == "auto" and a["policy"] == "ask-first" and uses_spent)
    cur = next((a for a in out if a["current"]), None)
    nearly_out = bool(cur and (cur["used_5h_pct"] or 0) >= NEARLY_OUT_PCT)
    return {"current": current, "current_blocked": (cur["blocked"] if cur else hard_block(rows.get(current)))
            or (f"5h {cur['used_5h_pct']}% used" if nearly_out else None),
            "accounts": out, **pick_targets(out)}


def pick_targets(accounts):
    """{auto_target, recommended} of pick_accounts rows."""
    usable = [a for a in accounts
              if not a["blocked"] and not a["current"] and not a["scope_skip"] and not a["quota_skip"]]
    usable.sort(key=lambda a: (a["policy"] != "use", a["rank"], not a["auto_ok"], -a["priority"],
                               -min(a["remaining_5h_pct"] or 0, a["remaining_week_pct"] or 0)))
    return {"auto_target": next((a["name"] for a in usable if a["auto_ok"]), None),
            "recommended": usable[0]["name"] if usable else None}


def held_state(st, name, why):
    """st with one account held back for a reason, so the next pick lands elsewhere (item_526)."""
    rows = [{**a, "blocked": a["blocked"] or why} if a["name"] == name else a for a in st["accounts"]]
    cur = why if name == st["current"] else None
    return {**st, "accounts": rows, "current_blocked": st["current_blocked"] or cur, **pick_targets(rows)}


def background_state(st):
    """st for a run nobody named an account for: an ask-first account is no target, `fallback: auto` or not (item_526)."""
    asked = {a["name"] for a in st["accounts"] if a.get("policy") == "ask-first"}
    if not asked or not st.get("auto_target"):
        return st
    rows = [{**a, "auto_ok": False} if a["name"] in asked else a for a in st["accounts"]]
    target = st["auto_target"] if st["auto_target"] not in asked else pick_targets(rows)["auto_target"]
    return {**st, "accounts": rows, "auto_target": target}


def without_fallback(st, keep=()):
    """st with the `fallback: auto` accounts held back, unless every other `use` account is out on quota: blocked,
    under a floor for the scope, without a trusted reading or past AUTO_FALLBACK_PCT. Read it on the state as
    measured, before held_state: an account whose run slots are full still has quota. keep: accounts left alone."""
    if not any(a.get("fallback") == "auto" for a in st["accounts"]):
        return st
    others = [a for a in st["accounts"] if a["policy"] == "use" and a.get("fallback") != "auto"]
    if all(a["blocked"] or a["scope_skip"] or a["quota_skip"] or (a["used_5h_pct"] or 0) >= AUTO_FALLBACK_PCT
           for a in others):
        return st
    for a in st["accounts"]:
        if a.get("fallback") == "auto" and a["name"] not in keep:
            st = held_state(st, a["name"], f"fallback account: the others are not past {AUTO_FALLBACK_PCT}%")
    return st


ACCOUNT_POLICIES = ("use", "ask-first", "never")


def account_policies(path=None):
    """{name: policy as written} for the accounts local/accounts.yaml lists; None when the file is missing or unreadable."""
    import yaml
    path = path or os.path.join(data_home(), "local", "accounts.yaml")
    try:
        with open(path, encoding="utf-8") as fh:
            cfg = yaml.safe_load(fh) or {}
    except (OSError, yaml.YAMLError):
        return None
    return {a["name"]: a.get("policy") for a in cfg.get("accounts") or [] if isinstance(a, dict) and a.get("name")}


def row_policy(row, listed):
    """Policy of a cdx status row: use, ask-first, never, or None (unlisted, or unknown without accounts.yaml).
    listed: account_policies(). Same rule as crow-accounts: cdx's own policy first, then accounts.yaml, else never."""
    if listed is not None and row.get("session_name") not in listed:
        return None
    pol = row.get("policy") or (listed or {}).get(row.get("session_name"))
    if pol in ACCOUNT_POLICIES:
        return pol
    return None if listed is None else "never"


def account_state(current=None, cached=False, scope=None):
    """pick_accounts on live data: crow-accounts json and `cdx status` (--cached for hooks).
    Live reads re-measure the allowed accounts whose reading is stale (refresh_stale); cached reads
    never probe, so a stale account there is skipped with its reason."""
    from datetime import datetime
    bin_dir = os.path.dirname(os.path.realpath(__file__))
    accts = json.loads(subprocess.run([sys.executable, os.path.join(bin_dir, "crow-accounts"), "json"], check=False, capture_output=True,
                                      text=True, timeout=30).stdout)
    current = current or os.environ.get("CDX_SESSION_NAME") or os.environ.get("CROW_SESSION_ACCOUNT") or os.environ.get("CROW_ACCOUNT") or accts.get("default")
    rows, limit = status_rows("cached" if cached else None)
    if not cached:
        rows, limit = refresh_stale(rows, [a["name"] for a in accts["accounts"] if a["policy"] != "never"], limit)
    return {**pick_accounts(accts["accounts"], rows, current, datetime.now().astimezone(), scope, limit),
            "limits": accts.get("limits"), "problems": accts.get("problems") or []}


def room(a):
    """Quota left on an account row of pick_accounts: the smaller of its 5h and weekly windows."""
    return min(a["remaining_5h_pct"] or 0, a["remaining_week_pct"] or 0)


# Launch scope (item_473): the scope an account pick uses, and where it came from.
LAUNCH_SCOPES = ("work", "personal", "hub")
# Work rituals and skills: started from the hub they pick by work scope, whatever the hub's registry scope.
WORK_SKILLS = ("mgmt-weekly", "review-threads", "weekly", "daily", "review")
_WORK_SKILL_RE = re.compile(
    r"(?<![\w/-])/(?:" + "|".join(map(re.escape, WORK_SKILLS)) + r")(?![\w-])"
    r"|\b(?:" + "|".join(map(re.escape, WORK_SKILLS)) + r") (?:skill|slides)\b"
    r"|\bskill (?:" + "|".join(map(re.escape, WORK_SKILLS)) + r")(?![\w-])", re.IGNORECASE)


def work_skill_task(text):
    """True when a task starts a work ritual or skill: `/weekly`, `the review-threads skill`, `weekly slides`."""
    return bool(text and _WORK_SKILL_RE.search(text))


def registry_project(projects, name):
    """Registry entry by name or alias, through its `planning` target; None when unknown."""
    p = next((p for p in projects if p.get("name") == name or name in (p.get("aliases") or [])), None)
    if p and p.get("planning"):
        p = next((q for q in projects if q.get("name") == p["planning"]), p)
    return p


def launch_scope(projects, name, text="", override=None, hub_path=None):
    """(scope, source) of a launch in a project. source: override (--scope), work skill (a work ritual
    or skill started in the hub checkout), registry (the project's entry, or an override equal to it);
    ("", "") when unknown."""
    p = registry_project(projects, name)
    if override:
        if override not in LAUNCH_SCOPES:
            raise ValueError(f"scope must be one of {', '.join(LAUNCH_SCOPES)}, not '{override}'")
        return override, "registry" if override == (p or {}).get("scope") else "override"
    is_hub = name == "hub" or bool(p and hub_path and os.path.realpath(p.get("path") or "") == os.path.realpath(hub_path))
    if is_hub and work_skill_task(text):
        return "work", "work skill"
    return ((p or {}).get("scope") or ""), ("registry" if (p or {}).get("scope") else "")


def scope_label(scope, source=None):
    """`scope work (override)`: how a pick or a refusal names its scope."""
    return f"scope {scope}" + (f" ({source})" if source else "") if scope else ""


PICK_FACTORS = ("policy", "scope rank", "live session", "policy", "priority", "room", "name")


def launch_pick(state, busy, default):
    """Account for an interactive launch (crow open, term, handoff).

    state: pick_accounts output with no current account; busy: names with a live cdx session.
    Returns {account, ask, busy, skipped, factor}: account is None when none has room; ask is True when
    it is an ask-first account the owner must OK; busy is True when it already runs a session; factor
    names what decided the pick. Order (same as `cdx select` without a scope): policy use first, scope
    rank (state built with a scope), free before live-session accounts to spread load, ask-first last,
    cdx priority, room. A live session is not a block (cdx runs several per account), only a lower rank.
    The default stays the pick while it is free, policy use, under NEARLY_OUT_PCT and not outranked by
    scope rank or cdx priority."""
    skipped, ok = [], []
    for a in state["accounts"]:
        why = a["blocked"] or a.get("scope_skip") or a.get("quota_skip")
        if not why and a["policy"] == "use" and (a["used_5h_pct"] or 0) >= NEARLY_OUT_PCT:
            why = f"5h {a['used_5h_pct']}% used"
        (skipped.append({"name": a["name"], "why": why}) if why else ok.append(a))

    def parts(a):
        return (a["policy"] != "use", a.get("rank") or 0, a["name"] in busy, not a["auto_ok"],
                -(a.get("priority") or 0), -room(a), a["name"])
    ok.sort(key=parts)
    dflt = next((a for a in ok if a["name"] == default and a["policy"] == "use" and a["name"] not in busy
                 and parts(a)[:2] == parts(ok[0])[:2] and parts(a)[4] == parts(ok[0])[4]), None)
    top = dflt or (ok[0] if ok else None)
    factor = None
    if dflt:
        factor = "default"
    elif top:
        nxt = ok[1] if len(ok) > 1 else None
        factor = "only candidate" if not nxt else next(
            (PICK_FACTORS[i] for i, (x, y) in enumerate(zip(parts(top), parts(nxt))) if x != y), "name")
    return {"account": top and top["name"], "ask": bool(top and not top["auto_ok"]),
            "busy": bool(top and top["name"] in busy), "room": top and room(top), "factor": factor,
            "quota_note": top and pick_quota_note(top),
            "skipped": skipped + [{"name": n, "why": "live session"} for n in sorted(busy)
                                  if top and n != top["name"] and any(a["name"] == n for a in ok)]}


def dispatch_pick(st, default, scope=None):
    """Account a background dispatch lands on (crow-runs dispatch without --account), from pick_accounts
    state built with default as current. Returns {account, how, why}: account None when the dispatch is
    refused; how says what decided it (scope, default, auto); why is the refusal reason."""
    if scope and any(x.get("scope_skip") is not None or x.get("rank") for x in st["accounts"]):
        # ranks in accounts.yaml: the scope pick, as for an interactive launch (policy use only, no asking)
        p = launch_pick(st, set(), default)
        if p["account"] and not p["ask"]:
            return {"account": p["account"], "how": "scope", "factor": p["factor"], "quota_note": p.get("quota_note"),
                    "why": None}
    if not st["current_blocked"]:
        return {"account": default, "how": "default", "why": None}
    if st["auto_target"]:
        return {"account": st["auto_target"], "how": "auto", "why": f"{default} is out ({st['current_blocked']})"}
    rec = st["recommended"]
    return {"account": None, "how": None, "recommended": rec,
            "why": f"{default} is out ({st['current_blocked']}). " +
                   (f"{rec} is free but needs the owner's OK: rerun with --account {rec} once given."
                    if rec else "No allowed account is free; wait for the reset.")}


def free_at(a):
    """When a pick_accounts row can take work again (RFC 3339), None when it already can or nobody knows:
    the weekly reset for a weekly block, else the 5h reset."""
    why = a.get("blocked") or a.get("scope_skip") or ""
    if not why:
        return None
    if "week" in why:
        return a.get("reset_week_at_iso")
    return a.get("reset_5h_at_iso")


def pick_quota_note(a):
    """What the `crow: using` line says about the quota reading a pick relied on, else None (fresh)."""
    if a.get("refreshed"):
        return "quota refreshed before the pick"
    if a.get("freshness") in ("auth_locked", "stale") and a.get("freshness_reason"):
        return f"quota {a['freshness']}: {a['freshness_reason']}"
    return None


def live_sessions():
    """Names of cdx accounts with a live interactive session (`cdx sessions --json`)."""
    return set(session_counts())


def session_counts():
    """{account: live interactive sessions} (`cdx sessions --json`)."""
    try:
        out = subprocess.run(["cdx", "sessions", "--json"], check=False, capture_output=True, text=True, timeout=30).stdout
        return Counter(s["session"] for s in json.loads(out).get("sessions") or [] if s.get("active") and s.get("session"))
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return Counter()


# ---------- headless run flags (req_017 levers 3, 4, 7, 16) ----------

CLAUDE_MODEL_IDS = {"opus": "claude-opus-5-6", "sonnet": "claude-sonnet-5-6", "haiku": "claude-haiku-5-5",
                    "fable": "claude-fable-5-2"}
# List prices (USD per million tokens) of models cdx's own table may lack. Runs carry them in PRICES_ENV:
# cdx stops a budgeted run whose model it cannot price (budget_unverifiable).
# The previous default models stay listed: open sessions and past transcripts still name them.
# Haiku 5.5: the rate for prompts up to 100K tokens; longer prompts list at 5x and are not split out.
PRICES_ENV = "CDX_TOKEN_PRICES"
EXTRA_PRICES = {
    "claude-opus-5-6": {"input": 4.0, "output": 20.0, "cache_read": 0.20},
    "claude-sonnet-5-6": {"input": 2.0, "output": 10.0, "cache_read": 0.10},
    "claude-fable-5-2": {"input": 8.0, "output": 40.0, "cache_read": 0.20},
    "claude-haiku-5-5": {"input": 0.10, "output": 0.50, "cache_read": 0.01},
    "claude-opus-5-5": {"input": 4.0, "output": 20.0, "cache_read": 0.20},
    "claude-sonnet-5-5": {"input": 2.0, "output": 10.0, "cache_read": 0.10},
    "claude-fable-5-1": {"input": 10.0, "output": 50.0, "cache_read": 0.25},
}
# Kinds `crow dispatch` starts. Model, effort, budget, time cap, call cap and tools of each are in its kind file
# (share/kinds/<kind>.yaml, item_491), read through kind_settings(). Env CROW_<KIND>_BUDGET / _TIMEOUT_MIN / _CALL_CAP
# override (kind_env).
DISPATCH_KINDS = ("build", "review", "retro", "oneshot", "ritual")
# Old names, still accepted everywhere: old name -> (kind, profile). Ledger rows from before the rename hold them.
KIND_ALIASES = {"task": ("build", None), "mech": ("build", "mech")}


def canonical_kind(kind, profile=None):
    """(kind, profile) with an old kind name replaced; other names pass through."""
    new, prof = KIND_ALIASES.get(kind, (kind, None))
    return new, profile or prof


def kind_label(kind, profile=None):
    """How a kind is written on a command line: "build", or "build --profile mech"."""
    kind, profile = canonical_kind(kind, profile)
    return f"{kind} --profile {profile}" if profile else kind


def kind_settings(kind, profile=None):
    """The dispatch settings of a kind (kinds.dispatch_settings), old names included. Raises kinds.KindError.
    Loaded on use: a minimal engine (package install, crow update) has no share/ folder."""
    import kinds
    return kinds.dispatch_settings(*canonical_kind(kind, profile))


def kind_env_names(kind, profile, suffix):
    """Env names that override a setting, first match wins: CROW_BUILD_X then the older CROW_TASK_X; a profile
    has its own (CROW_MECH_X)."""
    kind, profile = canonical_kind(kind, profile)
    if profile:
        return [f"CROW_{profile.upper()}_{suffix}"]
    old = [k for k, v in KIND_ALIASES.items() if v == (kind, None)]
    return [f"CROW_{k.upper()}_{suffix}" for k in (kind, *old)]


def kind_env(env, kind, profile, suffix):
    """The value of the first override set in env (kind_env_names), or None."""
    return next((env[n] for n in kind_env_names(kind, profile, suffix) if env.get(n)), None)


# run.checkout "shared" in a kind file: the kind only reads the checkout (its outputs go to the vault or local/state),
# so it starts beside a run that holds it and may not commit or move it (SHARED_DENY, SHARED_ENV, item_431).
# run.isolate: the kind may run under `cdx run --isolate-workspace` (rw tree, or ro for review). retro and oneshot
# read host data (transcripts, vault) and never isolate.
# crow kinds that map to a cdx --kind (cdx knows assistant|code-review|retro; the rest keep its default).
CDX_KINDS = {"retro": "retro"}
# Headless traps: no background tasks (phantom results), no claude.ai connectors (~40k tokens of tool defs per call).
HEADLESS_ENV = {"CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1", "ENABLE_CLAUDEAI_MCP_SERVERS": "false"}

# Allowlist kinds (review, ritual, isolated and Codex runs) start in Claude's default permission mode and may use
# only their kind's tools. Free kinds (FREE_KINDS) run in bypass mode with the shared risky list only (item_448).
# Bash rules are prefixes (`Bash(git log:*)`), listed in the kind file's run block and share/kind-groups.yaml.
_ENGINE_BIN = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(__file__))), "bin")
# Denied for every kind: the shared risky list (share/risky-actions.json, item_448), each Bash prefix also as
# `rtk <prefix>`. A deny rule beats an allow rule, a hook's allow and bypass mode. Loaded on first use
# (crow_lib.RUN_DENY or run_deny()): a minimal engine (package install, crow update) has no share/ folder.
def run_deny(web=False):
    import crow_risky
    return crow_risky.deny_rules(run=True, web=web)


def __getattr__(name):
    if name == "RUN_DENY":
        return run_deny()
    raise AttributeError(name)
# Kinds that run in bypass mode (cdx --permission full) on Claude: everything but the risky list is allowed.
# The allowlist above still applies to review and ritual (read only) and to isolated runs.
FREE_KINDS = ("build", "retro", "oneshot")
RUN_GUARD = os.path.join(_ENGINE_BIN, "crow-run-guard")


def free_run(kind, provider, permission, isolate=False):
    """True when a run goes in bypass mode with the risky list only (Claude, a FREE_KINDS kind, not isolated)."""
    return provider == "claude" and canonical_kind(kind)[0] in FREE_KINDS and permission == "full" and not isolate


def run_guard_hook(write_roots, rm_roots):
    """The PreToolUse hook settings of a free run: crow-run-guard with its roots."""
    cmd = shlex.join(["python3", RUN_GUARD, *[a for r in write_roots for a in ("--write-root", r)],
                      *[a for r in rm_roots for a in ("--rm-root", r)]])
    return {"PreToolUse": [{"matcher": ".*", "hooks": [{"type": "command", "command": cmd, "timeout": 10}]}]}


def steer_hook(mission_dir):
    """The PostToolUse hook settings of a mission run: crow-run-guard shows the unread owner notes (item_495)."""
    cmd = shlex.join(["python3", RUN_GUARD, "--steer", os.path.realpath(mission_dir)])
    return {"PostToolUse": [{"matcher": ".*", "hooks": [{"type": "command", "command": cmd, "timeout": 10}]}]}


# A shared-checkout run never changes the checkout's git state: another run holds it (item_431).
_SHARED_DENY_GIT = ["git commit", "git rebase", "git switch", "git checkout", "git restore", "git stash",
                    "git reset", "git merge", "git cherry-pick", "git worktree", "git push"]
SHARED_DENY = [f"Bash({p}:*)" for c in _SHARED_DENY_GIT for p in (c, f"rtk {c}")]
# Set in a shared-checkout run's environment: bin/crow-precommit-check refuses its commits (any provider).
SHARED_ENV = "CROW_SHARED_CHECKOUT"


def shared_checkout(kind, flag=False):
    """True when a run of this kind (or one dispatched with --shared-checkout) only reads its checkout."""
    return bool(flag) or (canonical_kind(kind)[0] in DISPATCH_KINDS
                          and kind_settings(kind)["run"]["checkout"] == "shared")
# Env names a run never inherits: forge, cloud and other credentials. The provider login is cdx's own.
CREDENTIAL_ENV = re.compile(r"TOKEN|SECRET|PASSW|CREDENTIAL|API_?KEY|ACCESS_KEY|PRIVATE_KEY|^AWS_|^SSH_AUTH_SOCK$|"
                            r"^AZURE_CLIENT|^GOOGLE_APPLICATION_CREDENTIALS$")
# Env names a kind keeps although they match CREDENTIAL_ENV (owner-approved; none today).
RUN_KEEP_ENV = {}


def check_web(kind, spec=None):
    """Raise ValueError when a run with web access would also get an MCP server or keep a credential (item_492)."""
    k = spec or kind_settings(kind)["run"]
    if k["network"] != "web":
        return
    name = k.get("name") or kind
    if k["mcp"]:
        raise ValueError(f"kind {name}: run.mcp: a kind with network: web takes no MCP server")
    if kept := sorted({*RUN_KEEP_ENV.get(canonical_kind(kind)[0], ()), *RUN_KEEP_ENV.get(name, ())}):
        raise ValueError(f"kind {name}: network: web keeps no credential in its environment, got {', '.join(kept)}")


# Commands the RTK hook rewrites under another name (`rtk rewrite "cat f"` -> `rtk read f`).
# rg: rtk 0.x rewrites it to `rtk grep`, 1.x to `rtk rg`.
_RTK_ALIAS = {"cat": ["read"], "head": ["read"], "rg": ["grep", "rg"], "npx tsc": ["tsc"], "npx vitest": ["vitest"]}


def sandbox_allow(kind, spec=None):
    """The kind's allow rules. Each Bash prefix also appears as `rtk <prefix>`: the RTK hook rewrites commands first.
    spec (kinds.run_spec of a mission kind file, item_490) replaces the dispatch kind's own run block."""
    k = spec or kind_settings(kind)["run"]
    bash = list(dict.fromkeys(p for c in k["bash"] for p in (c, *(f"rtk {a}" for a in _RTK_ALIAS.get(c, [c])))))
    # `:*` matches only at a word boundary, so a prefix ending in "/" (a script folder) needs the glob form.
    return list(k["tools"]) + [f"Bash({c}*)" if c.endswith("/") else f"Bash({c}:*)" for c in bash] + \
        [f"mcp__{s}" for s in k["mcp"]]


def write_dir_allow(write_dir):
    """Allow rules that let a run edit files under write_dir only (Claude's //abs/path rule syntax)."""
    d = "/" + os.path.realpath(write_dir).rstrip("/")
    return [f"Edit({d}/**)", f"Write({d}/**)"]


def _dirs(write_dir):
    """write_dir as a list: one folder, several, or none."""
    return [] if not write_dir else [write_dir] if isinstance(write_dir, (str, os.PathLike)) else list(write_dir)


def sandbox_settings(kind, write_dir=None, bash=None, shared=False, guard=None, steer=None, spec=None):
    """Claude settings for a sandboxed run of this kind: its allow rules and the shared denials.
    With write_dir (one folder or a list), edits are also allowed under those folders (a mission run's own
    folder, a ritual's output folders). bash adds Bash prefixes for this run only (a ritual's own commands).
    shared (a shared-checkout run) denies the git commands that commit or move the checkout.
    guard (write_roots, rm_roots) adds crow-run-guard as a PreToolUse hook: a free run in bypass mode.
    steer (a mission folder) adds the PostToolUse hook that shows its owner notes.
    spec: a mission kind's run block (sandbox_allow)."""
    allow = sandbox_allow(kind, spec) + [r for d in _dirs(write_dir) for r in write_dir_allow(d)]
    allow += [f"Bash({c}:*)" for c in bash or [] if f"Bash({c}:*)" not in allow]
    check_web(kind, spec)
    run = run_deny(web=(spec or kind_settings(kind)["run"])["network"] == "web")
    deny = run + ([r for r in SHARED_DENY if r not in run] if shared else [])
    out = {"permissions": {"allow": allow, "deny": deny}}
    if guard or steer:
        out["hooks"] = {**(run_guard_hook(*guard) if guard else {}), **(steer_hook(steer) if steer else {})}
    return out


def free_roots(cwd, write_dir=None, home=None):
    """(write_roots, rm_roots) of a free run: it writes in its worktree, its write folders, the hub and the vault
    crow folder, and removes files only in its worktree and write folders."""
    home = home or data_home()
    own = [os.path.realpath(x) for x in [cwd, *_dirs(write_dir)]]
    notes = None
    try:
        notes = crow_dir(home=home)
    except (OSError, ValueError, SystemExit):
        pass
    write = list(dict.fromkeys(own + [os.path.realpath(home)] + ([os.path.realpath(notes)] if notes else [])))
    return write, list(dict.fromkeys(own))


def sandbox_args(kind, state=None, write_dir=None, bash=None, shared=False, guard=None, steer=None, spec=None):
    """Claude CLI arguments for a sandboxed run of this kind: --settings with the allowlist and denials, no MCP
    server it does not list. The rules go in files under <state>/run-sandbox/: cdx caps --extra-args at
    CDX_EXTRA_ARGS_MAX characters and the lists are longer. With write_dir, the run may also edit under that
    folder: its rules go in a file of their own (named by the folder) and the folder is added with --add-dir."""
    import hashlib
    from pathlib import Path
    d = Path(state or machine_dir()) / "run-sandbox"
    d.mkdir(parents=True, exist_ok=True)
    dirs = [os.path.realpath(x) for x in _dirs(write_dir)]
    name = (f"kind-{spec['name']}" if spec else kind) + ("-shared" if shared else "") + ("-free" if guard else "") + ("-steer" if steer else "")
    if dirs or bash or guard or steer:
        roots = [r for g in (guard or ()) for r in [*g, "--"]]
        name += "-" + hashlib.sha256("\0".join(dirs + ["--"] + list(bash or []) + roots + ([os.path.realpath(steer)] if steer else [])).encode()).hexdigest()[:10]
    f = d / f"{name}.json"
    f.write_text(json.dumps(sandbox_settings(kind, dirs, bash, shared, guard, steer, spec), indent=1) + "\n")
    args = ["--strict-mcp-config", "--settings", str(f)]
    for x in dirs:
        args += ["--add-dir", x]
    servers = (spec or kind_settings(kind)["run"])["mcp"]
    if servers:
        m = d / f"{'kind-' + spec['name'] if spec else kind}.mcp.json"
        m.write_text(json.dumps({"mcpServers": {s: MCP_SERVERS[s] for s in servers}}, indent=1) + "\n")
        args += ["--mcp-config", str(m)]
    return args


CDX_EXTRA_ARGS_MAX = 512


# MCP server definitions a kind file may list in run.mcp (name -> .mcp.json server entry).
MCP_SERVERS = {}


def sandbox_env(env, kind):
    """env without credential variables (except the kind's RUN_KEEP_ENV), and the names it dropped."""
    keep = {PRICES_ENV, *RUN_KEEP_ENV.get(kind, ())}  # a price table, "TOKEN" in its name only
    dropped = sorted(n for n in env if CREDENTIAL_ENV.search(n.upper()) and n not in keep)
    return {n: v for n, v in env.items() if n not in dropped}, dropped


def model_id(model):
    """Exact Claude model id for an alias (opus -> claude-opus-5-6); other values pass through."""
    return CLAUDE_MODEL_IDS.get((model or "").strip().lower(), model)


def run_flags(kind, provider="claude", model=None, power=None, continue_run=None, env=None, budget=None, state=None,
              write_dir=None, bash=None, shared=False, guard=None, steer=None, spec=None, profile=None):
    """cdx run arguments and environment every headless launch carries.
    guard (write_roots, rm_roots, from free_roots) marks a free run: bypass mode, the risky list only.
    steer (a mission folder) shows its owner notes mid-run, on a fresh run only: cdx refuses hooks with --continue-run.
    With continue_run, cdx pins the parent's model, effort and account, so none of them nor --failover is passed.
    --failover moves a run stopped by a usage limit to another allowed account. cdx run has no --fallback-model
    flag: the fallback model is a per-account setting (`cdx set <account> --fallback-model M`).
    budget (USD) overrides the kind's budget for this run; Claude only.
    write_dir lets the run edit files under that folder (or list of folders) too, bash adds command prefixes
    for this run (Claude only, see sandbox_args). shared marks a shared-checkout run: no commit, and
    SHARED_ENV in its environment for the pre-commit guard.
    A Claude run, fresh or continued, carries the kind's sandbox (sandbox_args) through --extra-args: since
    cdx 0.26.11 --continue-run accepts a --settings that only sets permissions.
    spec (kinds.run_spec of a mission kind) sets the tools, Bash prefixes and MCP servers instead of the kind's own.
    profile: a profile of the kind file (build has `mech`)."""
    env = os.environ if env is None else env
    kind, profile = canonical_kind(kind, profile)
    k = kind_settings(kind, profile)
    shared = shared_checkout(kind, shared)
    budget = float(budget if budget is not None else kind_env(env, kind, profile, "BUDGET") or k["budget_usd"])
    timeout = int(kind_env(env, kind, profile, "TIMEOUT_MIN") or k["time_min"])
    args = []
    if not continue_run:
        m = model or (k["model"] if provider == "claude" else None)
        args += (["--model", model_id(m) if provider == "claude" else m] if m else []) + ["--power", power or k["effort"]]
    args += ["--timeout-seconds", str(timeout * 60)] + ([] if continue_run else ["--failover"])
    if kind in CDX_KINDS:
        args += ["--kind", CDX_KINDS[kind]]
    if provider == "claude":  # cdx measures spend from Claude usage; Codex budgets fail as unverifiable without model evidence
        args += ["--budget", f"{budget:g}"]
        extra = shlex.join(sandbox_args(kind, state, write_dir, bash, shared, guard,
                                         None if continue_run else steer, spec))
        if len(extra) > CDX_EXTRA_ARGS_MAX:
            raise ValueError(f"sandbox args for {kind} exceed cdx's {CDX_EXTRA_ARGS_MAX}-character --extra-args cap")
        args += ["--extra-args", extra]
    env_out = {}
    if provider == "claude":  # no spaces in the JSON: bin/crow splits these pairs on whitespace
        prices = env.get(PRICES_ENV) or json.dumps(EXTRA_PRICES, separators=(",", ":"))
        env_out = {**HEADLESS_ENV, PRICES_ENV: prices}
    return args, ({**env_out, SHARED_ENV: "1"} if shared else env_out)


RUN_FOOTER = ("\n\n---\nRun budget: one scope per run (one bug or one acceptance-criteria group). "
              "If {cap} tool calls pass without a confirmed cause or a passing step, stop: report what you checked, "
              "what you ruled out and the next probe, then end the run. Do not hunt further.\n"
              "Commands: run them from the run's cwd with relative paths, one per call (`npm run x`, "
              "`node tools/nest/scripts/x.mjs`, `bin/crow-compare f`, `git status`). The allowlist matches these "
              "prefixes only: absolute paths, `cd ... &&`, `git -C`, `npm --prefix` and `VAR=x cmd` are refused.\n"
              "Temp files: $TMPDIR is this run's own folder, removed after the run. Never point TMPDIR elsewhere.\n")


LANDING_RULE = ("Done means landed on main. Work on a branch that is not merged stays In progress: never close or "
                "finish its Logics doc there; write the branch name in the doc and report it, so the hub lands it "
                "instead of building it again.")


SIGNAL_RULE = ("Signals: when you hit a problem only the owner can solve, run `{bin} <level> \"short text\"` "
               "and keep working on what you can. blocked: you cannot go on (missing tool, access, a lock held for long). "
               "question: a decision for the owner; pick the safe default, say which, and go on "
               "(options for the ask it becomes: crow-signal --help). warning: something the owner should know "
               "(a risky change, a flaky test). Nobody answers back into the run: never wait for a reply. Not for progress updates.")


PREFS_RULE = ("Owner prefs: read {prefs} first (the owner's repeated corrections), then the `local/prefs/` "
              "topic file it names for this task.")


def prefs_rule(home=None):
    """The owner-prefs line of a run brief, or '' when the data home has no owner-prefs file."""
    prefs = os.path.join(home or data_home(), "local", "owner-prefs.md")
    return PREFS_RULE.format(prefs=prefs) + "\n" if os.path.isfile(prefs) else ""


def run_brief(kind, text, spec=None, profile=None):
    """The prompt a run gets: the brief, the kind's stop-and-report footer (kinds with a call_cap),
    the owner-prefs line (item_422), the starting-more-work rule (item_432) and the agent-message rule
    (every kind, item_333). spec (a mission kind's run block, item_490) puts its preamble in place of the
    footer, with its call_cap as {cap}."""
    import crow_approval
    import crow_cdx_launch
    kind, profile = canonical_kind(kind, profile)
    cap = spec.get("call_cap") if spec else kind_settings(kind, profile)["call_cap"]
    cap = int(kind_env(os.environ, kind, profile, "CALL_CAP") or 0) or cap  # AFK nights raise it
    if spec and spec.get("preamble"):
        footer = "\n\n---\n" + spec["preamble"].replace("{cap}", str(cap)).rstrip("\n") + "\n"
    else:
        footer = RUN_FOOTER.format(cap=cap) if cap else "\n\n---\n"
    landing = "" if kind in ("review", "retro") else LANDING_RULE + "\n"  # read-only kinds land nothing
    signal = SIGNAL_RULE.format(bin=os.path.join(_ENGINE_BIN, "crow-signal")) + "\n"
    return (text.rstrip() + footer + landing + signal + prefs_rule() + crow_cdx_launch.RULE + "\n"
            + crow_approval.RULE + "\n")


def transcript_tokens(path):
    """Token figures of one Claude session file plus its subagents, deduplicated on (message.id, requestId):
    {calls, context, peak, output, models}. context = input + cache reads + cache writes, summed over calls."""
    seen, out = set(), {"calls": 0, "context": 0, "peak": 0, "output": 0, "models": []}
    path = str(path)
    for fpath in [path] + sorted(glob.glob(os.path.join(path[:-6], "subagents", "*.jsonl"))):
        try:
            fh = open(fpath, encoding="utf-8", errors="replace")  # noqa: SIM115 - closed by the with-block just below
        except OSError:
            continue
        with fh:
            for raw in fh:
                try:
                    ev = json.loads(raw)
                except ValueError:
                    continue
                msg = ev.get("message") or {}
                u = msg.get("usage") if isinstance(msg, dict) else None
                if ev.get("type") != "assistant" or not u or str(msg.get("model", "")).startswith("<"):
                    continue
                key = (msg.get("id"), ev.get("requestId"))
                if key in seen:
                    continue
                seen.add(key)
                ctx = sum(u.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens",
                                                  "cache_creation_input_tokens"))
                out["calls"] += 1
                out["context"] += ctx
                out["peak"] = max(out["peak"], ctx)
                out["output"] += u.get("output_tokens") or 0
                m = (msg.get("model") or "?").replace("claude-", "")
                if m not in out["models"]:
                    out["models"].append(m)
    return out


def fmt_tokens(n):
    """1234567 -> '1.2M', 45600 -> '46k'."""
    return f"{n / 1e6:.1f}M" if n >= 1e6 else f"{n / 1e3:.0f}k" if n >= 1e3 else str(n)


def run_env(extra, kind=None):
    """os.environ plus the headless overrides, for subprocess calls. With a kind, credentials are dropped."""
    env = {**os.environ, **extra}
    return sandbox_env(env, kind)[0] if kind else env


RUN_PROFILE_SUFFIX = "-runs"


def run_profile(account):
    """cdx profile for isolated runs of this account (`<account>-runs`, a setup-token login)."""
    return f"{account}{RUN_PROFILE_SUFFIX}"


def run_denials(run):
    """Tool calls a finished cdx run had denied, as short 'Tool: input' strings (cdx permission_denials warnings)."""
    payload = (run or {}).get("final_payload") or run or {}
    out = []
    for w in payload.get("warnings") or []:
        for d in (w.get("permission_denials") or []) if isinstance(w, dict) else []:
            inp = d.get("tool_input") or {}
            what = inp.get("command") or inp.get("file_path") or inp.get("url") or ""
            out.append(f"{d.get('tool_name', '?')}: {what}"[:120].rstrip(": "))
    return out


# ---------- isolated runs (item_100, req_030) ----------

# Tools cdx needs for an isolated online run: bwrap for the sandbox, pasta + nft + python3 for its network.
ISOLATION_TOOLS = {"bwrap": "bubblewrap", "pasta": "passt", "nft": "nftables", "python3": "python"}


def isolation_mode(kind):
    """"rw" or "ro" when the kind may run isolated, else None."""
    if canonical_kind(kind)[0] not in DISPATCH_KINDS:
        return None
    mode = kind_settings(kind)["run"]["isolate"]
    return None if mode == "none" else mode


def isolated_state_dir(cwd):
    """<worktree>/.crow-run: run files an isolated run must read (the sandbox mounts only the worktree).
    Listed in the repo's info/exclude, so neither git status nor the host commit of a run picks it up."""
    from pathlib import Path
    common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], check=False, cwd=cwd,
                            capture_output=True, text=True).stdout.strip()
    exclude = Path(common or Path(cwd) / ".git") / "info" / "exclude"
    lines = exclude.read_text().splitlines() if exclude.exists() else []
    if "/.crow-run/" not in lines:
        exclude.parent.mkdir(parents=True, exist_ok=True)
        exclude.write_text("\n".join(lines + ["/.crow-run/"]) + "\n")
    return Path(cwd) / ".crow-run"


def stored_setup_token(account, env=None):
    """True when the cdx profile stores a setup token (<profile>/claude-home/credentials/default.json).
    Since cdx 0.26.10 a full-login profile with one runs isolated: only the setup token enters the sandbox."""
    return os.path.isfile(os.path.join(profiles_dir(env), account, "claude-home", "credentials", "default.json"))


def isolation_preflight(provider, auth_type, path=None, kind=None, account=None):
    """Why an isolated run cannot start (with the fix), or None. Never a fallback to a shared network."""
    import shutil
    if kind is not None and not isolation_mode(kind):
        return f"kind {kind} cannot run isolated (it reads host data); isolated kinds: " + \
            ", ".join(k for k in DISPATCH_KINDS if isolation_mode(k))
    missing = [t for t in ISOLATION_TOOLS if not shutil.which(t, path=path)]
    if missing:
        pkgs = " ".join(dict.fromkeys(ISOLATION_TOOLS[t] for t in missing))
        return f"isolated runs need {', '.join(missing)}: install with `sudo pacman -S {pkgs}`; no shared-network fallback"
    if provider == "claude" and auth_type != "setup-token" and not (account and stored_setup_token(account)):
        return (f"isolated Claude runs need a cdx setup token (this profile is {auth_type or 'unknown'} and stores none): "
                "save one under <profile>/claude-home/credentials/default.json (cdx 0.26.10+), or "
                "`cdx add <account>-runs` then `cdx login <account>-runs`, and dispatch with --account <account>-runs")
    return None


def cdx_rows():
    """`cdx status --json` rows, or [] when cdx cannot answer."""
    try:
        return json.loads(subprocess.run(["cdx", "status", "--json"], check=False, capture_output=True, text=True,
                                         timeout=60).stdout).get("rows") or []
    except (OSError, ValueError, subprocess.SubprocessError):
        return []


def account_auth(account, rows=None):
    """cdx auth type of an account (full-login, setup-token...), or None when cdx does not list it."""
    rows = cdx_rows() if rows is None else rows
    return next((r.get("auth_type") for r in rows if r.get("session_name") == account), None)


def isolation_account(account, rows):
    """The account an isolated run uses: its `<account>-runs` profile when cdx has one, else the account."""
    names = {r.get("session_name") for r in rows}
    return run_profile(account) if run_profile(account) in names else account


_SHEBANG_KINDS = {"python": "PY", "bash": "SH", "sh": "SH", "zsh": "SH", "node": "JS"}
_EXT_KINDS = {"yml": "YAML", "markdown": "MD", "bash": "SH"}


def file_kind(path, root="."):
    """Commit SCOPE kind of a file: its extension (PY, MD, GO...), else its shebang interpreter, else TXT."""
    base = os.path.basename(path)
    if "." in base.lstrip("."):
        ext = base.rsplit(".", 1)[1].lower()
        return _EXT_KINDS.get(ext, ext.upper())
    try:
        with open(os.path.join(root, path), "rb") as f:
            line = f.readline(200).decode("utf-8", "replace")
    except OSError:
        line = ""
    if line.startswith("#!"):
        words = line[2:].split()
        interp = os.path.basename(words[-1] if words and words[0].endswith("env") else (words or [""])[0])
        interp = re.sub(r"[\d.]+$", "", interp)
        return _SHEBANG_KINDS.get(interp, "SH")
    return "TXT"


def commit_scope(paths, root="."):
    """`PY/MD` style scope, most touched kind first, alphanumeric only."""
    counts = {}
    for p in paths:
        k = re.sub(r"[^A-Z0-9]", "", file_kind(p, root).upper()) or "TXT"
        counts[k] = counts.get(k, 0) + 1
    return "/".join(sorted(counts, key=lambda k: (-counts[k], k)))


def run_commit_message(label, run_id, statuses, root="."):
    """`new|chg[SCOPE]: <label> (run <id8>)` for a run's staged changes ({path: git status letter})."""
    kind = "new" if statuses and all(s == "A" for s in statuses.values()) else "chg"
    text = re.sub(r"\s+", " ", label or "").strip()[:72] or "isolated run"
    return f"{kind}[{commit_scope(statuses, root)}]: {text} (run {str(run_id)[:8]})"


def commit_run_diff(cwd, label, run_id):
    """Commit what an isolated run left in its worktree, from the host (the sandbox cannot write git).
    Returns {"sha", "message", "files"}, else {"sha": None, "reason"} (no changes, message refused, git failed)."""
    git = lambda *a, **k: subprocess.run(["git", "-C", cwd, *a], check=False, capture_output=True, text=True, **k)
    if git("add", "-A").returncode:
        return {"sha": None, "reason": "git add failed"}
    rows = [r.split("\t") for r in git("diff", "--cached", "--name-status", "--no-renames").stdout.splitlines() if r]
    statuses = {r[-1]: r[0][0] for r in rows}
    if not statuses:
        return {"sha": None, "reason": "no changes"}
    msg = run_commit_message(label, run_id, statuses, cwd)
    check = subprocess.run([os.path.join(ENGINE, "bin", "crow-commit-msg-check"), "-"], check=False, input=msg, text=True,
                           capture_output=True)
    if check.returncode:
        git("reset", "-q")
        return {"sha": None, "reason": "message refused: " + check.stderr.strip(), "message": msg}
    c = git("commit", "-q", "-m", msg)
    if c.returncode:
        return {"sha": None, "reason": "git commit failed: " + (c.stderr or c.stdout).strip()[-300:], "message": msg}
    return {"sha": git("rev-parse", "HEAD").stdout.strip(), "message": msg, "files": sorted(statuses)}


SCRIPT_SCHEMA = 1  # "schema" of every deck/core script JSON output (logics/specs/script_contract)
ACTION_SCHEMA = 1  # logics/specs/script_contract/schemas/action.schema.json


PROMPT_FIELDS = ("id", "tool", "detail", "description", "work_approval", "agent_origin", "options", "questions")


def proc_env(pid, proc="/proc"):
    """The environment pid started with ({} when unreadable)."""
    return crow_proc.environ(pid, proc)


def session_meta(pid, proc="/proc"):
    """Claude's own status file for pid: <HOME of pid>/.claude/sessions/<pid>.json (as crow-runs reads it)."""
    from pathlib import Path
    env = proc_env(pid, proc)
    if not env:
        return None
    try:
        return json.loads((Path(env.get("HOME", "")) / ".claude/sessions" / f"{pid}.json").read_text())
    except (OSError, ValueError):
        return None


def by_agent(env=None):
    """True when an agent session runs this script (its shell tool), not the owner's terminal or core."""
    env = os.environ if env is None else env
    return bool(env.get("CLAUDECODE") or env.get("CDX_AGENT_PID"))


def prompt_state(pid, meta=None, home=None):
    """What pid's open dialog waits on ("a question", "a Bash permission", ...), else None (item_489)."""
    meta = session_meta(pid) if meta is None else meta
    p = pending_prompt(pid, meta, home)
    if p:
        return "a question" if p.get("questions") or p.get("tool") == "AskUserQuestion" else f"a {p.get('tool')} permission"
    waits = str((meta or {}).get("waitingFor") or "")
    if (meta or {}).get("status") == "waiting" and ("permission" in waits or "input" in waits):
        return waits  # no recorded prompt (hook not installed): Claude's own status file still tells
    return None


def keys_refusal(pid, env=None, meta=None, home=None):
    """Why an agent must not press keys in pid's window (item_489), or None. The owner's own keys always pass."""
    what = prompt_state(pid, meta, home) if by_agent(env) else None
    return f"the session waits on {what}: only the owner answers it, no key was sent" if what else None


def pending_prompt(pid, meta, home=None):
    """The permission prompt pid waits on now (written by `crow-prompt hook`), else None.

    Pending while Claude's own status file (meta) says waiting on a permission prompt (or on
    input, for AskUserQuestion) for the session the hook recorded."""
    from pathlib import Path
    try:
        p = json.loads((Path(home or data_home()) / "local/state/prompts" / f"{int(pid)}.json").read_text())
    except (OSError, ValueError, TypeError):
        p = None
    waiting_for = str((meta or {}).get("waitingFor") or "")
    if meta and meta.get("status") == "waiting" and "input" in waiting_for and (
            not p or p.get("tool") != "AskUserQuestion" or p.get("session_id") != meta.get("sessionId")):
        p = ask_from_transcript(pid, meta, home) or p
    if not p:
        return None
    asks = p.get("tool") == "AskUserQuestion" and "input" in waiting_for
    if not meta or meta.get("status") != "waiting" or not ("permission" in waiting_for or asks):
        return None
    if p.get("session_id") and meta.get("sessionId") and p["session_id"] != meta["sessionId"]:
        return None
    return p



def ask_from_transcript(pid, meta, home=None, claude_home=None):
    """The open AskUserQuestion of pid's session, read from its transcript, when the hook missed it.

    The PermissionRequest hook does not always fire for a question (seen 2026-11-26 on a bypass
    session). The last main-thread assistant entry must be an AskUserQuestion tool_use with no
    result yet. Writes the prompt file the hook would have written, so answer works the same."""
    import hashlib
    import time
    from pathlib import Path
    try:
        if not claude_home:
            claude_home = proc_env(int(pid)).get("HOME", "")
        sid, cwd = meta.get("sessionId") or "", meta.get("cwd") or ""
        path = Path(claude_home) / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", cwd) / f"{sid}.jsonl"
        with open(path, "rb") as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 400_000))
            lines = f.read().decode(errors="replace").splitlines()
    except (OSError, ValueError, TypeError):
        return None
    use = None
    for line in reversed(lines):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("isSidechain") or d.get("type") not in ("user", "assistant"):
            continue
        content = (d.get("message") or {}).get("content")
        if d["type"] == "user":
            if isinstance(content, list) and any(c.get("type") == "tool_result" for c in content if isinstance(c, dict)):
                return None  # the last tool call already has its result
            continue
        tools = [c for c in content or [] if isinstance(c, dict) and c.get("type") == "tool_use"]
        use = next((c for c in tools if c.get("name") == "AskUserQuestion"), None)
        break
    if not use:
        return None
    qs = []
    for q in (use.get("input") or {}).get("questions") or []:
        if isinstance(q, dict):
            qs.append({"header": str(q.get("header", "")), "question": str(q.get("question", "")),
                       "multiSelect": bool(q.get("multiSelect")),
                       "options": [{"label": str(o.get("label", "")), "description": o.get("description")
                                    if isinstance(o.get("description"), str) else None}
                                   for o in q.get("options") or [] if isinstance(o, dict)]})
    if not qs:
        return None
    p = {"schema": 1, "id": hashlib.sha1(str(use.get("id")).encode()).hexdigest()[:12], "pid": int(pid),
         "session_id": sid, "tool": "AskUserQuestion", "detail": qs[0]["question"][:2000], "description": None,
         "cwd": cwd, "at": time.time(), "work_approval": False,
         "options": [{"key": "deny", "label": "Cancel"}], "questions": qs}
    try:
        d = Path(home or data_home()) / "local/state/prompts"
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / f".{int(pid)}.json.tmp"
        tmp.write_text(json.dumps(p, ensure_ascii=False))
        tmp.replace(d / f"{int(pid)}.json")
    except OSError:
        pass
    return p

MISSION_LINE = re.compile(r"^Mission: (\S+)$", re.MULTILINE)


def ensure_mission(project, end_state, logics="", goal=""):
    """Linked mission of a handoff or a dispatch (item_203): `crow mission ensure` reuses the
    mission of the same project and Logics ref (else end state) or creates it. Returns its id,
    or None with a warning on stderr: work never waits on the core. CROW_CORE_CMD replaces
    `crow mission` (tests)."""
    if not (end_state or "").strip():
        return None
    base = shlex.split(os.environ["CROW_CORE_CMD"]) if os.environ.get("CROW_CORE_CMD") else \
        [os.path.join(ENGINE, "bin", "crow"), "mission"]
    cmd = base + ["ensure", "--project", project, "--end-state", end_state, "--json"]
    cmd += ["--logics", logics] if logics else []
    cmd += ["--goal", goal] if goal else []
    try:
        r = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=120)
        if r.returncode == 0:
            return json.loads(r.stdout)["id"]
        why = (r.stderr or r.stdout).strip()[-300:]
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as e:
        why = str(e)
    print(f"crow: warning: no mission linked ({why})", file=sys.stderr)
    return None


def action_result(ok, action, target, message, code=None):
    """Print the --json result of an action script and return its exit code: 0 ok, 1 refused, 2 error."""
    code = 0 if ok else (code or 1)
    print(json.dumps({"schema": ACTION_SCHEMA, "ok": ok, "action": action, "target": str(target), "message": message,
                      "code": code}))
    return code


# Project layouts (adr_002): a repo gets git steps, a folder gets file activity and no git step.
LAYOUTS = ("repo", "folder")
# Folders the file activity walk never enters (a folder project's own `ignore:` list adds to it).
FOLDER_IGNORE = (".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv", ".cache", ".mypy_cache",
                 ".pytest_cache", ".ruff_cache", "dist", "build", "target", ".obsidian", ".trash")


def project_layout(p):
    """`layout` of a projects.yaml entry: as written when valid, else repo when its path holds .git, else folder."""
    if p.get("layout") in LAYOUTS:
        return p["layout"]
    path = p.get("path") or ""
    return "repo" if path and os.path.exists(os.path.join(path, ".git")) else "folder"


def project_forge(p):
    """The forge crow queries for this project: its `forge` key on a repo project while the forge brick is on,
    else "none". A folder project never has one (doctor fails on it)."""
    forge = p.get("forge") or "none"
    if forge == "none" or project_layout(p) != "repo":
        return "none"
    return forge if brick_on("forge") else "none"


def changed_files(path, since, ignore=(), limit=None):
    """Files under path modified on or after the date `since` (a datetime.date), newest first, as
    [(relative path, YYYY-MM-DD)]. Skips hidden entries, FOLDER_IGNORE and `ignore` (names or relative paths)."""
    import datetime as _dt
    cut = _dt.datetime.combine(since, _dt.time()).timestamp()
    skip = set(FOLDER_IGNORE) | {str(i).strip("/") for i in ignore or ()}
    out = []
    for root, dirs, files in os.walk(path):
        rel_root = os.path.relpath(root, path)
        rel_root = "" if rel_root == "." else rel_root
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in skip
                   and os.path.join(rel_root, d) not in skip]
        for f in files:
            rel = os.path.join(rel_root, f)
            if f.startswith(".") or f in skip or rel in skip:
                continue
            try:
                mt = os.stat(os.path.join(root, f)).st_mtime
            except OSError:
                continue
            if mt >= cut:
                out.append((mt, rel))
    out.sort(reverse=True)
    out = out[:limit] if limit else out
    return [(rel, _dt.date.fromtimestamp(mt).isoformat()) for mt, rel in out]


# Bricks (adr_002): engine manifests in modules/<brick>.yaml, owner switches in crow.yaml.
CORE_BRICK = "core"
YAML11_BOOLS = {"y": True, "yes": True, "on": True, "true": True, "n": False, "no": False, "off": False,
                "false": False}


def engine_manifests(engine=None):
    """Engine module manifests, brick name -> manifest dict, read from <engine>/modules/*.yaml."""
    import yaml
    out = {}
    for path in sorted(glob.glob(os.path.join(engine or ENGINE, "modules", "*.yaml"))):
        with open(path) as f:
            m = yaml.safe_load(f) or {}
        out[m.get("name") or os.path.basename(path)[:-5]] = m
    return out


USER_MANIFEST = "module.yaml"


def user_modules_dir(home=None, engine=None):
    """Where user bricks live: <CROW_HOME>/modules, or <checkout>/local/modules when CROW_HOME is the
    engine checkout itself (its modules/ holds the engine manifests)."""
    home, engine = home or data_home(), engine or ENGINE
    if os.path.realpath(home) == os.path.realpath(engine):
        return os.path.join(home, "local", "modules")
    return os.path.join(home, "modules")


def user_manifests(home=None, engine=None):
    """User bricks (item_265): <user modules dir>/<name>/module.yaml, same schema as the engine manifests.

    Returns (manifests, errors). Each manifest gets `_dir` (the brick folder) and `_source` ("user").
    A folder with no manifest, a broken manifest, a name that differs from its folder or a name that
    clashes with an engine brick is an error and the brick is left out."""
    import yaml
    root = user_modules_dir(home, engine)
    engine_names = set(engine_manifests(engine))
    out, errors = {}, []
    for name in sorted(os.listdir(root)) if os.path.isdir(root) else []:
        folder = os.path.join(root, name)
        if name.startswith(".") or not os.path.isdir(folder):
            continue
        path = os.path.join(folder, USER_MANIFEST)

        def err(msg, path=path, name=name):
            errors.append({"file": path, "key": f"modules.{name}", "error": msg})

        if not os.path.isfile(path):
            err(f"user brick has no {USER_MANIFEST}, ignored")
            continue
        try:
            with open(path) as f:
                m = yaml.safe_load(f) or {}
        except yaml.YAMLError as e:
            err(f"manifest does not parse: {str(e).splitlines()[0]}")
            continue
        if not isinstance(m, dict):
            err("manifest expects a mapping")
            continue
        if m.get("name") not in (None, name):
            err(f"manifest name {m['name']!r} differs from its folder, ignored")
            continue
        if name in engine_names:
            err(f"user brick {name!r} clashes with the engine brick of the same name, ignored (rename its folder)")
            continue
        m = dict(m, name=name, _dir=folder, _source="user")
        m.setdefault("default", True)
        out[name] = m
    return out, errors


def modules_lock_path(home=None, engine=None):
    """modules.lock next to the user modules dir: <CROW_HOME>/modules.lock, or local/modules.lock in a checkout."""
    return os.path.join(os.path.dirname(user_modules_dir(home, engine)), "modules.lock")


def read_modules_lock(home=None, engine=None):
    """name -> {source, ref, commit} for user bricks installed from git; {} when there is no lock."""
    import yaml
    try:
        with open(modules_lock_path(home, engine)) as f:
            data = yaml.safe_load(f) or {}
    except FileNotFoundError:
        return {}
    return dict(data.get("modules") or {})


def write_modules_lock(lock, home=None, engine=None):
    import yaml
    path = modules_lock_path(home, engine)
    if not lock:
        if os.path.exists(path):
            os.unlink(path)
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write("# User bricks installed by `crow modules add`. Written by crow; do not edit.\n")
        yaml.safe_dump({"version": 1, "modules": dict(sorted(lock.items()))}, f, sort_keys=False)


def _git(cwd, *args):
    r = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, check=False)
    return r.stdout.strip() if r.returncode == 0 else None


def lock_problems(home=None, engine=None):
    """Doctor findings for user bricks in modules.lock: clone missing, HEAD differs from the lock, dirty clone."""
    root = user_modules_dir(home, engine)
    out = []
    for name, entry in sorted(read_modules_lock(home, engine).items()):
        folder = os.path.join(root, name)
        if not os.path.isdir(os.path.join(folder, ".git")):
            out.append(f"{name}: in modules.lock but {folder} is not a git clone (crow modules add {entry.get('source', '')})")
            continue
        head = _git(folder, "rev-parse", "HEAD")
        if head != entry.get("commit"):
            out.append(f"{name}: HEAD {str(head)[:12]} differs from the lock {str(entry.get('commit'))[:12]} "
                       f"(crow modules update {name} --ref {entry.get('ref')})")
        if _git(folder, "status", "--porcelain"):
            out.append(f"{name}: clone has local changes ({folder})")
    return out


def all_manifests(home=None, engine=None):
    """Engine and user manifests together, brick name -> manifest. User brick errors are dropped here;
    load_modules lists them."""
    return {**engine_manifests(engine), **user_manifests(home, engine)[0]}


def brick_dir(name, manifest, engine=None):
    """The folder a brick's pieces live under: the engine checkout, or the user brick folder."""
    return manifest.get("_dir") or engine or ENGINE


def crow_yaml_path(home=None):
    """crow.yaml at the CROW_HOME root when present, else local/crow.yaml (a checkout)."""
    home = home or data_home()
    root = os.path.join(home, "crow.yaml")
    return root if os.path.exists(root) else os.path.join(home, "local", "crow.yaml")


REPORT_HEADINGS = {"shipped": ["Shipped", "Livré"]}  # section -> its titles (en, fr)


@functools.cache
def report_headings(home=None):
    """Run report section titles: the defaults plus `modules.core.report_headings` of crow.yaml
    (section -> a title or a list of titles)."""
    given = load_modules(home)["modules"].get(CORE_BRICK, {}).get("config", {}).get("report_headings")
    out = {k: list(v) for k, v in REPORT_HEADINGS.items()}
    for k, v in (given if isinstance(given, dict) else {}).items():
        out.setdefault(str(k), []).extend(str(t) for t in (v if isinstance(v, list) else [v]) if t)
    return out


def report_shaped(text):
    """True when a run message is its report: it names the shipped section, in any configured language."""
    return any(t in text for t in report_headings()["shipped"])


AFK_SUMMARY_SCHEMA = os.path.join(ENGINE, "logics", "specs", "script_contract", "schemas", "afk_summary.schema.json")


def load_afk_summary(path):
    """An AFK summary with `projects` as a list. ValueError names the file and each bad or missing key."""
    from crow_schema_lite import Validator
    name = os.path.basename(path)
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except ValueError as e:
        raise ValueError(f"{name}: does not parse: {e}") from None
    if isinstance(data, dict) and isinstance(data.get("projects"), dict):
        data["projects"] = [{"name": n, **p} if isinstance(p, dict) else p for n, p in data["projects"].items()]
    with open(AFK_SUMMARY_SCHEMA, encoding="utf-8") as f:
        errors = Validator(json.load(f)).errors(data)
    if errors:
        raise ValueError(f"{name}: " + "; ".join(errors))
    return data


def _switch(v):
    """A brick switch as a bool, None when it is not one. YAML 1.1 words count, as in the Go loader."""
    if isinstance(v, bool):
        return v
    return YAML11_BOOLS.get(v.lower()) if isinstance(v, str) else None


def load_modules(home=None, engine=None):
    """Merge the adr_002 defaults, crow.yaml and the engine manifests.

    Returns {file, exists, modules: {brick: {on, default, config}}, errors: [{file, key, error}]}.
    A broken file or key is listed in errors and keeps the default; `core` stays on."""
    import yaml
    users, user_errors = user_manifests(home, engine)
    manifests = {**engine_manifests(engine), **users}
    path = crow_yaml_path(home)
    mods = {n: {"on": bool(m.get("default")) or n == CORE_BRICK, "default": bool(m.get("default")),
                "config": dict(m.get("config") or {}), "source": m.get("_source", "engine")}
            for n, m in manifests.items()}
    errors = list(user_errors)

    def err(key, msg):
        errors.append({"file": path, "key": key, "error": msg})

    data = None
    try:
        with open(path) as f:
            data = yaml.safe_load(f)
    except FileNotFoundError:
        pass
    except yaml.YAMLError as e:
        err("", f"does not parse: {str(e).splitlines()[0]}")
    if data is not None and not isinstance(data, dict):
        err("", "expects a mapping with version and modules")
        data = None
    for k in sorted(str(k) for k in (data or {}) if k not in ("version", "modules")):
        err(k, "unknown key (expected version, modules)")
    if data and "version" in data and data["version"] != 1:
        err("version", f"unsupported version {data['version']!r} (expected 1)")
    given = (data or {}).get("modules")
    if given is not None and not isinstance(given, dict):
        err("modules", "expects a mapping of brick to true, false or a mapping")
        given = None
    for name, val in (given or {}).items():
        name = str(name)
        key = f"modules.{name}"
        if name not in mods:
            err(key, f"unknown brick (known: {', '.join(sorted(mods))})")
            continue
        on, conf = _switch(val), {}
        if on is None and isinstance(val, dict):
            for k, v in val.items():
                k = "on" if k is True else str(k)
                if k == "on":
                    on = _switch(v)
                    if on is None:
                        err(f"{key}.on", "expects true or false")
                elif k not in mods[name]["config"]:
                    allowed = ", ".join(["on", *sorted(mods[name]["config"])])
                    err(f"{key}.{k}", f"unknown key (allowed: {allowed})")
                else:
                    conf[k] = v
            if on is None:
                on = mods[name]["on"]
        elif on is None:
            err(key, "expects true, false or a mapping with on and config keys")
            continue
        if name == CORE_BRICK and not on:
            err(key, "core is always on")
            on = True
        mods[name]["on"] = on
        mods[name]["config"].update(conf)
    for name in sorted(mods):
        for req in manifests[name].get("requires") or []:
            if mods[name]["on"] and not mods.get(req, {}).get("on"):
                err(f"modules.{name}", f"requires {req}, which is off")
                if name in users:
                    mods[name]["on"] = False  # a user brick never runs without what it needs
    errors.sort(key=lambda e: (e["key"], e["error"]))
    return {"file": path, "exists": os.path.exists(path), "modules": mods, "errors": errors}


def modules(home=None, engine=None):
    """The on set with config: brick -> config dict for every brick that is on."""
    return {n: m["config"] for n, m in load_modules(home, engine)["modules"].items() if m["on"]}


def brick_of(field, name, engine=None, home=None):
    """The brick whose manifest lists `name` under `field` (scripts, skills, hub_skills, apps...), else None."""
    for brick, m in all_manifests(home, engine).items():
        if name in (m.get(field) or []):
            return brick
    return None


def brick_on(brick, home=None, engine=None):
    """True when the brick is on. An unknown brick (None, a private piece) counts as on."""
    if not brick:
        return True
    m = load_modules(home, engine)["modules"].get(brick)
    return m is None or m["on"]


def off_message(brick):
    return f"crow: module {brick} is off (crow.yaml)"


def exit_if_off(script, home=None, engine=None):
    """Hook entry: exit 0 at once when the brick owning this bin/ script is off. A broken loader never blocks a hook."""
    try:
        off = not brick_on(brick_of("scripts", os.path.basename(script), engine, home), home, engine)
    except Exception:  # noqa: BLE001 - a broken crow.yaml or manifest leaves the hook running as before
        off = False
    if off:
        sys.exit(0)


def refuse_if_off(script, home=None, engine=None):
    """Script entry of an optional brick: print the off message and exit 2 when its brick is off.
    A broken loader lets the script run (doctor reports the crow.yaml error)."""
    try:
        brick = brick_of("scripts", os.path.basename(script), engine, home)
        off = not brick_on(brick, home, engine)
    except Exception:  # noqa: BLE001
        off = False
    if off:
        print(off_message(brick), file=sys.stderr)
        sys.exit(2)


def on_skills(field="skills", home=None, engine=None):
    """Sorted skill names listed under `field` (skills: every profile, hub_skills: the hub only) by bricks that are on."""
    return sorted(skill_sources(field, home, engine))


def skill_sources(field="skills", home=None, engine=None, only_on=True):
    """Skill name -> its folder for the skills listed under `field` by bricks that are on (every brick
    when only_on is False): <engine>/skills/<name>, or <user brick>/skills/<name>. Engine skills win a clash."""
    engine = engine or ENGINE
    man = all_manifests(home, engine)
    st = load_modules(home, engine)["modules"] if only_on else {}
    out = {}
    for n, m in sorted(man.items(), key=lambda kv: "_dir" in kv[1]):
        if only_on and not st.get(n, {}).get("on"):
            continue
        for s in m.get(field) or []:
            out.setdefault(s, os.path.join(brick_dir(n, m, engine), "skills", s))
    return out


def user_script(cmd, home=None, engine=None):
    """Path of a bin/ script of an on user brick named <cmd> or crow-<cmd>, else None (`crow <cmd>`)."""
    st = load_modules(home, engine)["modules"]
    for n, m in sorted(user_manifests(home, engine)[0].items()):
        if not st.get(n, {}).get("on"):
            continue
        for name in (cmd, f"crow-{cmd}"):
            p = os.path.join(m["_dir"], "bin", name)
            if name in (m.get("scripts") or []) and os.access(p, os.X_OK):
                return p
    return None


def all_skills(field="skills", engine=None):
    return sorted({s for m in engine_manifests(engine).values() for s in m.get(field) or []})


def _sync_links(target_dir, want, owned):
    """Make target_dir hold one symlink per name -> source in `want`; drop symlinks into `owned` roots
    that are not wanted. Real files and foreign links are left alone. Returns (added, removed)."""
    os.makedirs(target_dir, exist_ok=True)
    added, removed = [], []
    roots = [os.path.realpath(r) + os.sep for r in owned]
    for name in sorted(os.listdir(target_dir)):
        p = os.path.join(target_dir, name)
        if not os.path.islink(p) or name in want:
            continue
        dest = os.path.realpath(p)
        if any((dest + os.sep).startswith(r) for r in roots):
            os.unlink(p)
            removed.append(name)
    for name, src in sorted(want.items()):
        p = os.path.join(target_dir, name)
        if os.path.islink(p) and os.path.realpath(p) == os.path.realpath(os.path.join(target_dir, src)):
            continue
        if os.path.islink(p):
            os.unlink(p)
        elif os.path.exists(p):
            continue  # a real directory or file the owner put there
        os.symlink(src, p)
        added.append(name)
    return added, removed


def link_hub_skills(home=None, engine=None):
    """Generate <hub>/.claude/skills (git-ignored): relative links to the hub skills of on bricks in
    <engine>/skills, plus every private skill in <hub>/local/hub-skills. Returns (added, removed)."""
    home, engine = home or data_home(), engine or ENGINE
    target = os.path.join(home, ".claude", "skills")
    eng, priv = os.path.join(engine, "skills"), os.path.join(home, "local", "hub-skills")
    want = {s: src for s, src in skill_sources("hub_skills", home, engine).items() if os.path.isdir(src)}
    for s in sorted(os.listdir(priv)) if os.path.isdir(priv) else []:
        if os.path.isdir(os.path.join(priv, s)):
            want.setdefault(s, os.path.join(priv, s))
    want = {n: os.path.relpath(src, target) for n, src in want.items()}
    return _sync_links(target, want, [eng, priv, user_modules_dir(home, engine)])


def link_profile_skills(claude_dir, home=None, engine=None):
    """Link the profile skills of on bricks (<engine>/skills/<name>) into <profile>/.claude/skills and
    drop links to skills of off bricks. Returns (added, removed)."""
    engine = engine or ENGINE
    eng = os.path.join(engine, "skills")
    want = {s: src for s, src in skill_sources("skills", home, engine).items() if os.path.isdir(src)}
    return _sync_links(os.path.join(claude_dir, "skills"), want, [eng, user_modules_dir(home, engine)])


LOGICS_REF = re.compile(r"(?<![A-Za-z0-9])(req|item|task|prod|adr|road)[_-](\d+)(?![0-9])")


def land_mode(p):
    """How finished runs of a registry project reach main: "auto" or "ask" for a personal one, "" for any other
    (never landed). `land` in projects.yaml says it. Absent is auto, a value that is neither is ask."""
    if p.get("scope") != "personal":
        return ""
    return "auto" if p.get("land", "auto") == "auto" else "ask"


# Words that keep a run's work on its branch. "Never push or merge" alone binds the run, not the landing after it.
_KEEP_ON = r"\b(?:stays?|remains?|keep|leave)\b[^.;]{0,60}\bon\s+"
STAY = re.compile(_KEEP_ON + r"(?:(?:its|the|this|your|that|a|an)\s+)?(?:own\s+)?(?:\S+\s+)?branch\b"
                  r"|\b(?:do\s+not|don't|never|must\s+not|not\s+to)\s+(?:\w+(?:,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+)){0,5}land\b"
                  r"|\bask\b[^.;]{0,40}\bbefore\s+(?:landing|merging)\b|\bland:\s*ask\b", re.IGNORECASE)


def says_stay(text, branch=""):
    """The words of a run's prompt or item that keep its work on its branch, "" when there are none.
    branch is the run's own: "keep it on <branch>" counts without the word branch.
    The footer crow adds to every prompt and the run rows of a Logics doc are left out."""
    text = text.split(RUN_FOOTER.split("{cap}")[0].split(":")[0], 1)[0].split("\n# Executions", 1)[0]
    text = " ".join(text.replace("`", "").replace("*", "").split())
    m = STAY.search(text)
    if not m and branch:
        m = re.search(_KEEP_ON + rf"[\"']?{re.escape(branch)}(?![\w/-]|\.\w)", text, re.IGNORECASE)
    return m.group(0) if m else ""


RUN_RECORD = re.compile(r"chg\[MD\]: \S+ run record")  # subject of a commit that holds only a run's Executions row


def run_record_subject(ref):
    """The subject of the commit that records a run in its Logics doc. land.go writes the same one."""
    m = LOGICS_REF.match(ref)
    return f"chg[MD]: {m.group(0) if m else ref} run record"


def without_executions(text):
    """A Logics doc without its Executions heading, table rows and blank lines around them."""
    out, inside = [], False
    for line in text.splitlines():
        if line.startswith("# "):
            inside = line.strip() == "# Executions"
            if inside:
                continue
        if inside and (not line.strip() or line.startswith("|")):
            continue
        out.append(line.rstrip())
    return "\n".join(out).strip()


def _ref_pattern(ref):
    m = LOGICS_REF.fullmatch(ref.strip())
    if m:  # item_220 also matches the branch name item-220
        return re.compile(rf"(?<![A-Za-z0-9]){m.group(1)}[_-]0*{int(m.group(2))}(?![0-9])")
    return re.compile(rf"(?<![A-Za-z0-9]){re.escape(ref.strip())}(?![A-Za-z0-9])", re.IGNORECASE)


def unlanded(repo, ref=""):
    """Local branches holding commits that are not on the default branch (a cherry-picked copy counts as landed).
    Each entry: branch, worktree (or ""), commits [(sha, subject)], refs (Logics ids the commits or branch name).
    With ref, only branches whose name or unlanded commit messages name it. Work done there is not done until
    it lands: a second session on the same item would build it again."""
    def g(*args):
        r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=15, check=False)
        return r.stdout if r.returncode == 0 else ""
    base = g("symbolic-ref", "--short", "refs/remotes/origin/HEAD").strip()
    base = base or next((b for b in ("main", "master") if g("rev-parse", "--verify", "-q", b).strip()), "")
    if not base:
        return []
    trees, cur = {}, None
    for line in g("worktree", "list", "--porcelain").splitlines():
        if line.startswith("worktree "):
            cur = line[9:]
        elif line.startswith("branch refs/heads/"):
            trees[line[18:]] = cur
    want = _ref_pattern(ref) if ref else None
    out = []
    for br in g("for-each-ref", "--format=%(refname:short)", "refs/heads").split():
        if br == base or base.endswith("/" + br):
            continue
        log = g("log", "--cherry-pick", "--right-only", "--no-merges", "--format=%h%x00%s%x00%b%x1e", f"{base}...{br}")
        commits, text = [], br
        for rec in filter(str.strip, log.split("\x1e")):
            sha, subj, body = (rec.strip("\n").split("\x00") + ["", ""])[:3]
            commits.append((sha, subj))
            text += "\n" + subj + "\n" + body
        if all(RUN_RECORD.fullmatch(s) for _, s in commits) or (want and not want.search(text)):
            continue  # no commit, or only run records: no work to land
        refs = sorted({f"{k}_{int(n):03d}" for k, n in LOGICS_REF.findall(text)})
        out.append({"branch": br, "worktree": trees.get(br, ""), "commits": commits, "refs": refs})
    return out


def unlanded_note(found, ref):
    """One line per branch for a hand-off note or a refusal."""
    return "\n".join(f"- {ref}: {len(f['commits'])} commits on branch `{f['branch']}` not on main"
                     f"{' (worktree ' + f['worktree'] + ')' if f['worktree'] else ''}, last: {f['commits'][0][1]}"
                     for f in found)
