"""The run list asks git about a finished run only when its repo moved (item_551)."""
import fcntl
import json

import pytest
from test_crow_run_branch import run, worktree  # noqa: F401 (run is a fixture)
from test_crow_runs_unshipped import commit, cr, git, repo  # noqa: F401 (repo is a fixture)

PER_RUN = ("log", "cherry", "rev-list", "merge-base")


@pytest.fixture
def feed(repo, run, tmp_path, monkeypatch):  # noqa: F811
    """(repo, collect, asked, say): collect() reads the one run; asked lists the git subcommands since the last read."""
    rec, row, say = run
    rec["label"] = "work"
    asked, sh = [], cr.sh
    for name, value in {
        "GIT_FACTS": tmp_path / "facts.json", "STATE": tmp_path, "agent_procs": lambda proc="/proc": [], "ledger": lambda: [dict(rec)],
        "running_runs": list, "finished_rows": lambda since, ttl=8: {"r1": {**row, "exit_code": 0}}, "session_titles": dict,
        "signals_sweep": lambda *a, **k: [], "project_usage": lambda: {"today": {}, "sessions": {}}, "run_pool": lambda: 2,
    }.items():
        monkeypatch.setattr(cr, name, value)
    monkeypatch.setattr(cr.crow_term, "tmux_sessions_by_pid", dict)
    monkeypatch.setattr(cr, "sh", lambda *a, **k: asked.append(a[1] if a[0] == "git" else a[0]) or sh(*a, **k))

    def collect():
        asked.clear()
        return cr.collect("7d")["finished"][0]
    return repo, collect, asked, say


def test_a_second_read_asks_nothing_per_run(feed):
    repo_, collect, asked, say = feed
    commit(repo_, "own")
    say("git commit -qm own")
    first = collect()
    assert first["shipping"]["unpushed"] == 1 and set(PER_RUN) & set(asked)
    second = collect()
    assert not set(PER_RUN) & set(asked), asked
    assert (second["commits"], second["shipping"], second["on_main"]) == (first["commits"], first["shipping"], first["on_main"])


def test_a_move_of_main_or_of_the_runs_worktree_asks_again(feed):
    repo_, collect, _, say = feed
    wt = worktree(repo_, "item-1")
    say("git commit -qm work", wt)
    assert collect()["shipping"]["unlanded"] == 1
    commit(wt, "second")  # the worktree run_shipping reads moved
    assert len(collect()["commits"]) == 2
    git(repo_, "merge", "-q", "--ff-only", "item-1")  # main moved
    assert collect()["shipping"] is None


def test_a_read_cut_short_keeps_what_it_learned(repo, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setattr(cr, "GIT_FACTS", tmp_path / "facts.json")
    monkeypatch.setattr(cr, "SAVE_EVERY_S", 0)
    monkeypatch.setattr(cr, "POLL_WORKERS", 1)

    def ask(rec, r):
        if rec["run_id"] == "r3":
            raise KeyboardInterrupt
        return {"commits": [], "shipping": None, "on_main": None}
    monkeypatch.setattr(cr, "ask_git_facts", ask)
    rows = [({"run_id": f"r{i}", "cwd": str(repo), "branch": "main"}, None) for i in range(1, 5)]
    with pytest.raises(KeyboardInterrupt):
        cr.git_facts(rows)
    assert set(json.loads(cr.GIT_FACTS.read_text())) == {"r1", "r2"}


def test_a_held_signals_lock_does_not_block_the_feed(tmp_path, monkeypatch):
    monkeypatch.setattr(cr, "STATE", tmp_path)
    monkeypatch.setattr(cr, "ledger", lambda: [{"run_id": "r1"}])
    monkeypatch.setattr(cr, "run_signals", lambda *a: pytest.fail("asked cdx without the lock"))
    with open(tmp_path / "run-signals.lock", "w") as held:
        fcntl.flock(held, fcntl.LOCK_EX)
        assert cr.signals_sweep([{"run_id": "r1"}], wait=False, ended=[]) == []
