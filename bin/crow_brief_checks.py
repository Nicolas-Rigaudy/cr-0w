"""Brief live checks (item_399): open threads whose work landed or whose person answered, replies to
waited-on mail and pipelines that turned red since the last brief.

crow-gather brief calls live_checks() and embeds the result as `live_checks`. Read only on the forges and the
mailbox. The one write is <state>/brief-checks.json, the last-brief marker: {date, at, since, base, red}.
Within one day every brief compares against the same base, so a second brief that day shows the same news.
"""
import datetime as dt
import json
import os
import re
import subprocess
import unicodedata
from pathlib import Path
from urllib.parse import quote

import crow_lib
import crow_threads

STATE = "brief-checks.json"
LOOKBACK_DAYS = 21  # oldest waited-on mail a reply is searched for
MR_CALLS = 12  # forge calls per brief for MR states named in threads
FORGE_TIMEOUT = 10  # seconds per forge call
MAIL_LIMIT = 150  # rows crow-gather asks crow-today mail for: that many back means older mail was cut
SECTIONS = ("me", "waiting")  # the brief shows these; Crow is left out on purpose
# cdx remaps HOME; glab and gh keep their login in the real one.
ENV = {**os.environ, "HOME": crow_lib.real_home()}


def utc(when):
    """ISO time in UTC with a Z, the form Graph returns; a bare date stays a date."""
    if not when or len(when) == 10:
        return when
    t = dt.datetime.fromisoformat(when)
    if t.tzinfo is None:
        t = t.astimezone()
    return t.astimezone(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def fold(text):
    text = unicodedata.normalize("NFKD", (text or "").casefold())
    return "".join(c for c in text if not unicodedata.combining(c))


def names(who):
    """First name of each person in a `who` field: "Ann (Acme), Bob" -> ["ann", "bob"]."""
    out = []
    for part in re.split(r",|&|/|\band\b|\bet\b", re.sub(r"\([^)]*\)", "", who or "")):
        words = re.findall(r"\w+", fold(part))
        if words and len(words[0]) >= 3:
            out.append(words[0])
    return out


def from_person(mail, who):
    """True when the mail's sender carries one of the names in `who`."""
    words = set(re.findall(r"\w+", fold(mail.get("from"))))
    return any(n in words for n in names(who))


def replies(who, mails, since):
    """Inbox mails from the person since `since` (date or ISO time), oldest first."""
    since = utc(since) or ""
    hits = [m for m in mails if m.get("folder") == "inbox" and (m.get("at") or "") >= since and from_person(m, who)]
    return sorted(hits, key=lambda m: m.get("at") or "")


def project_index(reg):
    """{thread tag: project} for every registered name and alias."""
    out = {}
    for p in reg.get("projects") or []:
        if isinstance(p, dict) and p.get("name"):
            for tag in (p["name"], *(p.get("aliases") or [])):
                out[tag] = p
    return out


def forge_api(cmd):
    r = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=FORGE_TIMEOUT, env=ENV)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[-200:] or "failed")
    return json.loads(r.stdout or "null")


FORGE_ERRORS = (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired)


def fetch_mr_state(project, number, call=forge_api):
    """Like mr_state, but a failed forge call raises."""
    forge, remote = project.get("forge"), project.get("remote")
    if not remote or forge not in ("gitlab", "github"):
        return None
    if forge == "gitlab":
        return (call(["glab", "api", f"projects/{quote(remote, safe='')}/merge_requests/{number}"]) or {}).get("state")
    pr = call(["gh", "api", f"repos/{remote}/pulls/{number}"]) or {}
    if pr.get("merged_at"):
        return "merged"
    return {"open": "opened"}.get(pr.get("state"), pr.get("state"))


def mr_state(project, number, call=forge_api):
    """'merged', 'opened' or 'closed' for MR or PR `number` of a registered project; None when unknown."""
    try:
        return fetch_mr_state(project, number, call)
    except FORGE_ERRORS:
        return None


