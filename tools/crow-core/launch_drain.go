package main

import (
	"context"
	"encoding/json"
	"log"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"time"
)

// launchDrainTimeout bounds one drain of the launch queue (item_413).
const launchDrainTimeout = 15 * time.Minute

// launchDrain re-runs the queued launches once per tick: those still refused stay queued.
// A drain still running skips the next one.
type launchDrain struct {
	run  func(ctx context.Context) ([]byte, error)
	busy atomic.Bool
	logf func(string, ...any)
	name string // log prefix; "" is the launch queue
}

func newLaunchDrain(engine string) *launchDrain {
	bin := filepath.Join(engine, "bin", "crow-children")
	return &launchDrain{
		run:  func(ctx context.Context) ([]byte, error) { return exec.CommandContext(ctx, bin, "drain").Output() },
		logf: log.Printf,
	}
}

// newLimitResume resumes children cut by a usage limit once their window reset (item_414):
// `crow-supervise tick` answers {"ran":[{id, rc}]} like the launch drain.
func newLimitResume(engine string) *launchDrain {
	bin := filepath.Join(engine, "bin", "crow-supervise")
	return &launchDrain{
		run:  func(ctx context.Context) ([]byte, error) { return exec.CommandContext(ctx, bin, "tick").Output() },
		logf: log.Printf,
		name: "limit resume",
	}
}

func (d *launchDrain) label() string {
	if d.name == "" {
		return "launch queue"
	}
	return d.name
}

// kick starts a drain in the background unless one is running. done is closed when it ends.
func (d *launchDrain) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !d.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	if !launching.begin(d.label()) { // a restart waits: the next tick drains
		d.busy.Store(false)
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer d.busy.Store(false)
		defer launching.end(d.label())
		ctx, cancel := context.WithTimeout(context.Background(), launchDrainTimeout)
		defer cancel()
		out, err := d.run(ctx)
		if err != nil {
			d.logf("%s: %v", d.label(), err)
			return
		}
		var res struct {
			Ran []struct {
				ID string `json:"id"`
				RC int    `json:"rc"`
			} `json:"ran"`
		}
		if json.Unmarshal(out, &res) == nil && len(res.Ran) > 0 {
			d.logf("%s: %s", d.label(), out)
		}
	}()
	return ch
}
