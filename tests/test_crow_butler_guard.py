"""crow-butler-guard Bash branch: forge reads run without the owner's Allow, writes fall through."""
import json

import pytest
from conftest import run

ENV = "env HOME=/home/user "
R = "-R group/project"

READS = [
    f"glab ci trace 18618204851 {R}",
    f"{ENV}glab ci trace 18618204851 {R}",
    f"HOME=/home/user glab ci view 123 {R}",
    f"{ENV}glab ci get -p 123 {R}",
    f"{ENV}glab ci list {R}",
    f"{ENV}glab ci status {R}",
    f"{ENV}glab mr view 42 {R}",
    f"{ENV}glab mr diff 42 {R}",
    f"{ENV}glab mr list {R}",
    f"{ENV}glab api projects/1/pipelines/2/jobs?scope=failed",
    f"{ENV}glab api 'projects/1/jobs/3/trace'",
    f"{ENV}glab api -X GET --paginate projects/1/merge_requests",
    f"{ENV}glab api --method=GET projects/1/pipelines",
    f"glab api {R} projects/:id/pipelines",
    f"{ENV}gh run view 99 --log",
    f"{ENV}gh run list -R owner/repo",
    f"{ENV}gh pr view 7",
    f"{ENV}gh pr checks 7",
    f"{ENV}gh pr diff 7",
    f"{ENV}gh api repos/o/r/actions/runs --jq '.workflow_runs[0].status'",
    f"{ENV}rtk glab ci trace 1",
]

WRITES = [
    "git push origin main",
    f"{ENV}glab mr merge 42",
    f"{ENV}glab mr create --fill",
    f"{ENV}glab mr update 42 --draft",
    f"{ENV}glab mr note 42 -m hi",
    f"{ENV}glab mr approve 42",
    f"{ENV}glab ci retry 123 {R}",
    f"{ENV}glab ci cancel pipeline 123",
    f"{ENV}glab ci run {R}",
    f"{ENV}glab ci delete 123",
    f"{ENV}glab api -X POST projects/1/pipelines/2/retry",
    f"{ENV}glab api -XPOST projects/1/pipelines/2/retry",
    f"{ENV}glab api --method PUT projects/1/merge_requests/2",
    f"{ENV}glab api -X PATCH projects/1",
    f"{ENV}glab api -X DELETE projects/1/pipelines/2",
    f"{ENV}glab api projects/1/merge_requests/2/notes -f body=hi",
    f"{ENV}glab api projects/1/merge_requests/2/notes -F body=hi",
    f"{ENV}glab api projects/1/issues --field title=x",
    f"{ENV}glab api projects/1 -H X-HTTP-Method-Override:PUT",
    f"{ENV}gh api -X POST repos/o/r/pulls/1/reviews",
    f"{ENV}gh api repos/o/r/issues/1/comments -f body=hi",
    f"{ENV}gh api graphql",
    f"{ENV}gh run rerun 99",
    f"{ENV}gh run cancel 99",
    f"{ENV}gh workflow run ci.yml",
    f"{ENV}gh pr merge 7",
    f"{ENV}gh pr comment 7 -b hi",
    # chaining, substitution and foreign env stay asked
    f"{ENV}glab ci trace 1; git push",
    f"{ENV}glab ci trace 1 && glab ci retry 1",
    f"{ENV}glab ci trace 1 | sh",
    f"{ENV}glab ci trace 1 > /hub/x",
    f"{ENV}glab ci trace $(git push)",
    f"{ENV}glab ci trace `git push`",
    "env GITLAB_TOKEN=x glab ci trace 1",
    "env -u HOME glab ci trace 1",
    "GLAB_CONFIG_DIR=/x glab ci trace 1",
    "glab ci",
    "rm -rf /",
]


REAL = "env HOME=/home/user "

