"""Brief live checks (item_399): bin/crow_brief_checks.py and its wiring in crow-gather brief."""
import datetime as dt
import json
import sys

from conftest import BIN
from test_crow_threads import make_repo

sys.path.insert(0, str(BIN))
import crow_brief_checks as cb

TODAY = dt.date(2026, 12, 16)
MAILS = [
    {"id": "1", "at": "2026-12-10T08:00:00Z", "folder": "inbox", "from": "Bob Martin", "subject": "old", "preview": ""},
    {"id": "2", "at": "2026-12-15T09:00:00Z", "folder": "inbox", "from": "Bob Martin", "subject": "re: quote",
     "preview": "here it is"},
    {"id": "3", "at": "2026-12-15T10:00:00Z", "folder": "sentitems", "from": "Bob Martin", "subject": "mine"},
    {"id": "4", "at": "2026-12-15T11:00:00Z", "folder": "inbox", "from": "Carol Smith", "subject": "hello"},
]


def item(raw, kind="waiting", who="", section="Waiting", title=None):
    return {"raw": raw, "kind": kind, "who": who, "section": section, "title": title or raw[6:],
            "touched": raw[6:16], "source": "threads"}


def test_names_take_first_names_and_drop_parentheses():
    assert cb.names("Ann Lee (Acme), Bob & Éloïse / Jo and Max") == ["ann", "bob", "eloise", "max"]
    assert cb.names("") == []


def test_replies_keep_inbox_since_date_from_the_person():
    assert [m["id"] for m in cb.replies("Bob", MAILS, "2026-12-12")] == ["2"]
    assert [m["id"] for m in cb.replies("Bob", MAILS, "2026-12-01")] == ["1", "2"]
    assert cb.replies("Dan", MAILS, "2026-12-01") == []


def test_mr_state_reads_gitlab_and_github():
    calls = []

    def call(cmd):
        calls.append(cmd)
        return {"state": "merged"} if cmd[0] == "glab" else {"state": "closed", "merged_at": "2026-12-01"}
    assert cb.mr_state({"forge": "gitlab", "remote": "grp/app"}, "7", call) == "merged"
    assert calls[0] == ["glab", "api", "projects/grp%2Fapp/merge_requests/7"]
    assert cb.mr_state({"forge": "github", "remote": "me/tool"}, "3", call) == "merged"
    assert cb.mr_state({"forge": "github", "remote": "me/tool"}, "3", lambda c: {"state": "open"}) == "opened"
    assert cb.mr_state({"forge": "none"}, "3", call) is None

    def boom(cmd):
        raise RuntimeError("401")
    assert cb.mr_state({"forge": "gitlab", "remote": "g/a"}, "1", boom) is None


def test_mr_checker_memoises_and_caps():
    calls = []
    index = {"app": {"forge": "gitlab", "remote": "g/app"}}
    check = cb.mr_checker(index, lambda c: calls.append(c) or {"state": "opened"}, limit=2)
    assert check("app", "1") == "opened" and check("app", "1") == "opened"
    assert check("app", "2") == "opened"
    assert check("app", "3") is None and check("other", "1") is None
    assert len(calls) == 2


# AC2: a thread whose item is Done or whose MR merged looks done; a waited-on person who wrote back is flagged.
def test_thread_flags_done_merged_replied_and_no_reply(tmp_path):
    repo = make_repo(tmp_path)
    index = {"demo": {"path": str(repo), "forge": "gitlab", "remote": "g/demo"}}
    items = [item("- [ ] 2026-12-01 [demo] item_001: ship it", kind="me", section="Me"),
             item("- [ ] 2026-12-01 [demo] land !42 after review", kind="me", section="Me"),
             item("- [ ] 2026-12-12 [demo] Bob: send the quote", who="Bob"),
             item("- [ ] 2026-12-06 [demo] Dan: sign the form", who="Dan")]
    flags = cb.thread_flags(items, index, MAILS, lambda tag, n: "merged" if n == "42" else None, TODAY)
    assert [(f["flag"], f["why"][:14]) for f in flags] == [
        ("looks done", "item_001 is Do"), ("looks done", "MR !42 merged"),
        ("replied", "Bob Martin on "), ("no reply", "waiting since ")]
    assert flags[3]["why"] == "waiting since 10 days"
    # mailbox unread: only the landed flags
    assert [f["flag"] for f in cb.thread_flags(items, index, None, None, TODAY)] == ["looks done"]


def test_new_replies_since_last_brief_and_not_before_the_wait():
    waiting = [{"who": "Bob", "since": "2026-12-01", "text": "quote"},
               {"who": "Bob Martin", "since": "2026-12-01", "text": "same person"}]
    rows = cb.new_replies(waiting, MAILS, "2026-12-14T00:00:00Z")
    assert [(r["subject"], r["waiting_on"]) for r in rows] == [("re: quote", "quote")]
    assert cb.new_replies([{"who": "Bob", "since": "2026-12-16", "text": "x"}], MAILS, "2026-12-01") == []


