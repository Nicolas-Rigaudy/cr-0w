package main

import (
	"strings"
	"sync/atomic"

	"crow-core/internal/config"
	"crow-core/internal/mission"
)

// askCompactRun compacts sessions that wait long on an open ask, once per tick (item_470).
// A pass still running skips the next one.
type askCompactRun struct {
	rule    mission.AskCompact
	compact func(mission.AskCompact) ([]string, error)
	busy    atomic.Bool
	logf    func(string, ...any)
}

func newAskCompactRun(c config.AskCompact, compact func(mission.AskCompact) ([]string, error), logf func(string, ...any)) *askCompactRun {
	return &askCompactRun{rule: mission.AskCompact{Off: c.Off, After: c.After, MinTokens: c.MinTokens}, compact: compact, logf: logf}
}

// kick runs one pass in the background. done is closed when it ends.
func (r *askCompactRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if r.rule.Off || !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		ids, err := r.compact(r.rule)
		if err != nil {
			r.logf("ask compact: %v", err)
		}
		if len(ids) > 0 {
			r.logf("ask compact: recorded on %s (sent, shared or failed in ask.json)", strings.Join(ids, ", "))
		}
	}()
	return ch
}