# Launch and look verbs (owner 04/12): no Allow.
FREE = [
    "crow handoff cr-0w --task 'fix the guard; then test' --end-state 'tests pass'",
    f"{REAL}bin/crow handoff cr-0w --account main --task x --end-state y",
    f"{REAL}CROW_ACCOUNT=main bin/crow handoff cr-0w --task x --end-state y",
    "CROW_ACCOUNT=spare crow dispatch cr-0w label --prompt-file p.md --json",
    "bin/crow runs", "crow runs list", "bin/crow runs report 974643fb", "crow runs wait 974643fb",
    "crow runs stop 974643fb", "crow mission new x", "crow term cr-0w", "crow open cr-0w",
    "crow work demo", "crow doctor", "bin/crow-activity --since 1d", "bin/crow-ctx", "bin/crow-state path threads",
    "cdx status --cached --json", f"{REAL}cdx status --cached --json",
    "grep -rn -i butler tools", "rg -n permission bin", "ls -la local/state", "find . -name '*.go'",
    "cat CLAUDE.md", "head -5 a", "tail -n 50 a", "wc -l a", "grep -n x a | head -20",
    "journalctl --user -u crow-core -n 25 --no-pager", "systemctl --user is-active crow-core",
    "systemctl --user status crow-core --no-pager",
    "git log --oneline -5", "git -C /src/repo show eefacd7 --stat", "git diff HEAD~1", "git status",
    "git branch --show-current", "git branch -a", "git branch --list 'feat/*'", "git --no-pager log -1",
    "cd tools/crow-core && git log -3", "git log 2>&1", "ls x 2>/dev/null",
    "ls local/state ; cat CLAUDE.md", "git status ; git log -1 ; wc -l a",
]

# Owner's Allow stays: writes, chained writes, risky flags, foreign env.
GATED = [
    "git push origin main", "git merge feat", "git branch new-feature", "git branch -D old", "git branch -m a b",
    "git -c core.pager=sh log", "git diff --output=/hub/x", "git commit -m x", "git checkout main",
    "find . -name x -delete", "find . -exec rm {} ;", "rg --pre ./x foo", "rg --pre=./x foo",
    "rm -rf local/state/x", "cat a > b", "grep x a | sh", "ls; git push", "crow runs retry 1",
    "systemctl --user restart crow-core", "systemctl --user stop crow-core", "systemctl status sshd",
    "journalctl --vacuum-size=1M --user", "journalctl -u sshd", "cdx main", "cdx rm main",
    "LD_PRELOAD=/x.so cat a", "CROW_ACCOUNT=../x crow handoff a", "crow handoff $(git push)",
    "/opt/evil/crow handoff x", "bin/crow-mail send", "aws s3 rm s3://int-bucket --recursive",
    "terraform apply", "env HOME=/home/user glab mr create --fill", "curl -X POST https://x",
    "ls ; rm -rf x", "cat a ; git commit -am x",
]


@pytest.mark.parametrize("command", FREE)
def test_launch_and_read_verbs_run_freely(hub, command):
    assert decide(hub, command) == "allow"


@pytest.mark.parametrize("command", GATED)
def test_risky_verbs_keep_the_owner_allow(hub, command):
    assert decide(hub, command) != "allow"


@pytest.mark.parametrize("command", ["git branch -D old", "find . -delete", "rg --pre ./x foo"])
def test_write_flags_on_allowed_prefixes_ask(hub, command):
    assert decide(hub, command) == "ask"


def decide(hub, command):
    out = run(hub, "crow-butler-guard", input=json.dumps({"tool_name": "Bash", "tool_input": {"command": command}}))
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout.strip() else None


@pytest.mark.parametrize("command", READS)
def test_forge_read_runs_freely(hub, command):
    assert decide(hub, command) == "allow"


MERGES = {f"{ENV}glab mr merge 42", f"{ENV}gh pr merge 7"}


@pytest.mark.parametrize("command", [w for w in WRITES if w not in MERGES])
def test_write_still_asks(hub, command):
    assert decide(hub, command) is None


@pytest.mark.parametrize("command", sorted(MERGES))
def test_merge_with_no_provable_personal_repo_is_refused(hub, command):
    assert decide(hub, command) == "deny"


def decide_turn(hub, tmp_path, who, tool, inp, cwd=None):
    turn = tmp_path / "turn"
    if who is not None:
        turn.write_text(who)
    event = {"tool_name": tool, "tool_input": inp}
    if cwd:
        event["cwd"] = str(cwd)
    out = run(hub, "crow-butler-guard", input=json.dumps(event),
              env={"CROW_BUTLER_TURN": str(turn)})
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)["hookSpecificOutput"]["permissionDecision"] if out.stdout.strip() else None


