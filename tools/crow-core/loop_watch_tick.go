package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"time"

	"crow-core/internal/loopwatch"
)

// loopWatchRun raises one notice per session that summarises in a loop, once per tick (item_506).
// A pass still running skips the next one. The policy file is read at every pass.
type loopWatchRun struct {
	watch  *loopwatch.Watch
	policy string
	name   func(session string) string // what core calls the session, empty when unknown
	notify func(text string)
	busy   atomic.Bool
	logf   func(string, ...any)
}

func newLoopWatchRun(home string, name func(string) string, notify func(string), logf func(string, ...any)) *loopWatchRun {
	return &loopWatchRun{watch: &loopwatch.Watch{Profiles: cdxProfiles(os.Getenv), StateDir: stateDir(home), Now: time.Now},
		policy: filepath.Join(home, loopwatch.PolicyFile), name: name, notify: notify, logf: logf}
}

// kick runs one pass in the background. done is closed when it ends.
func (r *loopWatchRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		rule, err := loopwatch.LoadRule(r.policy)
		if err != nil {
			r.logf("loop notice: %v; using the defaults", err)
		}
		found, err := r.watch.Pass(rule)
		if err != nil {
			r.logf("loop notice: %v", err)
		}
		for _, n := range found {
			text := n.Text(r.name(n.Session))
			r.logf("loop notice: %s", text)
			r.notify(text)
		}
	}()
	return ch
}

// loopNotice sends a notice over two existing routes: the desktop notification crow-runs uses for
// run signals, and a Butler line in Nest like child reports (note is nil without a butler).
// Neither one reaches the phone push.
func loopNotice(note func(string) error, logf func(string, ...any)) func(string) {
	return func(text string) {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := exec.CommandContext(ctx, "notify-send", "-a", "crow", "-u", "normal", "Session in a summary loop", text).Run(); err != nil {
			logf("loop notice: notify-send: %v", err)
		}
		if note == nil {
			return
		}
		if err := note("Session in a summary loop: " + text); err != nil {
			logf("loop notice: butler note: %v", err)
		}
	}
}

// cdxProfiles is the cdx profiles dir: CROW_CDX_PROFILES, CDX_PROFILES, else under CDX_HOME.
func cdxProfiles(getenv func(string) string) string {
	for _, k := range []string{"CROW_CDX_PROFILES", "CDX_PROFILES"} {
		if p := getenv(k); p != "" {
			return p
		}
	}
	cdx := getenv("CDX_HOME")
	if cdx == "" {
		cdx = filepath.Join(getenv("HOME"), ".cdx")
	}
	return filepath.Join(cdx, "profiles")
}
