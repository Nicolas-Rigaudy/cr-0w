"""bin/crow-cost-audit: dedup, context buckets, skill classes, hub start context."""
import datetime as dt
import importlib.machinery
import importlib.util
import json

import pytest
from conftest import BIN, run, write_jsonl
from test_crow_usage_projects import day, setup


def turn(mid, rid, ctx_cache, out=100, model="claude-opus-5-5", cwd="/w/hub"):
    return {"type": "assistant", "cwd": cwd, "requestId": rid, "timestamp": f"{day(0)}T12:00:00.000Z",
            "message": {"id": mid, "role": "assistant", "model": model, "content": [{"type": "text", "text": "ok"}],
                        "usage": {"input_tokens": 10, "cache_read_input_tokens": ctx_cache, "output_tokens": out}}}


def audit(hub, *args):
    r = run(hub, "crow-cost-audit", "--json", "--days", "3", "--hub", "/w/hub", *args, env={"CROW_TITLES_OFF": "1"})
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_dedup_buckets_and_start_context(hub):
    setup(hub, "s1", [turn("a", "r1", 30_000), turn("a", "r1", 30_000),  # streamed duplicate
                      turn("b", "r2", 120_000), turn("c", "r3", 200_000, model="claude-haiku-5-5")])
    r = audit(hub)
    assert r["turns"] == 3
    assert r["buckets"]["opus-5-5|<50k"]["turns"] == 1
    assert r["buckets"]["opus-5-5|100-150k"]["turns"] == 1
    assert r["buckets"][ "haiku-5-5|>150k"]["turns"] == 1
    assert r["top_bucket"]["turns"] == 1 and r["top_bucket"]["median_context"] == 200_010
    assert r["by_skill"]["interactive"]["turns"] == 3
    assert r["start_context"] == {"sessions": 1, "median": 30_010, "min": 30_010, "max": 30_010}
    assert set(r["by_model"]) == {"opus-5-5", "haiku-5-5"}
    assert r["per_turn"] == r["context_tokens"] // 3  # weekly KPI: context read per turn


def test_day_series_and_account_split(hub):
    _, profiles = hub
    older = {**turn("d", "r4", 5_000, model="claude-sonnet-5-5"), "timestamp": f"{day(1)}T12:00:00.000Z"}
    setup(hub, "s1", [turn("a", "r1", 30_000), older])
    write_jsonl(profiles / "acct2" / "claude-home" / ".claude" / "projects" / "-w-api" / "s2.jsonl",
                [{"type": "user", "cwd": "/w/api", "timestamp": f"{day(0)}T08:00:00.000Z",
                  "message": {"role": "user", "content": "go"}}, turn("b", "r2", 1_000, cwd="/w/api")])
    r = audit(hub)
    assert set(r["by_account"]) == {"main", "acct2"}
    assert r["by_account"]["main"]["turns"] == 2 and r["by_account"]["acct2"]["turns"] == 1
    days = {d["date"]: d for d in r["by_day"]}
    assert [d["date"] for d in r["by_day"]] == [day(1), day(0)]
    today = days[day(0)]
    assert today["turns"] == 2
    assert today["cache_read_tokens"] == 31_000 and today["input_tokens"] == 20 and today["output_tokens"] == 200
    assert today["tokens"] == 31_220
    assert set(today["by_account"]) == {"main", "acct2"}
    assert today["by_model"]["opus-5-5"]["cache_read_tokens"] == 31_000
    assert set(today["by_project"]) == {"hub", "api"}
    assert days[day(1)]["by_model"]["sonnet-5-5"]["turns"] == 1
    assert abs(sum(d["cost_usd"] for d in r["by_day"]) - r["cost_usd"]) < 0.01
    assert today["limits"] is None


def test_day_limits_from_samples(hub):
    home, _ = hub
    setup(hub, "s1", [turn("a", "r1", 30_000), {**turn("d", "r4", 5_000), "timestamp": f"{day(1)}T12:00:00.000Z"}])
    noon = dt.datetime.combine(dt.date.today(), dt.time(12)).astimezone().timestamp()
    write_jsonl(home / "local" / "state" / "limit-samples.jsonl",
                [{"t": noon, "a": "acct1", "h5": 100, "wk": 50}, {"t": noon + 600, "a": "acct1", "h5": 90, "wk": 48}])
    days = {d["date"]: d for d in audit(hub)["by_day"]}
    assert days[day(0)]["limits"] == {"acct1": {"week_used_pct": 2, "windows_5h": [10]}}
    assert days[day(1)]["limits"] is None


