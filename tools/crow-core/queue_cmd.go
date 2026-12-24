package main

import (
	"cmp"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/mission"
	"crow-core/internal/queue"
)

// queueRun starts the queue entries that came due (item_454, item_525), once per core tick.
// A pass still going skips the next.
type queueRun struct {
	run  func() (queue.Report, error)
	busy atomic.Bool
	logf func(string, ...any)
}

var labelRE = regexp.MustCompile(`[^a-z0-9]+`)

func newQueueRun(home, engine string, logf func(string, ...any)) *queueRun {
	st := queue.NewStore(filepath.Join(home, "local", "state"))
	dispatch := func(s queue.Entry, prompt, ctx string) (string, error) {
		label := strings.Trim(labelRE.ReplaceAllString(strings.ToLower(cmp.Or(s.Ref, s.Title)), "-"), "-")
		if len(label) > 40 {
			label = strings.TrimRight(label[:40], "-")
		}
		extra := []string{"--context", ctx, "--by", s.By}
		if s.When == queue.Now { // it keeps the head of the queue if it must wait for room
			extra = append(extra, "--when", queue.Now)
		}
		if s.Ref != "" {
			extra = append(extra, "--logics", s.Ref)
		}
		if s.Account != "" {
			extra = append(extra, "--account", s.Account)
		}
		res, err := crowRunsDispatch(engine, s.Project, s.When+"-"+cmp.Or(label, "start"), prompt, extra...)
		return cmp.Or(res.RunID, res.QueueID), startRefusal(err)
	}
	return &queueRun{run: func() (queue.Report, error) { return queue.Tick(st, time.Now(), home, dispatch) }, logf: logf}
}

// startRefusal marks a refusal that no later tick can pass. An error without a code (a broken
// script, a timeout) is tried again.
func startRefusal(err error) error {
	var de *mission.DispatchError
	if !errors.As(err, &de) {
		return err
	}
	switch de.Code {
	case "", "too_many_runs", "cwd_busy", "no_room", "no_allowed_account", "account_limit", "session_busy":
		return err
	}
	return fmt.Errorf("%w: %s", queue.ErrFinal, de.Message)
}

// kick starts a pass in the background unless one is running. done is closed when it ends.
func (r *queueRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	if !launching.begin("queued starts") { // a restart waits: the next tick does it
		r.busy.Store(false)
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		defer launching.end("queued starts")
		rep, err := r.run()
		if err != nil {
			r.logf("queue: %v", err)
		}
		for _, s := range rep.Queued {
			r.logf("queue: %s start %s on %s handed over (%s)", s.When, s.Title, s.Project, s.LastRun)
		}
		for _, f := range rep.Failed {
			r.logf("queue: refused %s", f)
		}
	}()
	return ch
}
