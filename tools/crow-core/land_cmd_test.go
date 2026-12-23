package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/land"
	"crow-core/internal/mission"
)

func noProjects() ([]land.Project, error) { return nil, nil }

func TestLandCmdOffByDefault(t *testing.T) {
	home := t.TempDir()
	var out bytes.Buffer
	if err := landCmd(home, noProjects, nil, &out); err != nil || !strings.Contains(out.String(), "off for every project") {
		t.Fatalf("list: %q %v", out.String(), err)
	}
	out.Reset()
	if err := landCmd(home, noProjects, []string{"on", "cr-0w"}, &out); err != nil {
		t.Fatal(err)
	}
	out.Reset()
	if err := landCmd(home, noProjects, []string{"list"}, &out); err != nil || out.String() != "landing on: cr-0w\n" {
		t.Fatalf("list after on: %q %v", out.String(), err)
	}
	if err := landCmd(home, noProjects, []string{"maybe"}, &out); err == nil {
		t.Fatal("bad args accepted")
	}
}

// item_552: the list names the projects that land by themselves and those the switch holds.
func TestLandCmdNamesAutoProjects(t *testing.T) {
	home := t.TempDir()
	projects := func() ([]land.Project, error) {
		check := []string{"make check"}
		return []land.Project{{Name: "a", Scope: "personal", Land: "auto", Check: check},
			{Name: "b", Scope: "personal", Land: "ask", Check: check}, {Name: "c", Scope: "personal", Land: "auto"},
			{Name: "w", Scope: "work", Land: "auto", Check: check}}, nil
	}
	run := func(args ...string) string {
		var out bytes.Buffer
		if err := landCmd(home, projects, args, &out); err != nil {
			t.Fatal(err)
		}
		return out.String()
	}
	if got := run("list"); got != "finished runs land by themselves: a\n" {
		t.Fatalf("list %q", got)
	}
	if got := run("on", "b"); !strings.Contains(got, "b has land: ask") {
		t.Fatalf("on %q", got)
	}
	run("off", "a")
	if got := run("list"); !strings.Contains(got, "held by crow land off: a") || strings.Contains(got, "by themselves: a") {
		t.Fatalf("list %q", got)
	}
}

func TestRunChecksNamesEveryFailedCheck(t *testing.T) {
	dir := t.TempDir()
	crow := `printf 'pass  leak        ok\nfail  pytest      2 failed\nmore\nfail  ruff        E501\ncrow-check: RED\n'; exit 1`
	out, err := runChecks([]string{crow, "true", "echo lint broke; false", "printf -- '--- FAIL: TestA\n--- FAIL: TestB\n'; exit 2", "touch ran"}, dir)
	if err == nil {
		t.Fatal("red checks passed")
	}
	for _, want := range []string{"failed: pytest, ruff, echo lint broke; false, printf", "pytest: 2 failed", "ruff: E501", "lint broke", "TestA", "TestB"} {
		if !strings.Contains(out, want) {
			t.Errorf("no %q in %q", want, out)
		}
	}
	if strings.Contains(out, "leak") || strings.Contains(out, "\n") {
		t.Errorf("%q", out)
	}
	if _, err := os.Stat(filepath.Join(dir, "ran")); err != nil {
		t.Error("a check after a red one did not run in the worktree")
	}
}

func TestRunChecksKeepsNamesPastALongDetail(t *testing.T) {
	out, _ := runChecks([]string{"head -c 5000 /dev/zero | tr '\\0' x; exit 1", "exit 3 # second"}, t.TempDir())
	if !strings.Contains(out, "exit 3 # second") || len(out) > 1000 {
		t.Fatalf("%d %q", len(out), out)
	}
}

// AC1 (item_543): two errors of one linter are both in the message, whatever the linter prints last.
func TestRunChecksShowsEveryLintError(t *testing.T) {
	lint := `printf 'a.qml:3: raw colour: red\nb.qml:9: raw spacing: 7\n\n2 raw values\n'; exit 1`
	eslint := `printf '  4:1  error  no-undef\n  8:2  error  no-unused-vars\n2 problems\n'; exit 1`
	out, err := runChecks([]string{lint, eslint}, t.TempDir())
	if err == nil {
		t.Fatal("red checks passed")
	}
	for _, want := range []string{"a.qml:3: raw colour: red", "b.qml:9: raw spacing: 7", "no-undef", "no-unused-vars"} {
		if !strings.Contains(out, want) {
			t.Errorf("no %q in %q", want, out)
		}
	}
	many, _ := runChecks([]string{`for i in $(seq 50); do echo "a.sh:$i: bad"; done; exit 1`}, t.TempDir())
	if !strings.Contains(many, "a.sh:40: bad, and 10 more") {
		t.Errorf("%q", many)
	}
}