# item_421: the butler runs in a normal session's mode. On the owner's turn nothing asks here
# (the hub guard's own hook still does); on a core or agent turn every call but a read asks.
@pytest.mark.parametrize("command", ["date; python3 --version", "glab ci retry 4512", "find . -delete", "git commit -m x"])
def test_owner_turn_runs_like_a_normal_session(hub, tmp_path, command):
    assert decide_turn(hub, tmp_path, "owner", "Bash", {"command": command}) in (None, "allow")


@pytest.mark.parametrize("who", ["other", None])
@pytest.mark.parametrize("command", ["glab ci retry 4512", "date; python3 --version", "git push", "find . -delete"])
def test_other_turn_asks(hub, tmp_path, who, command):
    assert decide_turn(hub, tmp_path, who, "Bash", {"command": command}) == "ask"


@pytest.mark.parametrize("tool", ["mcp__claude_ai_Gmail__send_message", "WebFetch", "mcp__atlassian__createJiraIssue"])
def test_other_turn_asks_for_any_tool(hub, tmp_path, tool):
    assert decide_turn(hub, tmp_path, "other", tool, {}) == "ask"
    assert decide_turn(hub, tmp_path, "owner", tool, {}) is None


@pytest.mark.parametrize("tool,inp", [("Read", {"file_path": "/x"}), ("mcp__core__brief", {}),
                                      ("Bash", {"command": "git status"})])
def test_other_turn_keeps_reads(hub, tmp_path, tool, inp):
    assert decide_turn(hub, tmp_path, "other", tool, inp) in (None, "allow")


# item_541: the wrap turn saves the open threads with no tap; nothing else new passes.
def _vault_hub(hub, tmp_path):
    home, _ = hub
    notes = tmp_path / "vault" / "CR-0W"
    notes.mkdir(parents=True)
    (home / "local" / "projects.yaml").write_text(
        f"vault: {{path: {tmp_path}/vault, crow_dir: CR-0W}}\n"
        f"projects:\n  - {{name: tool, path: {tmp_path}/tool, scope: personal, remote: me/tool}}\n")
    return home, notes


@pytest.mark.parametrize("tool", ["Edit", "Write"])
def test_wrap_turn_writes_the_threads_file_only(hub, tmp_path, tool):
    home, notes = _vault_hub(hub, tmp_path)

    def on(who, path):
        return decide_turn(hub, tmp_path, who, tool, {"file_path": str(path)})
    assert on("wrap", notes / "Open Threads.md") == "allow"
    assert on("wrap", notes / "Status.md") == "ask"
    assert on("wrap", notes / "Research" / "Open Threads.md") == "ask"
    assert on("wrap", home / "local" / "owner-prefs.md") == "ask"
    assert on("wrap", tmp_path / "tool" / "a.py") == "deny"
    assert on("other", notes / "Status.md") is None
    assert on("owner", notes / "Status.md") is None


def test_wrap_turn_still_asks_for_the_rest(hub, tmp_path):
    _vault_hub(hub, tmp_path)
    assert decide_turn(hub, tmp_path, "wrap", "WebFetch", {}) == "ask"


@pytest.mark.parametrize("cmd", ["sed -i s/a/b/ 'Open Threads.md'", "glab ci retry 4512",
                                 "rtk wc 'Open Threads.md'; grep -nE '^#|x' 'Open Threads.md' | cut -c1-200"])
def test_wrap_turn_refuses_the_shell_without_asking(hub, tmp_path, cmd):
    """Live 2026-12-22: a wrap waited on the owner for the third line, a plain look at the file."""
    _vault_hub(hub, tmp_path)
    assert decide_turn(hub, tmp_path, "wrap", "Bash", {"command": cmd}) == "deny"
    assert decide_turn(hub, tmp_path, "other", "Bash", {"command": cmd}) == "ask"


@pytest.mark.parametrize("tool,inp", [("Read", {"file_path": "/x"}), ("Bash", {"command": "git status"})])
def test_wrap_turn_keeps_reads(hub, tmp_path, tool, inp):
    assert decide_turn(hub, tmp_path, "wrap", tool, inp) in (None, "allow")


