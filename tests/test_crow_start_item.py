"""crow-start-item: prompt builder and start action for one backlog item."""
import importlib.machinery
import importlib.util
import json
import subprocess

import pytest

from conftest import BIN


def _mod():
    loader = importlib.machinery.SourceFileLoader("crow_start_item", str(BIN / "crow-start-item"))
    spec = importlib.util.spec_from_loader("crow_start_item", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


DOC = """## item_42_do_the_thing - Do the thing
> From version: 1.0
> Status: {status}
> Progress: 0%

# Links
- Request: `req_7_the_need`
"""


def _repo(tmp_path, status="Ready"):
    root = tmp_path / "proj"
    (root / "logics" / "backlog").mkdir(parents=True)
    (root / "logics" / "backlog" / "item_42_do_the_thing.md").write_text(DOC.format(status=status))
    return {"projects": [{"name": "proj", "short": "pj", "path": str(root)}]}


def test_describe_reads_doc_and_builds_prompt(tmp_path):
    m = _mod()
    reg = _repo(tmp_path)
    it = m.describe("pj", "item_42", reg=reg, hub="/hub")
    assert it["project"] == "proj"
    assert it["ref"] == "item_42_do_the_thing"
    assert (it["title"], it["status"], it["request"]) == ("Do the thing", "Ready", "req_7_the_need")
    p = it["prompt"]
    assert p.startswith("Build item_42 (Do the thing) from its backlog doc logics/backlog/item_42_do_the_thing.md.")
    assert "/hub/local/owner-prefs.md" in p and "implement-task" in p and "acceptance criteria" in p


def test_full_ref_and_refusals(tmp_path):
    m = _mod()
    reg = _repo(tmp_path)
    assert m.describe("proj", "item_42_do_the_thing", reg=reg, hub="/h")["short"] == "item_42"
    for project, ref, code in (("nope", "item_42", "no_project"), ("proj", "item_43", "no_item"),
                               ("proj", "../item_42", "bad_ref"), ("proj", "req_7", "bad_ref")):
        with pytest.raises(m.Refused) as e:
            m.describe(project, ref, reg=reg, hub="/h")
        assert e.value.code == code


class Runner:
    def __init__(self, term_out, term_rc=0, mark_rc=0):
        self.calls, self.term_out, self.term_rc, self.mark_rc = [], term_out, term_rc, mark_rc

    def __call__(self, argv, **kw):
        self.calls.append(argv)
        if argv[0].endswith("/crow"):
            return subprocess.CompletedProcess(argv, self.term_rc, self.term_out, "")
        return subprocess.CompletedProcess(argv, self.mark_rc, "", "boom" if self.mark_rc else "")


def test_start_runs_term_then_marks_in_progress(tmp_path):
    m = _mod()
    it = m.describe("proj", "item_42", reg=_repo(tmp_path), hub="/h")
    run = Runner('noise\n{"ok": true, "message": "started proj on a1", "account": "a1", "tmux": "crow-proj"}\n')
    reply, code = m.start(it, "allow", run=run)
    assert code == 0 and reply["ok"] and reply["tmux"] == "crow-proj" and reply["marked"]
    term = run.calls[0]
    assert term[1:5] == ["term", "--on-busy", "allow", "proj"] and term[5] == it["prompt"]
    assert run.calls[1][0] == "logics-manager" and run.calls[1][-2:] == ["--status", "In progress"]
    assert "item_42 In progress" in reply["message"]


def test_start_failure_does_not_mark(tmp_path):
    m = _mod()
    it = m.describe("proj", "item_42", reg=_repo(tmp_path), hub="/h")
    run = Runner('{"ok": false, "code": 1, "error": {"code": "busy", "message": "a1 is busy"}}\n', term_rc=1)
    reply, code = m.start(it, run=run)
    assert code == 1 and not reply["ok"] and reply["item"] == it["ref"]
    assert len(run.calls) == 1


def test_start_mark_failure_is_a_warning(tmp_path):
    m = _mod()
    it = m.describe("proj", "item_42", reg=_repo(tmp_path), hub="/h")
    reply, code = m.start(it, run=Runner('{"ok": true, "tmux": "t"}', mark_rc=1))
    assert code == 0 and reply["ok"] and reply["marked"] is False and "status not set: boom" in reply["warning"]


def test_in_progress_item_is_not_remarked(tmp_path):
    m = _mod()
    it = m.describe("proj", "item_42", reg=_repo(tmp_path, "In progress"), hub="/h")
    run = Runner('{"ok": true, "tmux": "t"}')
    assert m.start(it, run=run)[1] == 0
    assert all(c[0] != "logics-manager" for c in run.calls)


def test_main_refuses_closed_item(tmp_path, monkeypatch, capsys):
    m = _mod()
    reg = _repo(tmp_path, "Done")
    monkeypatch.setattr(m.crow_lib, "registry", lambda *a, **k: reg)
    assert m.main(["start", "proj", "item_42"]) == 1
    out = json.loads(capsys.readouterr().out)
    assert (out["code"], out["reason"]) == (1, "closed") and "Done" in out["message"]