// ESLint prints the file on its own line: each error still says where it is.
func TestRunChecksNamesTheFileOfAnESLintError(t *testing.T) {
	dir := t.TempDir()
	eslint := `printf "\n$PWD/src/a.ts\n  4:1  error  no-undef\n\n$PWD/src/b.ts\n  4:1  error  no-undef\n\n2 problems\n"; exit 1`
	out, _ := runChecks([]string{eslint}, dir)
	if !strings.Contains(out, ": src/a.ts:4:1  error  no-undef, src/b.ts:4:1  error  no-undef") {
		t.Errorf("%q", out)
	}
}

// Long lines past the cap are counted, for each red command.
func TestRunChecksCountsTheLongLinesItDrops(t *testing.T) {
	long := `for i in $(seq 40); do echo "%s.sh:$i: $(printf '%%0250d' 0)"; done; exit 1`
	out, _ := runChecks([]string{fmt.Sprintf(long, "a"), fmt.Sprintf(long, "b")}, t.TempDir())
	_, detail, _ := strings.Cut(out, "exit 1. ")
	for _, f := range []string{"a", "b"} {
		shown := strings.Count(detail, f+".sh:") - 1 // the command names it once
		if want := fmt.Sprintf(", and %d more", 40-shown); shown < 5 || !strings.Contains(detail, want) {
			t.Errorf("%s: %d shown, no %q in %q", f, shown, want, detail)
		}
	}
	if len(detail) > checkDetail+10 {
		t.Errorf("detail of %d characters", len(detail))
	}
}

func TestRunChecksGreen(t *testing.T) {
	if out, err := runChecks([]string{"echo 0 failed", "true"}, t.TempDir()); err != nil || out != "" {
		t.Fatalf("%q %v", out, err)
	}
}

func TestLandRunLogsWhatTheRestartHoldsBack(t *testing.T) {
	got := make(chan string, 1)
	l := &landRun{run: func() (land.Report, error) { return land.Report{Held: []string{"run r1 (proj)"}}, nil },
		logf: func(f string, a ...any) { got <- fmt.Sprintf(f, a...) }}
	l.kick()
	if s := <-got; s != "land: not started while a core restart waits: run r1 (proj)" {
		t.Fatal(s)
	}
}

// A core cut during a landing check leaves no log file: none exists while the check runs.
func TestLandingCheckLeavesNoFile(t *testing.T) {
	tmp := t.TempDir()
	t.Setenv("TMPDIR", tmp)
	if out, err := runScoped(tmp, "", "sh", "-c", "ls; echo done"); err != nil || out != "done\n" {
		t.Fatalf("%q %v", out, err)
	}
}

func TestLandBranchByHand(t *testing.T) {
	home, repo := t.TempDir(), filepath.Join(t.TempDir(), "job")
	if err := os.Mkdir(repo, 0o755); err != nil {
		t.Fatal(err)
	}
	git := func(args ...string) {
		t.Helper()
		if _, err := land.Git(repo, append([]string{"-c", "user.name=t", "-c", "user.email=t@t"}, args...)...); err != nil {
			t.Fatal(err)
		}
	}
	git("init", "-q", "-b", "main")
	git("commit", "-q", "--allow-empty", "-m", "one")
	git("checkout", "-q", "-b", "fix")
	git("commit", "-q", "--allow-empty", "-m", "two")
	git("checkout", "-q", "main")
	git("worktree", "add", "-q", repo+".wt/fix", "fix")
	projects := func() ([]land.Project, error) {
		return []land.Project{{Name: "job", Path: repo, Scope: "work"}}, nil
	}
	var out bytes.Buffer
	for _, bad := range [][]string{{"fix", "--project", "nope"}, {"nope", "--project", "job"}, {"fix", "--project"}, {"fix"}} {
		if err := landCmd(home, projects, bad, &out); err == nil {
			t.Errorf("%v accepted", bad)
		}
	}
	if err := landCmd(home, projects, []string{"fix", "--project", "job"}, &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.String(), "nothing is pushed") {
		t.Errorf("%q", out.String())
	}
	out.Reset()
	if err := landCmd(home, projects, []string{"status"}, &out); err != nil || !strings.Contains(out.String(), "job  fix  review") {
		t.Errorf("%q %v", out.String(), err)
	}
}

