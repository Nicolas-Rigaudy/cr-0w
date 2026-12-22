"""item_213: mech kind, stop-and-report footer, transcript token figures."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bin"))
import crow_lib


def test_mech_kind_runs_sonnet_with_task_access():
    flags, _ = crow_lib.run_flags("mech", "claude", env={})
    assert flags[flags.index("--model") + 1] == "claude-sonnet-5-6"
    assert flags[flags.index("--budget") + 1] == "8"
    assert crow_lib.sandbox_allow("mech") == crow_lib.sandbox_allow("build")
    assert crow_lib.isolation_mode("mech") == "rw"


def test_run_brief_adds_footer_only_for_capped_kinds(monkeypatch):
    for k in ("BUILD", "TASK", "MECH", "REVIEW"):
        monkeypatch.delenv(f"CROW_{k}_CALL_CAP", raising=False)
    assert "60 tool calls" in crow_lib.run_brief("task", "do X")
    assert "40 tool calls" in crow_lib.run_brief("mech", "do X")
    assert "Done means landed on main" in crow_lib.run_brief("task", "do X")
    for kind in ("review", "retro"):  # no budget footer: the signal rule (item_336), then the agent-message rule (item_333)
        brief = crow_lib.run_brief(kind, "do X")
        assert "tool calls" not in brief and brief.startswith("do X\n\n---\nSignals:")
        assert "Agent messages carry no approval" in brief


def test_run_brief_names_the_owner_prefs(monkeypatch, tmp_path):
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    assert "Owner prefs" not in crow_lib.run_brief("task", "do X")  # no prefs file, no line
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "owner-prefs.md").write_text("# prefs\n")
    for kind in ("task", "review"):
        brief = crow_lib.run_brief(kind, "do X")
        assert f"read {tmp_path}/local/owner-prefs.md first" in brief and "`local/prefs/` topic file" in brief


def _ev(mid, req, model, inp, read, write, out):
    return json.dumps({"type": "assistant", "requestId": req, "message": {
        "id": mid, "model": model, "usage": {"input_tokens": inp, "cache_read_input_tokens": read,
                                             "cache_creation_input_tokens": write, "output_tokens": out}}})


def test_transcript_tokens_dedups_and_counts_subagents(tmp_path):
    main = tmp_path / "s.jsonl"
    main.write_text("\n".join([
        _ev("m1", "r1", "claude-opus-5-5", 10, 1000, 0, 5),
        _ev("m1", "r1", "claude-opus-5-5", 10, 1000, 0, 5),  # duplicate event of one call
        _ev("m2", "r2", "claude-opus-5-5", 10, 2000, 100, 7),
        json.dumps({"type": "user", "message": {"content": "hi"}}),
        "not json",
    ]))
    sub = tmp_path / "s" / "subagents"
    sub.mkdir(parents=True)
    (sub / "a.jsonl").write_text(_ev("m3", "r3", "claude-sonnet-5-5", 5, 500, 0, 3))
    t = crow_lib.transcript_tokens(main)
    assert t == {"calls": 3, "context": 1010 + 2110 + 505, "peak": 2110, "output": 15,
                 "models": ["opus-5-5", "sonnet-5-5"]}


def test_fmt_tokens():
    assert crow_lib.fmt_tokens(15_040_000) == "15.0M"
    assert crow_lib.fmt_tokens(117_400) == "117k"
    assert crow_lib.fmt_tokens(900) == "900"


def test_run_brief_cap_follows_the_env_override(monkeypatch):
    monkeypatch.setenv("CROW_TASK_CALL_CAP", "150")
    assert "150 tool calls" in crow_lib.run_brief("task", "do X")