def mr_checker(index, call=forge_api, limit=MR_CALLS, skip=()):
    """mr_state(tag, number) for crow_threads.verdict, memoised and capped at `limit` forge calls.
    A forge in `skip` (crow-mrs reported it failing) is never called; one failed call stops that forge."""
    seen, dead = {}, set(skip)

    def check(tag, number):
        key = (tag, number)
        if key not in seen:
            proj = index.get(tag)
            if proj is None or proj.get("forge") in dead or len(seen) >= limit:
                return None
            try:
                seen[key] = fetch_mr_state(proj, number, call)
            except FORGE_ERRORS:
                dead.add(proj.get("forge"))
                return None
        return seen[key]
    return check


def thread_items(docs):
    """Open items of the threads doc in the sections the brief shows."""
    return [it for d in docs if d["source"] == "threads" for it in d["items"]
            if it["kind"] != "settled" and (it.get("section") or "").strip().lower() in SECTIONS]


def waiting_items(docs, today):
    """Waited-on items of every pending source with a person: {who, since, text, source}."""
    floor = (today - dt.timedelta(LOOKBACK_DAYS)).isoformat()
    out = []
    for d in docs:
        for it in d["items"]:
            if it["kind"] != "waiting" or not it.get("who"):
                continue
            since = it.get("touched") or it.get("since") or floor
            out.append({"who": it["who"], "since": since, "source": d["source"],
                        "text": " ".join((it.get("title") or "").split())[:140]})
    return out


def mail_cover(mails, start):
    """First date the mail rows cover in full: the read start, or the day after the oldest row when the read
    hit MAIL_LIMIT and older mail was cut."""
    if len(mails) < MAIL_LIMIT:
        return start
    oldest = min((m.get("at") or "")[:10] for m in mails) if mails else start
    try:
        after = (dt.date.fromisoformat(oldest) + dt.timedelta(1)).isoformat()
    except ValueError:
        return dt.date.max.isoformat()
    return max(start or "", after)


def thread_flags(items, index, mails, check, today, mail_start=None):
    """Flag per open thread: 'looks done' (Logics item Done, branch or MR merged) or, for a waited-on person,
    'replied', 'no reply' or 'not checked' when the thread is older than the mail read covers.
    mails None: the mailbox was not read, no mail flag. mail_start: date the mail read started."""
    repos = {tag: p.get("path") for tag, p in index.items()}
    cover = mail_cover(mails, mail_start or "") if mails is not None else None
    out = []
    for it in items:
        m = crow_threads.LINE.match(it["raw"].split("\n", 1)[0])
        if not m:
            continue
        date, tag, body = m.groups()
        text = " ".join(body.split())[:140]
        action, why = crow_threads.verdict(tag, body, repos, check)
        if action == "drop":
            out.append({"flag": "looks done", "why": why, "thread": f"[{tag}] {text}"})
            continue
        if mails is None or not it.get("who"):
            continue
        got = replies(it["who"], mails, date)
        if got:
            last = got[-1]
            out.append({"flag": "replied", "why": f"{last['from']} on {last['at'][:10]}: {last['subject'][:80]}"
                        " (match on first name)", "thread": f"[{tag}] {text}"})
        elif it["kind"] == "waiting":
            try:
                days = (today - dt.date.fromisoformat(date)).days
            except ValueError:
                continue  # odd date on the line: no age, no flag
            if date < cover:
                out.append({"flag": "not checked", "why": f"not checked before {cover}", "thread": f"[{tag}] {text}"})
            else:
                out.append({"flag": "no reply", "why": f"waiting since {days} days", "thread": f"[{tag}] {text}"})
    return out


