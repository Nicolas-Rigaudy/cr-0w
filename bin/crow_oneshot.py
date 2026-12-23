"""Account pick, usage-limit check and failure alert shared by the routine one-shots (crow-toolwatch, crow-retro).

cdx reports a run cut by the provider's usage limit as budget_unverifiable when it carries a USD budget:
the refused call names no model and uses no token, so nothing can be priced (item_474).
"""
import json
import os
import re
import subprocess
import sys

import crow_lib

BIN = os.path.dirname(os.path.realpath(__file__))
OUT_OF_QUOTA = 75  # exit code: no account has quota left, try again later
TRIES = 2          # the picked account, then the next ranked one
LIMIT = re.compile(r"hit your (?:[\w-]+ ){0,3}limit|usage[ _]limit", re.IGNORECASE)
CAUSE_CHARS = 200


def error_text(res):
    err = res.get("error")
    if isinstance(err, dict):
        return f"{err.get('code')}: {err.get('message')}"
    return str(err or res.get("message") or "no error given")


def _stdout_errors(res):
    """Error texts the provider printed in the run's stdout log, with whether each is a 429."""
    path = res.get("stdout_path") or (res.get("artifacts") or {}).get("stdout_path")
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            objs = crow_lib._json_objects(fh.read())
    except (OSError, TypeError):
        return
    for o in objs:
        if o.get("type") == "result" and o.get("is_error"):
            yield str(o.get("result") or ""), o.get("api_error_status") == 429
        elif o.get("type") in ("error", "turn.failed"):  # codex
            err = o.get("error")
            yield str(o.get("message") or (err.get("message") if isinstance(err, dict) else err) or ""), False


def _no_usage(res):
    """True when cdx measured the run and it used no token; unknown usage is not zero usage."""
    rows = [a.get("usage") for a in res.get("attempts") or [] if isinstance(a, dict)] or [res.get("usage")]
    return all(isinstance(u, dict) and u.get("total_tokens") == 0 for u in rows)


def quota_cause(res):
    """Why the run counts as "account out of quota", or None when it does not."""
    for text, refused in _stdout_errors(res):
        if refused or LIMIT.search(text):
            return " ".join(text.split())[:CAUSE_CHARS] or "usage limit (429)"
    if res.get("ok"):
        return None
    err = res.get("error")
    if LIMIT.search(error_text(res)):
        return error_text(res)[:CAUSE_CHARS]
    if isinstance(err, dict) and err.get("code") == "budget_unverifiable" and _no_usage(res):
        return "the provider refused the run before any token was used"
    return None


def pick_account(skip=()):
    """(account, None) from the hub ranking and its floors, or (None, reason)."""
    cmd = [sys.executable, os.path.join(BIN, "crow-accounts"), "pick", "--scope", "hub", "--on-busy", "allow"]
    r = subprocess.run(cmd + (["--skip", ",".join(skip)] if skip else []), check=False, capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip(), None
    lines = r.stderr.strip().splitlines()
    return None, lines[-1] if lines else "crow-accounts pick failed"


def run(launch):
    """launch(account) -> cdx result, on the picked account, then once on the next one when the first is out of
    quota. CROW_ACCOUNT forces the account and never moves. The result carries `account`, and `quota` when no
    account could take the run."""
    forced = os.environ.get("CROW_ACCOUNT")
    tried, causes = [], []
    while len(tried) < TRIES:
        name, why = (forced, None) if forced else pick_account(tried)
        if not name:
            causes.append(why)
            break
        try:
            res = launch(name)
        except (OSError, subprocess.CalledProcessError) as e:  # cdx or crow-accounts missing or refusing
            res = {"ok": False, "error": str(e)}
        cause = quota_cause(res)
        if not cause:
            return {**res, "account": name}
        tried.append(name)
        causes.append(f"{name} out of quota: {cause}")
        if forced:
            break
    return {"ok": False, "quota": True, "account": ", ".join(tried) or None, "error": "; ".join(causes)}


def cdx_json(out):
    """The JSON result of `cdx run --json`, or an error result holding what it printed."""
    try:
        res = json.loads(out.stdout)
    except ValueError:
        res = None
    return res if isinstance(res, dict) else {"ok": False, "error": (out.stderr or out.stdout)[-400:]}


def write_alert(state, watcher, day=None, account=None, cause=None):
    """Write the watcher alert crow-core pushes to Nest (item_386), one notice per day; no cause clears it."""
    alerts = []
    if cause:
        title = f"{watcher} failed ({account or 'no account'}): {' '.join(str(cause).split())}"
        alerts = [{"ref": f"failed-{day}", "title": title[:300], "url": "/ops"}]
    path = os.path.join(state, "alerts", f"{watcher}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump({"alerts": alerts}, fh, indent=1)
        fh.write("\n")
    os.replace(path + ".tmp", path)
