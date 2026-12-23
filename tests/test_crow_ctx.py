import json

from conftest import run, write_jsonl
from test_crow_usage_projects import day, usage


def ctx_turn(mid, cache_read, new=0, cache_write=0):
    return {"type": "assistant", "cwd": "/w/hub", "timestamp": f"{day(0)}T12:00:00.000Z",
            "message": {"id": mid, "role": "assistant", "model": "m", "content": [{"type": "text", "text": "ok"}],
                        "usage": {"input_tokens": new, "cache_read_input_tokens": cache_read,
                                  "cache_creation_input_tokens": cache_write, "output_tokens": 10}}}


def session(hub, sid, *turns):
    _home, profiles = hub
    write_jsonl(profiles / "main" / "claude-home" / ".claude" / "projects" / "-w-hub" / f"{sid}.jsonl",
                [{"type": "user", "cwd": "/w/hub", "timestamp": f"{day(0)}T08:00:00.000Z",
                  "message": {"role": "user", "content": "go"}}, *turns])


def test_usage_reports_last_turn_context_and_level(hub):
    session(hub, "short", ctx_turn("a", 30_000, 10, 500))
    session(hub, "long", ctx_turn("b", 50_000), ctx_turn("c", 119_000, 900, 100))  # 120_000 exactly
    session(hub, "over", ctx_turn("d", 210_000, 1))
    by_id = {s["id"]: s for s in usage(hub)["sessions"]}
    assert by_id["short"]["context_tokens"] == 30_510 and by_id["short"]["context_level"] == "ok"
    assert by_id["long"]["context_tokens"] == 120_000 and by_id["long"]["context_level"] == "warn"
    assert by_id["over"]["context_level"] == "over"


def test_usage_context_ignores_subagent_turns(hub):
    _home, profiles = hub
    session(hub, "parent", ctx_turn("a", 40_000))
    sub = profiles / "main" / "claude-home" / ".claude" / "projects" / "-w-hub" / "parent" / "subagents" / "x.jsonl"
    write_jsonl(sub, [ctx_turn("z", 200_000)])
    s = {s["id"]: s for s in usage(hub)["sessions"]}["parent"]
    assert s["context_tokens"] == 40_000


def fake_usage(tmp_path, sessions):
    f = tmp_path / "usage.json"
    f.write_text(json.dumps({"sessions": sessions}))
    return {"CROW_USAGE_JSON": str(f)}


def sess(sid, tokens, active=True):
    return {"id": sid, "account": "main", "project": "hub", "title": f"t-{sid}", "active": active, "context_tokens": tokens}


def test_ctx_lists_only_live_sessions_past_the_warning(hub, tmp_path):
    env = fake_usage(tmp_path, [sess("a1", 119_999), sess("b2", 130_000), sess("c3", 210_000), sess("d4", 300_000, active=False)])
    out = run(hub, "crow-ctx", "--json", env=env)
    rows = json.loads(out.stdout)
    assert [r["id"] for r in rows] == ["c3", "b2"]
    assert [r["level"] for r in rows] == ["over", "warn"]
    assert "/wrap" in rows[0]["advice"] and "handoff" in rows[0]["advice"]


def test_ctx_brief_and_empty(hub, tmp_path):
    r = run(hub, "crow-ctx", "--brief", env=fake_usage(tmp_path, [sess("b2", 130_000)]))
    assert r.stdout.strip() == "- hub: t-b2 is at 130k of context; wrap and split"
    assert run(hub, "crow-ctx", "--brief", env=fake_usage(tmp_path, [sess("a1", 10_000)])).stdout == ""
    assert "no live session" in run(hub, "crow-ctx", env=fake_usage(tmp_path, [])).stdout


def settings(profiles, name):
    return profiles / name / "claude-home" / ".claude" / "settings.json"


def test_cap_apply_sets_allowed_profiles_only_and_keeps_other_settings(hub):
    _, profiles = hub
    for name in ("main", "shared", "mate"):
        settings(profiles, name).parent.mkdir(parents=True)
    settings(profiles, "main").write_text(json.dumps({"env": {"KEEP": "1"}, "hooks": {}}))
    assert run(hub, "crow-ctx", "cap", "check").returncode == 1
    r = run(hub, "crow-ctx", "cap", "apply")
    assert r.returncode == 0 and "main: set window 200000, output 8000" in r.stdout
    data = json.loads(settings(profiles, "main").read_text())
    assert data["env"] == {"KEEP": "1", "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "200000"} and data["hooks"] == {}
    assert data["bashOutputMaxChars"] == 8000
    assert json.loads(settings(profiles, "shared").read_text())["env"]["CLAUDE_CODE_AUTO_COMPACT_WINDOW"] == "200000"
    assert not settings(profiles, "mate").exists()  # policy never
    assert run(hub, "crow-ctx", "cap", "check").returncode == 0
    again = run(hub, "crow-ctx", "cap", "apply")
    assert "main: already window 200000, output 8000" in again.stdout


def test_cap_check_reports_a_profile_without_the_output_cap(hub):
    _, profiles = hub
    for name in ("main", "shared"):
        settings(profiles, name).parent.mkdir(parents=True)
    run(hub, "crow-ctx", "cap", "apply")
    f = settings(profiles, "shared")
    data = json.loads(f.read_text())
    del data["bashOutputMaxChars"]
    f.write_text(json.dumps(data))
    r = run(hub, "crow-ctx", "cap", "check")
    assert r.returncode == 1
    assert "shared: window 200000, output unset" in r.stdout and "main: window 200000, output 8000" in r.stdout
    run(hub, "crow-ctx", "cap", "apply")
    assert run(hub, "crow-ctx", "cap", "check").returncode == 0


def test_restarts_reports_what_a_summary_makes_a_session_write_again(hub):
    d = hub[1] / "main" / "claude-home" / ".claude" / "projects" / "-x-demo"
    d.mkdir(parents=True)
    text = [{"content": "s" * 100}]
    call = {"cache_creation_input_tokens": 200, "cache_read_input_tokens": 50}
    rows = [
        {"type": "assistant", "message": {"model": "m", "usage": {"cache_creation_input_tokens": 9}}},
        {"type": "system", "subtype": "compact_boundary", "timestamp": "2026-01-02T10:00:00.000Z"},
        {"type": "attachment", "attachment": {"type": "skill_listing"}, "rendered": text},
        {"type": "user", "isCompactSummary": True, "message": {"content": "y" * 60}},
        {"type": "api-request-blob", "hash": "h", "message": {"content": [{"type": "text", "text": "z" * 486}]}},
        {"type": "api-request", "querySource": "repl_main_thread", "tail": ["h"]},
        {"type": "assistant", "message": {"model": "m", "usage": {}}},
        {"type": "assistant", "message": {"model": "m", "usage": call}},
        {"type": "assistant", "message": {"model": "m", "usage": {"cache_creation_input_tokens": 7}}},
        {"type": "system", "subtype": "compact_boundary", "timestamp": "2026-01-02T11:00:00.000Z"},
    ]
    (d / "abc.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    got = json.loads(run(hub, "crow-ctx", "restarts", "--project", "demo", "--json").stdout)
    assert [(r["write"], r["read"], r["parts"]) for r in got] == [(200, 50, {"skills": 100, "summary": 60, "kept": 326})]
    out = run(hub, "crow-ctx", "restarts", "--parts").stdout
    assert "parts add up to 200 (+0%)" in out and "median written 200 tokens" in out and "skills: about 41" in out
    late = run(hub, "crow-ctx", "restarts", "--since", "2026-01-02T10:30:00+00:00")
    assert "no restart found" in late.stdout