def test_no_turn_env_keeps_the_settings_decision(hub):
    assert decide(hub, "glab ci retry 4512") is None


# item_458: the butler merges a personal repo on the owner's word; work repos stay refused.
def _merge_hub(hub, tmp_path):
    home, _ = hub
    (home / "local" / "projects.yaml").write_text(
        "projects:\n"
        f"  - {{name: tool, path: {tmp_path}/tool, scope: personal, remote: me/tool}}\n"
        f"  - {{name: job, path: {tmp_path}/job, scope: work, remote: corp/job}}\n")


@pytest.mark.parametrize("who,command", [("owner", "git -C {t}/tool merge feature"),
                                         ("owner", "cd {t}/tool.wt/main && git merge --no-ff feature")])
def test_personal_merge_on_the_owner_turn_is_not_refused(hub, tmp_path, who, command):
    _merge_hub(hub, tmp_path)
    assert decide_turn(hub, tmp_path, who, "Bash", {"command": command.format(t=tmp_path)}) in (None, "allow")


@pytest.mark.parametrize("who", ["owner", "other"])
@pytest.mark.parametrize("command", ["git -C {t}/job merge feature", "env HOME=/h glab mr merge 4 -R corp/job",
                                     "cd {t}/job.wt/x && git merge main"])
def test_work_merge_is_refused(hub, tmp_path, who, command):
    _merge_hub(hub, tmp_path)
    assert decide_turn(hub, tmp_path, who, "Bash", {"command": command.format(t=tmp_path)}) == "deny"


# A merge is allowed only where every target is proven personal: a relative path, a glued `;`,
# a variable, a glob, `cd -`, a subshell or a forge API merge cannot be proven and is refused.
@pytest.mark.parametrize("who", ["owner", "other"])
@pytest.mark.parametrize("command", ["cd ../job && git merge x", "git -C ../job merge x", "cd {t}/job;git merge x",
                                     "R={t}/job; git -C $R merge x", "cd {t}/jo* && git merge x",
                                     "cd - && git merge x", "(cd {t}/job && git merge x)", "git -C {t}/job pull",
                                     "gh pr merge 3 -R Corp/Job", "gh pr merge 3 -R someone/else",
                                     "glab api -X PUT projects/9/merge_requests/2/merge",
                                     "cd /srv/other && git merge x", "git --git-dir=/srv/other/.git merge x",
                                     "GH_REPO=corp/job gh pr merge 3", "GIT_DIR=/srv/other/.git git merge x",
                                     "gh pr merge https://github.com/corp/job/pull/3"])
def test_unprovable_merge_is_refused(hub, tmp_path, who, command):
    _merge_hub(hub, tmp_path)
    inp = {"command": command.format(t=tmp_path)}
    assert decide_turn(hub, tmp_path, who, "Bash", inp, cwd=tmp_path / "tool") == "deny"


def test_relative_cd_inside_a_personal_repo_merges(hub, tmp_path):
    _merge_hub(hub, tmp_path)
    inp = {"command": "cd ../tool.wt/main && git merge x && gh pr merge 2 -R me/tool"}
    assert decide_turn(hub, tmp_path, "owner", "Bash", inp, cwd=tmp_path / "tool") in (None, "allow")


def test_personal_pr_url_merges(hub, tmp_path):
    _merge_hub(hub, tmp_path)
    inp = {"command": "gh pr merge https://github.com/me/tool/pull/3 && git merge x"}
    assert decide_turn(hub, tmp_path, "owner", "Bash", inp, cwd=tmp_path / "tool") in (None, "allow")


def test_personal_merge_on_an_agent_turn_waits_on_the_owner(hub, tmp_path):
    _merge_hub(hub, tmp_path)
    assert decide_turn(hub, tmp_path, "other", "Bash", {"command": f"git -C {tmp_path}/tool merge x"}) == "ask"


def test_persona_lets_the_butler_merge_personal_repos():
    from pathlib import Path
    text = (Path(__file__).resolve().parents[1] / "tools/crow-core/internal/butler/persona.md").read_text()
    assert "merges are refused" not in text and "You cannot push, merge" not in text
    assert "merge only a personal repo" in text