def priced():
    """Token prices come from cdx's package; CI runners do not have it."""
    loader = importlib.machinery.SourceFileLoader("crow_usage_prices", str(BIN / "crow-usage"))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod.estimate_cost is not None


@pytest.mark.skipif(not priced(), reason="no cdx token prices")
def test_top_sessions_rank_long_sessions(hub):
    setup(hub, "s1", [turn("a", "r1", 30_000), turn("b", "r2", 120_000), turn("c", "r3", 90_000)])
    r = audit(hub, "--top", "5")
    assert len(r["sessions"]) == 1
    s = r["sessions"][0]
    assert s["session"] == "s1" and s["turns"] == 3 and s["kind"] == "interactive"
    assert s["peak_context"] == 120_010 and s["avg_context"] == 80_010
    assert 0 < s["long_cost_usd"] < s["cost_usd"]


def call(mid, minute, read, write, tools=(), model="claude-opus-5-6"):
    """One assistant message; tools are (id, name, input)."""
    return {"type": "assistant", "cwd": "/w/hub", "requestId": "r" + mid, "timestamp": f"{day(0)}T12:{minute:02d}:00.000Z",
            "message": {"id": mid, "model": model, "usage": {"input_tokens": 0, "cache_read_input_tokens": read,
                                                             "cache_creation_input_tokens": write, "output_tokens": 5},
                        "content": [{"type": "tool_use", "id": i, "name": n, "input": a} for i, n, a in tools]}}


def result(tool, minute, content):
    return {"type": "user", "timestamp": f"{day(0)}T12:{minute:02d}:30.000Z",
            "message": {"content": [{"type": "tool_result", "tool_use_id": tool, "content": content}]}}


def summary(minute):
    return {"type": "system", "subtype": "compact_boundary", "timestamp": f"{day(0)}T12:{minute:02d}:45.000Z"}


def growth_session(hub):
    first = call("a", 1, 0, 20_000, [("t1", "Bash", {"command": "sed -n 1,900p x.go"})])
    setup(hub, "s1", [
        first, call("a", 1, 0, 20_000, [("t2", "Read", {"file_path": "a.png"})]),  # one message, two content blocks
        result("t1", 1, "x" * 8_000), result("t2", 1, [{"type": "image"}, {"type": "text", "text": "y" * 40}]),
        call("b", 2, 20_000, 6_000), call("c", 3, 26_000, 2_000),
        summary(4), call("d", 5, 15_000, 41_000), call("e", 6, 56_000, 1_000)])


def test_growth_counts_summaries_growth_reloads_and_outputs(hub):
    growth_session(hub)
    r = audit(hub)
    [g] = r["growth_by_model"]
    assert (g["model"], g["calls"], g["summaries"], g["calls_per_summary"]) == ("opus-5-6", 5, 1, 5.0)
    assert g["added_per_call"] == 3_000  # b, c and e; the first call and the reload are apart
    assert g["written_per_reload"] == 41_000
    assert g["outputs"] == {"Bash:cat/sed/head": {"results": 1, "tokens": 2_000, "images": 0},
                            "Read": {"results": 1, "tokens": 10, "images": 1}}
    [d] = r["growth"]
    assert d["date"] and {**d, "date": None} == g


def test_growth_window_and_line(hub):
    growth_session(hub)
    until = audit(hub, "--from", day(3), "--until", f"{day(0)}T12:05:00+00:00")
    assert until["turns"] == 3 and until["growth_by_model"][0]["summaries"] == 0  # the end is exclusive
    r = run(hub, "crow-cost-audit", "--days", "3", "--growth", env={"CROW_TITLES_OFF": "1"})
    assert r.returncode == 0, r.stderr
    assert len(r.stdout.splitlines()) == 1  # one line per model
    assert "1 summaries" in r.stdout and "+3.0k/call" in r.stdout and "41.0k/reload" in r.stdout


def test_a_long_list_is_shared_and_gives_the_same_figures(hub):
    for i in range(12):
        setup(hub, f"s{i}", [turn(f"m{i}", "r", 30_000)])
    r = audit(hub)
    assert r["turns"] == 12 and r["growth_by_model"][0]["calls"] == 12
