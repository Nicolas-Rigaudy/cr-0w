"""crow-runs agents[].cache (item_470): hot or cold prompt cache and the cost of a late resume."""
import importlib.machinery
import importlib.util
import json

import pytest
from conftest import BIN


@pytest.fixture
def cr(tmp_path, monkeypatch):
    (tmp_path / "local").mkdir()
    (tmp_path / "local" / "projects.yaml").write_text("projects: {}\n")
    monkeypatch.setenv("CROW_HOME", str(tmp_path))
    monkeypatch.delenv("CROW_CACHE_TTL_MIN", raising=False)
    loader = importlib.machinery.SourceFileLoader("crow_runs", str(BIN / "crow-runs"))
    spec = importlib.util.spec_from_loader("crow_runs", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def _turn(cache_1h, ctx=(1000, 100000, 3000), model="claude-opus-5-5"):
    inp, read, write = ctx
    cc = {"ephemeral_1h_input_tokens": write, "ephemeral_5m_input_tokens": 0} if cache_1h else \
        {"ephemeral_1h_input_tokens": 0, "ephemeral_5m_input_tokens": write}
    return {"type": "assistant", "timestamp": "2026-12-17T10:00:00Z",
            "message": {"model": model, "content": [{"type": "text", "text": "Which one?"}],
                        "usage": {"input_tokens": inp, "cache_read_input_tokens": read,
                                  "cache_creation_input_tokens": write, "cache_creation": cc}}}


def test_transcript_gives_context_model_and_ttl(cr, tmp_path):
    p = tmp_path / "t.jsonl"
    p.write_text("\n".join(json.dumps(x) for x in [_turn(False), _turn(True)]) + "\n")
    t = cr.read_transcript(p)
    assert t["context_tokens"] == 104000 and t["model"] == "claude-opus-5-5" and t["cache_1h"] is True


def test_hot_session_counts_down_and_prices_the_resume(cr):
    v = cr.cache_view(104000, 600, True, "m", price=lambda m: 4.0)
    assert v == {"hot": True, "ttl_s": 3600, "cold_in_s": 3000, "context_tokens": 104000, "resume_usd": 0.83}


def test_cold_after_the_ttl_and_5m_cache(cr):
    v = cr.cache_view(50000, 400, False, "m", price=lambda m: 2.0)
    assert v["hot"] is False and v["cold_in_s"] == 0 and v["ttl_s"] == 300
    assert v["resume_usd"] == round(50000 * 2.0 * 1.25 / 1e6, 2)


def test_ttl_override_and_unknown_price(cr, monkeypatch):
    monkeypatch.setenv("CROW_CACHE_TTL_MIN", "10")
    v = cr.cache_view(1000, 60, True, "m", price=lambda m: None)
    assert v["ttl_s"] == 600 and v["cold_in_s"] == 540 and v["resume_usd"] is None
    assert cr.cache_view(None, 0, True, "m") is None


def test_real_price_table_knows_opus(cr):
    assert cr.input_price("claude-opus-5-5") > 0
