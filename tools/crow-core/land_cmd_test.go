package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/land"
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
	home, repo := t.TempDir(), t.TempDir()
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