func TestLandDropAndHeldStatus(t *testing.T) {
	home := t.TempDir()
	file := land.NewStore(home).Stage
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(`{"work":[{"id":"branch:job:fix","project":"job","branch":"fix","state":"review"},
		{"id":"r1","project":"job","branch":"auto","state":"land"}]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	projects := func() ([]land.Project, error) { return []land.Project{{Name: "job", Path: home, Scope: "work"}}, nil }
	var out bytes.Buffer
	if err := landCmd(home, projects, []string{"status"}, &out); err != nil || strings.Count(out.String(), "held: landing is off") != 1 {
		t.Errorf("%q %v", out.String(), err)
	}
	for _, bad := range [][]string{{"drop"}, {"drop", "auto", "--project", "job"}, {"drop", "nope", "--project", "job"}, {"drop", "a", "b"}} {
		if err := landCmd(home, projects, bad, &out); err == nil {
			t.Errorf("%v accepted", bad)
		}
	}
	if err := landCmd(home, projects, []string{"drop", "fix", "--project", "job"}, &out); err != nil {
		t.Fatal(err)
	}
	if works, err := land.NewStore(home).Works(); err != nil || len(works) != 1 || works[0].Branch != "auto" {
		t.Errorf("%+v %v", works, err)
	}
}

// fakeEngine is an engine checkout whose script prints and exits as body says.
func fakeEngine(t *testing.T, script, body string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "bin", script), []byte("#!/bin/sh\n"+body+"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestStageDispatchTellsAWaitFromARefusal(t *testing.T) {
	for code, want := range map[string]error{"outward_action": land.ErrRefused, "bad_cwd": land.ErrRefused,
		"too_many_runs": land.ErrWait, "cwd_busy": land.ErrWait, "no_allowed_account": land.ErrWait, "dispatch_failed": nil} {
		engine := fakeEngine(t, "crow-runs", `echo '{"ok": false, "error": {"code": "`+code+`", "message": "why not"}}'; exit 1`)
		err := stageDeps("", engine, mission.Env{}, nil).Dispatch("p", "l", "review", "x", "/w")
		if err == nil || !strings.Contains(err.Error(), "why not") || errors.Is(err, land.ErrRefused) != (want == land.ErrRefused) || errors.Is(err, land.ErrWait) != (want == land.ErrWait) {
			t.Errorf("%s: %v", code, err)
		}
	}
}

func TestStageErrorsCarryStderr(t *testing.T) {
	const body = `echo "the cause" >&2; exit 3`
	_, reg := registryProjects(fakeEngine(t, "crow-registry", body))()
	d := stageDeps("", fakeEngine(t, "crow-runs", body), mission.Env{}, nil)
	_, final := d.Final("r1")
	for name, err := range map[string]error{"registry": reg, "final": final, "dispatch": d.Dispatch("p", "l", "review", "x", "/w")} {
		if err == nil || !strings.Contains(err.Error(), "the cause") || !strings.Contains(err.Error(), "exit status 3") {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestStageRefusalReadsTheCode(t *testing.T) { // item_527: a hard account limit never passes later
	for code, want := range map[string]error{"account_limit": land.ErrRefused, "bad_cwd": land.ErrRefused, "too_many_runs": land.ErrWait} {
		if err := stageRefusal(&mission.DispatchError{Code: code, Message: "m"}); !errors.Is(err, want) {
			t.Errorf("%s: %v", code, err)
		}
	}
}

func TestLowReviewRunsOnTheSmallerModel(t *testing.T) { // item_527
	for kind, small := range map[string]bool{"review": false, land.ReviewLow: true, "build": false} {
		out := filepath.Join(t.TempDir(), "args")
		engine := fakeEngine(t, "crow-runs", `echo "$*" > '`+out+`'; echo '{"ok": true, "run_id": "r"}'`)
		if err := stageDeps("", engine, mission.Env{}, nil).Dispatch("p", "l", kind, "x", "/w"); err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(out)
		if err != nil {
			t.Fatal(err)
		}
		want := "--kind " + strings.TrimSuffix(kind, "-low") + " "
		if !strings.Contains(string(b), want) || strings.Contains(string(b), "--model sonnet") != small {
			t.Errorf("%s: %s", kind, b)
		}
	}
}
