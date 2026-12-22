"""Credential checks (item_386): cdx account logins, gh and glab tokens, keyring service tokens.

Read only, apart from one cdx quota refresh when a usable account's reading is stale. Never reads a secret value: cdx status gives auth state and days left, gh and glab
answer through their exit code (and the GitLab token's own expiry date when it is a personal
access token), keyring items are listed without values and dated from local/tokens.yaml.

findings() returns one row per problem: {service, level, ref, title, fix}. level is fail
(broken now) or warn (expires within SOON days, or a quota reading a refresh does not bring back). title is what a phone notice shows:
service, problem and fix command, no secret, at most 80 characters.
"""
import datetime as dt
import json
import os
import subprocess

import crow_lib

REFRESHABLE = ("claude", "codex")  # providers `cdx status --fresh` measures again
SOON = 7  # days: an expiry this close is a warning
TITLE_MAX = 80


def _run(args, env=None, timeout=30):
    try:
        return subprocess.run(args, check=False, capture_output=True, text=True, env=env, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None


def tool_env():
    """gh and glab read their config under HOME: a cdx session remaps it, so point it back."""
    env = dict(os.environ)
    env["HOME"] = crow_lib.real_home()
    return env


def finding(service, level, key, problem, fix):
    tail = f", run {fix}"
    head = f"{service}: {problem}"
    if len(head) + len(tail) > TITLE_MAX:  # the fix command is what the owner needs: cut the head
        head = head[:max(TITLE_MAX - len(tail) - 1, 0)] + "…"
    title = (head + tail)[:TITLE_MAX]
    return {"service": service, "level": level, "ref": f"{service}:{key}", "title": title,
            "problem": problem, "fix": fix}


def days_word(n):
    return "today" if n <= 0 else ("in 1 day" if n == 1 else f"in {n} days")


def cdx_findings(rows):
    """Enabled cdx accounts whose login is broken or expires soon."""
    out = []
    for r in rows:
        name = r.get("session_name") or r.get("label")
        if not name or r.get("enabled") is False:
            continue
        fix = f"cdx login {name}"
        status = (r.get("auth_status") or "").strip()
        if status and status != "authenticated":
            out.append(finding(f"cdx {name}", "fail", "auth", f"login {status}", fix))
            continue
        days = r.get("auth_expires_in_days")
        if isinstance(days, (int, float)) and days <= SOON:
            if days < 0:
                out.append(finding(f"cdx {name}", "fail", "expired", "login expired", fix))
            else:
                # one ref for the whole window: the day count changes daily, the notice must not
                out.append(finding(f"cdx {name}", "warn", "expiring",
                                   f"login expires {days_word(int(days))}", fix))
    return out


class SourceDown(RuntimeError):
    """A credential source did not answer: the check must not read as fine."""


def cdx_status_rows():
    """(rows, quota freshness limit in seconds) of the cached cdx status."""
    r = _run(["cdx", "status", "--cached", "--json"], env=crow_lib.cdx_env(), timeout=60)
    if r is None or r.returncode != 0:
        raise SourceDown("cdx status did not answer")
    try:
        data = json.loads(r.stdout)
        return data.get("rows") or [], data.get("quota_freshness_seconds") or crow_lib.QUOTA_FRESHNESS_SECONDS
    except (ValueError, AttributeError):
        raise SourceDown("cdx status gave no JSON") from None


def session_command(name):
    """Opens a session on the account with a first message: Claude Code then renews the access token cdx reads with."""
    home = os.path.realpath(crow_lib.data_home())
    project = next((p["name"] for p in crow_lib.registry().get("projects") or [] if p.get("name") and p.get("path")
                    and os.path.realpath(p["path"]) == home), "<project>")
    return f"crow open --account {name} {project} hi"


def quota_findings(rows, limit, policies, fetch=None):
    """(rows, findings): usable accounts whose quota reading is stale and stays stale after one refresh.
    policies: crow_lib.account_policies(). fetch: status_rows stand-in for tests. A live session holding the
    account (auth_locked) raises nothing. SourceDown when the refresh does not answer."""
    by_name = {r["session_name"]: r for r in rows if r.get("session_name")}
    names = [n for n, r in by_name.items()
             if r.get("enabled") is not False and (r.get("provider") or "claude") in REFRESHABLE
             and crow_lib.row_policy(r, policies) in ("use", "ask-first")
             and not any(f["level"] == "fail" for f in cdx_findings([r]))]
    if not any(crow_lib.quota_untrusted(by_name[n], limit=limit) for n in names):
        return rows, []
    fresh, limit = crow_lib.refresh_stale(by_name, names, limit, fetch)
    if fresh is by_name:
        raise SourceDown("cdx status --fresh did not answer")
    # the ref holds while the reading is stuck: its age and reason change, the notice must not
    found = [finding(f"cdx {n}", "warn", "quota-stuck", "quota reading stuck", session_command(n))
             for n in names if crow_lib.quota_untrusted(fresh.get(n), limit=limit)
             and not any(f["level"] == "fail" for f in cdx_findings([fresh[n]]))]
    return list(fresh.values()), found


def forge_findings(run=_run, today=None):
    """gh and glab: logged in (exit code of `auth status`); a GitLab personal access token near its expiry."""
    today = today or dt.date.today()
    env = tool_env()
    out = []
    for tool, fix in (("gh", "gh auth login"), ("glab", "glab auth login")):
        r = run([tool, "auth", "status"], env=env)
        if r is None:
            continue  # not installed: nothing to watch
        if r.returncode != 0:
            r = run([tool, "auth", "status"], env=env)  # once more: a network blip is not a lost login
        if r is not None and r.returncode != 0:
            out.append(finding(tool, "fail", "auth", "not logged in", fix))
            continue
        if tool == "glab":
            pat = run(["glab", "api", "personal_access_tokens/self"], env=env)
            try:
                expires = json.loads(pat.stdout).get("expires_at") if pat and pat.returncode == 0 else None
            except ValueError:
                expires = None
            try:
                days = (dt.date.fromisoformat(str(expires)[:10]) - today).days if expires else None
            except ValueError:
                days = None
            if days is not None:
                if days < 0:
                    out.append(finding(tool, "fail", "expired", "token expired", fix))
                elif days <= SOON:
                    out.append(finding(tool, "warn", f"expires:{expires}", f"token expires {days_word(days)}", fix))
    return out


def keyring_findings(tokens, items, today=None):
    """Registry tokens (local/tokens.yaml) missing from the keyring or near their expiry date."""
    today = today or dt.date.today()
    stored = {i.get("service") for i in items}
    out = []
    for t in tokens:
        service = t.get("service")
        if not service:
            continue
        fix = f"crow secret set {service}"
        if items and service not in stored:  # no items at all: the keyring is locked or unreachable
            out.append(finding(service, "fail", "missing", "token not in the keyring", fix))
            continue
        expiry = t.get("expiry")
        if not expiry:
            continue
        try:
            days = (dt.date.fromisoformat(str(expiry)) - today).days
        except ValueError:
            continue
        if days < 0:
            out.append(finding(service, "fail", f"expired:{expiry}", "token expired", fix))
        elif days <= SOON:
            out.append(finding(service, "warn", f"expires:{expiry}", f"token expires {days_word(days)}", fix))
    return out


def registry_tokens():
    import yaml
    path = os.path.join(crow_lib.data_home(), "local", "tokens.yaml")
    try:
        with open(path, encoding="utf-8") as fh:
            return (yaml.safe_load(fh) or {}).get("tokens") or []
    except FileNotFoundError:
        return []


def findings():
    """Every credential problem on this machine, fail rows first."""
    rows, stuck = quota_findings(*cdx_status_rows(), crow_lib.account_policies())
    out = cdx_findings(rows) + stuck + forge_findings() + \
        keyring_findings(registry_tokens(), crow_lib.secret_items())
    return sorted(out, key=lambda f: (f["level"] != "fail", f["service"]))