def new_replies(waiting, mails, since):
    """Replies from waited-on people received since the last brief, one row per mail."""
    out, seen = [], set()
    for w in waiting:
        start = max(utc(since) or "", w["since"])
        for m in replies(w["who"], mails, start):
            if m.get("id") in seen:
                continue
            seen.add(m.get("id"))
            out.append({"who": w["who"], "match": "first name", "from": m.get("from"), "at": m.get("at"), "subject": m.get("subject"),
                        "preview": (m.get("preview") or "")[:160], "waiting_on": w["text"]})
    return sorted(out, key=lambda r: r["at"] or "")


def red_pipelines(mrs):
    """{key: row} of red pipelines in crow-gather's `mrs`: open MRs and default branches. None when unread."""
    if not isinstance(mrs, dict) or "rows" not in mrs:
        return None
    out = {}
    for r in mrs.get("rows") or []:
        if r.get("pipeline") == "failed":
            out[f"{r.get('project')} {r.get('ref')}"] = {"where": f"{r.get('project')} {r.get('ref')}",
                                                         "title": r.get("title"), "failure": r.get("failure")}
    for r in mrs.get("red_mains") or []:
        out[f"{r.get('project')} {r.get('branch')}"] = {"where": f"{r.get('project')} {r.get('branch')}",
                                                        "failure": r.get("failure"), "url": r.get("url")}
    return out


def marker(state, today, now, reds, fallback, write=True):
    """(since, base) of the last brief; with write, record this brief. reds None keeps the recorded reds."""
    path = Path(state) / STATE
    try:
        prev = json.loads(path.read_text())
    except (OSError, ValueError):
        prev = {}
    if not isinstance(prev, dict):
        prev = {}
    if prev.get("date") == today:
        since, base = prev.get("since"), prev.get("base")
    else:
        since, base = prev.get("at"), prev.get("red")
    since = since if isinstance(since, str) and since else fallback
    base = base if isinstance(base, list) else None
    kept = prev.get("red") if isinstance(prev.get("red"), list) else None
    if write:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"date": today, "at": now, "since": since, "base": base,
                                    "red": sorted(reds) if reds is not None else kept}))
    return since, base


def mail_since(waiting, since, today):
    """Start date of the mailbox read: the oldest waited-on item, at most LOOKBACK_DAYS back."""
    floor = (today - dt.timedelta(LOOKBACK_DAYS)).isoformat()
    dates = [w["since"][:10] for w in waiting] + [(utc(since) or today.isoformat())[:10]]
    return max(floor, min(dates))


def live_checks(docs, reg, mrs, mails, state, today=None, now=None, fallback=None, check=None, write=True,
                mail_start=None):
    """The `live_checks` key of crow-gather brief.

    mails: the inbox and sent rows of `crow-today mail`, or a string saying why the mailbox was not read. Then
    `mail_to_check` lists the waited-on people for the brief to look up through a mail connector.
    check: mr_state(tag, number) or None to skip forge calls. mail_start: date the mail read started.
    """
    today = today or dt.date.today()
    now = now or dt.datetime.now(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    reds = red_pipelines(mrs)
    since, base = marker(state, today.isoformat(), now, reds, fallback or (today - dt.timedelta(1)).isoformat(), write)
    index = project_index(reg)
    waiting = waiting_items(docs, today)
    read_ok = isinstance(mails, list)
    out = {"since_last_brief": since,
           "threads": thread_flags(thread_items(docs), index, mails if read_ok else None, check, today,
                                  mail_start or mail_since(waiting, since, today))}
    if read_ok:
        out["mail_replies"] = new_replies(waiting, mails, since)
    else:
        out["mail_unread"] = mails
        out["mail_to_check"] = [{"who": w["who"], "since": w["since"], "text": w["text"]} for w in waiting]
    if mrs is None:  # forge brick off
        pass
    elif reds is None:
        out["red_pipelines"] = {"error": "MR data not read"}
    else:
        out["red_pipelines"] = {"new": [row for key, row in sorted(reds.items()) if base is None or key not in base],
                                "still_red": sorted(k for k in reds if base is not None and k in base)}
    return out
