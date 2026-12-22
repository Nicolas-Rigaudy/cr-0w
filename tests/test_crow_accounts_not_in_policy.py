"""Accounts local/accounts.yaml does not list are tagged 'not in policy' in status views, not shown as errors."""
import importlib.machinery
import importlib.util
import sys
from datetime import UTC, datetime, timedelta

from conftest import BIN

sys.path.insert(0, str(BIN))
import crow_lib


def load(name, script):
    loader = importlib.machinery.SourceFileLoader(name, str(BIN / script))
    spec = importlib.util.spec_from_loader(name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


room = load("crow_room_np", "crow-room")
usage = load("crow_usage_np", "crow-usage")
NOW = datetime(2026, 11, 7, 12, 0, tzinfo=UTC)
# What cdx reports for an account it knows but crow never set up: no reading, a failed auth.
STRANGER = {"session_name": "stranger", "provider": "claude", "policy": None, "auth_status": "error 401",
            "remaining_5h_pct": None, "remaining_week_pct": None, "rate_limit_reached": None,
            "runs_out_at_iso": None, "updated_at": (NOW - timedelta(minutes=3)).isoformat()}


def test_account_policies_reads_accounts_yaml(tmp_path):
    p = tmp_path / "accounts.yaml"
    p.write_text("accounts:\n  - name: main\n    policy: use\n  - name: side\n")
    assert crow_lib.account_policies(str(p)) == {"main": "use", "side": None}
    assert crow_lib.account_policies(str(tmp_path / "missing.yaml")) is None


def test_room_tags_an_account_outside_the_policy():
    assert room.verdict(STRANGER, NOW, policy={"main": "use"}) == (None, False, "not in policy")
    known = {**STRANGER, "session_name": "main"}
    assert room.verdict(known, NOW, policy={"main": "use"})[2] == "no quota reading"
    assert room.verdict(known, NOW)[2] == "no quota reading"


def test_usage_limits_tag_an_account_outside_the_policy():
    rows = [STRANGER, {**STRANGER, "session_name": "main", "remaining_5h_pct": 70, "remaining_week_pct": 50,
                       "reset_5h_at": "17:00", "reset_week_at": "Nov 9"}]
    lims = usage.limit_rows(rows, {"main": "use"})
    assert [lim["in_policy"] for lim in lims] == [False, True]
    assert usage.limit_line(lims[0]) == "stranger not in policy"
    assert "70% left" in usage.limit_line(lims[1])
    assert all(lim["in_policy"] for lim in usage.limit_rows(rows, None))


def test_a_never_account_is_off_limits_with_its_quota_visible():
    listed = {"main": "use", "asked": "ask-first", "locked": "never"}
    full = {**STRANGER, "auth_status": "authenticated", "remaining_5h_pct": 70, "remaining_week_pct": 50,
            "reset_5h_at": "17:00", "reset_week_at": "Nov 9"}
    lims = usage.limit_rows([{**full, "session_name": n} for n in listed], listed)
    assert [(lim["policy"], lim["in_policy"]) for lim in lims] == [("use", True), ("ask-first", True), ("never", False)]
    line = usage.limit_line(lims[2])
    assert "OFF LIMITS (policy never)" in line and "5h 70% left" in line and "week 50% left" in line
    assert "OFF LIMITS" not in usage.limit_line(lims[1])


def test_cdx_never_wins_and_holds_without_accounts_yaml():
    row = {**STRANGER, "session_name": "main", "policy": "never"}
    assert usage.limit_rows([row], {"main": "use"})[0]["in_policy"] is False
    assert usage.limit_rows([row], None)[0]["in_policy"] is False


def test_room_never_admits_a_never_account():
    row = {**STRANGER, "session_name": "locked", "auth_status": "authenticated", "remaining_5h_pct": 90, "remaining_week_pct": 80}
    assert room.verdict(row, NOW, policy={"locked": "never"}) == (80, False, "policy never")
    assert room.verdict({**row, "policy": "never"}, NOW) == (80, False, "policy never")
