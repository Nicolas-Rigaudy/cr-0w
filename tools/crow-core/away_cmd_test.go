package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/butler"
	"crow-core/internal/land"
)

type awayFake struct {
	calls []string
	said  []string
	err   error
}

func newAwayFake(t *testing.T, on bool) (*awayRun, *awayFake) {
	t.Helper()
	home, f := t.TempDir(), &awayFake{}
	if on {
		put(t, filepath.Join(awayDir(home), "mode.json"), "{}")
		put(t, filepath.Join(awayDir(home), "wakes", "1.txt"), "first")
		put(t, filepath.Join(awayDir(home), "wakes", "2.txt"), "second")
	}
	return &awayRun{home: home, seen: map[string]bool{}, logf: t.Logf,
		run: func(stdin []byte, args ...string) (string, error) {
			f.calls = append(f.calls, strings.Join(args, " ")+string(stdin))
			return "Away mode is on for demo", nil
		},
		say: func(id, text, surface, view string) (butler.Msg, error) {
			if f.err == nil {
				f.said = append(f.said, id+" "+surface+" "+view+" "+text)
			}
			return butler.Msg{}, f.err
		},
		runs: func() ([]land.Run, error) {
			return []land.Run{{RunID: "r1", Label: "away-repair-a-1", Status: "done"}, {RunID: "r2", Label: "build", Status: "done"}}, nil
		},
	}, f
}

func put(t *testing.T, path, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestAwayDeliversEachWakeOnceAsACoreTurn(t *testing.T) {
	a, f := newAwayFake(t, true)
	f.err = errors.New("core restarts")
	a.pass()
	if left, _ := filepath.Glob(filepath.Join(awayDir(a.home), "wakes", "*")); len(left) != 2 {
		t.Fatalf("a refused wake is gone: %v", left)
	}
	f.err = nil
	a.pass()
	a.pass()
	if got := strings.Join(f.said, "|"); got != "main core away first|main core away second" {
		t.Fatalf("said %q", got)
	}
	n := 0
	for _, c := range f.calls {
		if strings.HasPrefix(c, "repaired") {
			n++
			if c != "repaired --label away-repair-a-1 --status done --run r1" {
				t.Fatalf("call %q", c)
			}
		}
	}
	if n != 1 {
		t.Fatalf("repair handed over %d times: %v", n, f.calls)
	}
}

func TestAwayHearsLandOutcomesOnlyWhileOn(t *testing.T) {
	for _, on := range []bool{false, true} {
		a, f := newAwayFake(t, on)
		a.busy.Store(true) // the outcome alone, no pass
		a.outcome(land.Outcome{Project: "demo", Branch: "fix-a", State: "needs", Reason: "red"})
		if heard := len(f.calls) == 1 && strings.Contains(f.calls[0], `"branch":"fix-a"`); heard != on {
			t.Fatalf("on %v: calls %v", on, f.calls)
		}
	}
}

func TestOwnerBackEndsTheModeEvenWhenTheReportFails(t *testing.T) {
	home, engine := t.TempDir(), t.TempDir()
	back := ownerBack(home, engine)
	if got := back(); got != "" {
		t.Fatalf("mode off: %q", got)
	}
	put(t, filepath.Join(awayDir(home), "mode.json"), "{}")
	if got := back(); !strings.Contains(got, "report failed") || awayOn(home) {
		t.Fatalf("report %q, still on %v", got, awayOn(home))
	}
	put(t, filepath.Join(awayDir(home), "mode.json"), "{}")
	put(t, filepath.Join(engine, "bin", "crow-away"), "#!/bin/sh\necho \"report $1\"\n")
	if err := os.Chmod(filepath.Join(engine, "bin", "crow-away"), 0o700); err != nil {
		t.Fatal(err)
	}
	if got := back(); got != "report back" {
		t.Fatalf("report %q", got)
	}
}
