"""Credential watch (item_386): findings, alert file, no secret anywhere."""
import datetime as dt
import importlib.machinery
import importlib.util
import json
import os
import sys
import types
from pathlib import Path

BIN = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bin")
sys.path.insert(0, BIN)
import crow_credentials as cc

TODAY = dt.date(2026, 12, 17)
SECRET = "glpat-SUPERSECRETVALUE"


def load_watch():
    loader = importlib.machinery.SourceFileLoader("crow_credwatch", os.path.join(BIN, "crow-credwatch"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod


def fake_run(answers):
    def run(args, env=None):
        key = " ".join(args)
        if key not in answers:
            return None
        code, out = answers[key]
        return types.SimpleNamespace(returncode=code, stdout=out, stderr=f"Token: {SECRET}")
    return run


def test_cdx_broken_and_expiring_accounts():
    rows = [{"session_name": "a", "enabled": True, "auth_status": "authenticated", "auth_expires_in_days": None},
            {"session_name": "b", "enabled": True, "auth_status": "expired"},
            {"session_name": "c", "enabled": True, "auth_status": "authenticated", "auth_expires_in_days": 5},
            {"session_name": "d", "enabled": True, "auth_status": "authenticated", "auth_expires_in_days": 30},
            {"session_name": "e", "enabled": False, "auth_status": "logged-out"}]
    got = {f["service"]: f for f in cc.cdx_findings(rows)}
    assert set(got) == {"cdx b", "cdx c"}
    assert got["cdx b"]["level"] == "fail" and got["cdx b"]["title"] == "cdx b: login expired, run cdx login b"
    assert got["cdx c"]["level"] == "warn" and "in 5 days" in got["cdx c"]["title"]
    # the ref holds for the whole window, so the notice is sent once
    rows[2]["auth_expires_in_days"] = 4
    assert cc.cdx_findings(rows)[1]["ref"] == got["cdx c"]["ref"]


def test_forge_tokens_never_leak_the_secret():
    expires = (TODAY + dt.timedelta(days=3)).isoformat()
    run = fake_run({"gh auth status": (1, f"Token: {SECRET}"), "glab auth status": (0, ""),
                    "glab api personal_access_tokens/self": (0, json.dumps({"expires_at": expires, "token": SECRET}))})
    found = cc.forge_findings(run=run, today=TODAY)
    assert [(f["service"], f["level"]) for f in found] == [("gh", "fail"), ("glab", "warn")]
    assert found[0]["fix"] == "gh auth login" and "in 3 days" in found[1]["title"]
    assert SECRET not in json.dumps(found)


def test_forge_skips_a_missing_tool_and_an_oauth_token():
    run = fake_run({"glab auth status": (0, ""), "glab api personal_access_tokens/self": (1, "400 Bad request")})
    assert cc.forge_findings(run=run, today=TODAY) == []


def test_keyring_missing_and_expiring_tokens():
    tokens = [{"service": "jira", "expiry": (TODAY + dt.timedelta(days=2)).isoformat()},
              {"service": "sonar", "expiry": None},
              {"service": "graph", "expiry": "2026-12-01"},
              {"service": "far", "expiry": "2027-06-01"}]
    items = [{"service": "jira", "user": "me"}, {"service": "graph", "user": "me"}, {"service": "far"}]
    got = {f["service"]: (f["level"], f["fix"]) for f in cc.keyring_findings(tokens, items, today=TODAY)}
    assert got == {"jira": ("warn", "crow secret set jira"), "sonar": ("fail", "crow secret set sonar"),
                   "graph": ("fail", "crow secret set graph")}
    # a locked keyring lists nothing: no "missing" row for every token
    assert [f["service"] for f in cc.keyring_findings(tokens, [], today=TODAY)] == ["jira", "graph"]


def test_titles_fit_a_notice():
    f = cc.finding("x" * 90, "fail", "auth", "login expired", "cdx login " + "x" * 90)
    assert len(f["title"]) == cc.TITLE_MAX


def test_run_writes_the_alert_file(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    (tmp_path / "local" / "state").mkdir(parents=True)
    w = load_watch()
    found = [cc.finding("gh", "fail", "auth", "not logged in", "gh auth login")]
    monkeypatch.setattr(w, "doctor_findings", lambda: found)
    assert w.main(["run", "--dry-run"]) == 0
    path = w.alerts_path()
    assert not os.path.exists(path)
    assert w.main(["run"]) == 0
    doc = json.loads(Path(path).read_text())
    assert doc == {"alerts": [{"ref": "gh:auth", "title": "gh: not logged in, run gh auth login", "url": "/"}]}
    monkeypatch.setattr(w, "doctor_findings", lambda: None)
    assert w.main(["run"]) == 1  # no answer: the last alerts stay
    assert json.loads(Path(path).read_text()) == doc
    out = capsys.readouterr().out
    assert "gh: not logged in (fix: gh auth login)" in out


def test_fix_command_survives_a_long_title():
    f = cc.finding("cdx " + "n" * 70, "fail", "auth", "login expired", "cdx login nnn")
    assert len(f["title"]) <= cc.TITLE_MAX and f["title"].endswith(", run cdx login nnn")


def test_a_silent_cdx_is_not_fine(monkeypatch):
    monkeypatch.setattr(cc, "_run", lambda *a, **k: None)
    try:
        cc.cdx_status_rows()
    except cc.SourceDown:
        return
    raise AssertionError("a silent cdx must raise")


def test_forge_rechecks_before_alerting_and_skips_bad_dates():
    calls = []

    def run(args, env=None):
        calls.append(" ".join(args))
        if args[0] == "gh":
            return types.SimpleNamespace(returncode=1 if calls.count("gh auth status") == 1 else 0, stdout="")
        if args[-1] == "status":
            return types.SimpleNamespace(returncode=0, stdout="")
        return types.SimpleNamespace(returncode=0, stdout=json.dumps({"expires_at": "not-a-date"}))
    assert cc.forge_findings(run=run, today=TODAY) == []
    assert calls.count("gh auth status") == 2


NOW = dt.datetime.now().astimezone()


def quota_row(name, fresh=False, **kw):
    return {"session_name": name, "provider": "claude", "enabled": True, "auth_status": "authenticated",
            "auth_expires_in_days": None, "policy": "use", "active": False, "quota_fresh": fresh,
            "quota_reason": None if fresh else "stale", "remaining_5h_pct": 80, "remaining_week_pct": 60,
            "updated_at": NOW.isoformat(), **kw}


def stuck(rows, after, policies=None, asked=None):
    def fetch(mode):
        if asked is not None:
            asked.append(mode)
        return {r["session_name"]: r for r in after}, 600
    return cc.quota_findings(rows, 600, policies or {r["session_name"]: "use" for r in rows}, fetch)


def test_a_quota_reading_the_refresh_does_not_fix_is_a_finding(tmp_path, monkeypatch):
    monkeypatch.setattr(cc.crow_lib, "data_home", lambda: str(tmp_path))
    monkeypatch.setattr(cc.crow_lib, "registry", lambda: {"projects": [{"name": "other", "path": "/nowhere"},
                                                                       {"name": "hub", "path": str(tmp_path)}]})
    rows = [quota_row("a"), quota_row("b"), quota_row("c", fresh=True)]
    asked = []
    after = [quota_row("a", quota_reason="login_expired"), quota_row("b", fresh=True), rows[2]]
    out, found = stuck(rows, after, asked=asked)
    assert asked == ["fresh"]
    assert [f["service"] for f in found] == ["cdx a"]
    f = found[0]
    assert (f["level"], f["problem"]) == ("warn", "quota reading stuck") and "login" not in f["title"]
    assert f["title"] == "cdx a: quota reading stuck, run crow open --account a hub hi"
    assert next(r for r in out if r["session_name"] == "b")["quota_fresh"] is True
    # another reason the next day, same notice
    assert stuck(rows, [quota_row("a", quota_reason="probe_timeout")])[1][0]["ref"] == f["ref"] == "cdx a:quota-stuck"


def test_stuck_quota_works_with_a_cdx_that_only_gives_the_reading_time():
    old = quota_row("a", updated_at=(NOW - dt.timedelta(hours=19)).isoformat())
    del old["quota_fresh"]
    assert len(stuck([old], [old])[1]) == 1


def test_no_refresh_for_accounts_that_raise_nothing():
    rows = [quota_row("never", policy="never"), quota_row("yaml-never", policy=None), quota_row("unlisted"),
            quota_row("off", enabled=False), quota_row("held", active=True), quota_row("out", auth_status="expired"),
            quota_row("other", provider="antigravity"), quota_row("ok", fresh=True)]
    policies = {r["session_name"]: "never" if "never" in r["session_name"] else "use"
                for r in rows if r["session_name"] != "unlisted"}
    asked = []
    assert stuck(rows, rows, policies, asked) == (rows, []) and asked == []


def test_a_refresh_without_an_answer_keeps_the_last_alerts():
    try:
        stuck([quota_row("a")], [])
    except cc.SourceDown:
        return
    raise AssertionError("a silent refresh must raise")


def test_findings_include_the_stuck_reading(monkeypatch):
    row = quota_row("a", updated_at=(NOW - dt.timedelta(hours=19)).isoformat())
    monkeypatch.setattr(cc, "cdx_status_rows", lambda: ([row], 600))
    monkeypatch.setattr(cc.crow_lib, "status_rows", lambda mode=None: ({"a": row}, 600))
    monkeypatch.setattr(cc.crow_lib, "account_policies", lambda: {"a": "use"})
    monkeypatch.setattr(cc.crow_lib, "secret_items", list)
    monkeypatch.setattr(cc, "forge_findings", list)
    monkeypatch.setattr(cc, "registry_tokens", list)
    assert cc.cdx_findings([row]) == []  # the login alone reads as fine
    assert [f["ref"] for f in cc.findings()] == ["cdx a:quota-stuck"]


def test_policy_of_a_row_follows_cdx_then_accounts_yaml(tmp_path):
    p = tmp_path / "accounts.yaml"
    p.write_text("accounts:\n  - name: main\n    policy: use\n  - name: side\n")
    listed = cc.crow_lib.account_policies(str(p))
    assert listed == {"main": "use", "side": None}
    assert cc.crow_lib.account_policies(str(tmp_path / "missing.yaml")) is None
    pol = cc.crow_lib.row_policy
    assert pol({"session_name": "main"}, listed) == "use"
    assert pol({"session_name": "main", "policy": "never"}, listed) == "never"
    assert pol({"session_name": "side"}, listed) == "never"
    assert pol({"session_name": "stranger", "policy": "use"}, listed) is None
    assert pol({"session_name": "main", "policy": "ask-first"}, None) == "ask-first"
    assert pol({"session_name": "main"}, None) is None
