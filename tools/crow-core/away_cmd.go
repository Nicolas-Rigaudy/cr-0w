package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/butler"
	"crow-core/internal/land"
)

// awayTimeout bounds one crow-away call; `repaired` sends a branch to the land stage.
const awayTimeout = 3 * time.Minute

// awayRepair is the label prefix of the runs crow-away starts on a branch (bin/crow_away.py LABEL).
const awayRepair = "away-repair-"

// awayDir is where crow-away keeps its state (bin/crow_away.py).
func awayDir(home string) string { return filepath.Join(home, "local", "state", "away") }

// awayOn is a cheap check: crow-away itself reads the end time and the projects.
func awayOn(home string) bool {
	_, err := os.Stat(filepath.Join(awayDir(home), "mode.json"))
	return err == nil
}

// awayWaiting says a wake waits for the butler in a period still running. One out of time waits for the owner.
func awayWaiting(home string, now time.Time) bool {
	var m struct{ Until time.Time }
	b, err := os.ReadFile(filepath.Join(awayDir(home), "mode.json"))
	if err != nil || json.Unmarshal(b, &m) != nil || !now.Before(m.Until) {
		return false
	}
	files, _ := filepath.Glob(filepath.Join(awayDir(home), "wakes", "*.txt"))
	return len(files) > 0
}

func awayExec(engine string) func(stdin []byte, args ...string) (string, error) {
	return func(stdin []byte, args ...string) (string, error) {
		ctx, cancel := context.WithTimeout(context.Background(), awayTimeout)
		defer cancel()
		cmd := exec.CommandContext(ctx, filepath.Join(engine, "bin", "crow-away"), args...)
		cmd.Stdin = bytes.NewReader(stdin)
		out, err := cmd.Output()
		return strings.TrimSpace(string(out)), err
	}
}

// ownerBack ends away mode at the owner's message and returns its report. When crow-away fails the
// mode ends all the same: its file goes.
func ownerBack(home, engine string) func() string {
	run := awayExec(engine)
	return func() string {
		if !awayOn(home) {
			return ""
		}
		out, err := run(nil, "back")
		if err != nil {
			log.Printf("away: report: %v", err)
			os.Remove(filepath.Join(awayDir(home), "mode.json")) //nolint:errcheck // checked by the next message
			return "Away mode ended. Its report failed: read it with crow away log."
		}
		return out
	}
}

// awayRun carries failures to the butler while the owner is away (runbooks/away-mode.md).
type awayRun struct {
	home string
	run  func(stdin []byte, args ...string) (string, error)
	say  func(id, text, surface, view string) (butler.Msg, error)
	runs func() ([]land.Run, error)
	seen map[string]bool // repair runs already handed over; crow-away also counts each once
	busy atomic.Bool
	logf func(string, ...any)
}

func newAwayRun(home, engine string, say func(id, text, surface, view string) (butler.Msg, error), runs func() ([]land.Run, error)) *awayRun {
	return &awayRun{home: home, run: awayExec(engine), say: say, runs: runs, seen: map[string]bool{}, logf: log.Printf}
}

// outcome hands one land stage outcome to crow-away: a landing is logged, a needs wakes the butler or parks.
func (a *awayRun) outcome(o land.Outcome) {
	if !awayOn(a.home) {
		return
	}
	b, err := json.Marshal(o)
	if err == nil {
		_, err = a.run(b, "outcome")
	}
	if err != nil {
		a.logf("away: outcome of %s: %v", o.Branch, err)
	}
	a.kick()
}

func (a *awayRun) kick() {
	if a.say == nil || !awayOn(a.home) || !a.busy.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer a.busy.Store(false)
		a.pass()
	}()
}

// pass hands over the repair runs that ended, then delivers the waiting wakes.
func (a *awayRun) pass() {
	if out, err := a.run(nil, "status"); err != nil || !strings.HasPrefix(out, "Away mode is on") {
		return // the time is over: the report waits for the owner's next message
	}
	runs, err := a.runs()
	if err != nil {
		a.logf("away: runs: %v", err)
	}
	for _, r := range runs {
		if !strings.HasPrefix(r.Label, awayRepair) || a.seen[r.RunID] {
			continue
		}
		if _, err := a.run(nil, "repaired", "--label", r.Label, "--status", r.Status, "--run", r.RunID); err != nil {
			a.logf("away: repair %s: %v", r.Label, err)
			continue
		}
		a.seen[r.RunID] = true
	}
	files, _ := filepath.Glob(filepath.Join(awayDir(a.home), "wakes", "*.txt")) // names sort by time
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue // the owner came back
		}
		if _, err := a.say(api.ButlerConv, string(b), "core", "away"); err != nil {
			a.logf("away: wake kept for the next tick: %v", err) // core restarts, or no account is free
			return
		}
		os.Remove(f) //nolint:errcheck // sent again on the next tick
	}
}