def test_red_pipelines_keys_open_mrs_and_mains():
    mrs = {"rows": [{"project": "app", "ref": "!7", "pipeline": "failed", "title": "t", "failure": "lint"},
                    {"project": "app", "ref": "!8", "pipeline": "success"}],
           "red_mains": [{"project": "app", "branch": "main", "failure": "test", "url": "u"}]}
    assert sorted(cb.red_pipelines(mrs)) == ["app !7", "app main"]
    assert cb.red_pipelines({"error": "boom"}) is None


def test_marker_keeps_one_base_per_day(tmp_path):
    since, base = cb.marker(tmp_path, "2026-12-15", "2026-12-15T07:00:00Z", {"a": 1}, "2026-12-14")
    assert (since, base) == ("2026-12-14", None)
    # second brief that day: same since and base
    assert cb.marker(tmp_path, "2026-12-15", "2026-12-15T12:00:00Z", {"a": 1, "b": 1}, "x") == ("2026-12-14", None)
    # next day: since = last brief, base = its reds
    assert cb.marker(tmp_path, "2026-12-16", "2026-12-16T07:00:00Z", None, "x") == ("2026-12-15T12:00:00Z", ["a", "b"])
    saved = json.loads((tmp_path / cb.STATE).read_text())
    assert saved["red"] == ["a", "b"]  # unread reds keep the recorded ones


def test_marker_without_write_leaves_no_file(tmp_path):
    cb.marker(tmp_path, "2026-12-16", "t", {}, "2026-12-15", write=False)
    assert not (tmp_path / cb.STATE).exists()


# AC3: replies to waited-on mail and pipelines red since the last brief.
def test_live_checks_lists_new_replies_and_new_reds(tmp_path):
    docs = [{"source": "threads", "items": [item("- [ ] 2026-12-12 [demo] Bob: send the quote", who="Bob")]}]
    (tmp_path / cb.STATE).write_text(json.dumps({"date": "2026-12-15", "at": "2026-12-15T08:00:00Z",
                                                 "red": ["app main"]}))
    mrs = {"rows": [{"project": "app", "ref": "!7", "pipeline": "failed"}],
           "red_mains": [{"project": "app", "branch": "main"}]}
    out = cb.live_checks(docs, {"projects": []}, mrs, MAILS, tmp_path, today=TODAY, now="2026-12-16T07:00:00Z")
    assert out["since_last_brief"] == "2026-12-15T08:00:00Z"
    assert [r["subject"] for r in out["mail_replies"]] == ["re: quote"]
    assert [r["where"] for r in out["red_pipelines"]["new"]] == ["app !7"]
    assert out["red_pipelines"]["still_red"] == ["app main"]
    assert [f["flag"] for f in out["threads"]] == ["replied"]


def test_live_checks_hands_the_mail_list_to_the_connector_when_unread(tmp_path):
    docs = [{"source": "threads", "items": [item("- [ ] 2026-12-12 [demo] Bob: send the quote", who="Bob")]}]
    out = cb.live_checks(docs, {}, None, "mail brick off", tmp_path, today=TODAY, now="t", write=False)
    assert out["mail_unread"] == "mail brick off"
    assert out["mail_to_check"] == [{"who": "Bob", "since": "2026-12-12", "text": "2026-12-12 [demo] Bob: send the quote"}]
    assert "mail_replies" not in out and "red_pipelines" not in out
    out = cb.live_checks(docs, {}, {"error": "x"}, [], tmp_path, today=TODAY, now="t", write=False)
    assert out["red_pipelines"] == {"error": "MR data not read"} and out["mail_replies"] == []


def test_mail_since_floors_at_lookback():
    waiting = [{"since": "2026-10-01"}, {"since": "2026-12-10"}]
    assert cb.mail_since(waiting, "2026-12-15", TODAY) == "2026-11-25"
    assert cb.mail_since([], "2026-12-15T08:00:00Z", TODAY) == "2026-12-15"


def test_gather_brief_offline_carries_live_checks(hub):
    from test_crow_gather import gather, setup
    home, _ = hub
    env = setup(hub)
    data = gather(hub, "brief", env=env)
    live = data["live_checks"]
    assert "since_last_brief" in live and isinstance(live["threads"], list)
    assert "mail_to_check" in live and "mail_replies" not in live
    assert (home / "local" / "state" / cb.STATE).exists()
    data = gather(hub, "brief", "--no-apply", env=env)
    assert data["live_checks"]["since_last_brief"] == live["since_last_brief"]
