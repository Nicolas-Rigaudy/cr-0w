package main

import (
	"cmp"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/schedule"
)

// scheduleRun queues the scheduled starts that came due (item_454), once per core tick.
// A pass still going skips the next.
type scheduleRun struct {
	run  func() (schedule.Report, error)
	busy atomic.Bool
	logf func(string, ...any)
}

var labelRE = regexp.MustCompile(`[^a-z0-9]+`)

func newScheduleRun(home, engine string, logf func(string, ...any)) *scheduleRun {
	st := schedule.NewStore(home)
	dispatch := func(s schedule.Start, prompt, ctx string) (string, error) {
		label := strings.Trim(labelRE.ReplaceAllString(strings.ToLower(cmp.Or(s.Ref, s.Title)), "-"), "-")
		if len(label) > 40 {
			label = strings.TrimRight(label[:40], "-")
		}
		extra := []string{"--context", ctx}
		if s.Ref != "" {
			extra = append(extra, "--logics", s.Ref)
		}
		if s.Account != "" {
			extra = append(extra, "--account", s.Account)
		}
		res, err := crowRunsDispatch(engine, s.Project, s.When+"-"+cmp.Or(label, "start"), prompt, extra...)
		return cmp.Or(res.RunID, res.QueueID), err
	}
	return &scheduleRun{run: func() (schedule.Report, error) { return schedule.Tick(st, time.Now(), home, dispatch) }, logf: logf}
}

func (r *scheduleRun) kick() {
	if !r.busy.CompareAndSwap(false, true) {
		return
	}
	if !launching.begin("scheduled starts") { // a restart waits: the next tick does it
		r.busy.Store(false)
		return
	}
	go func() {
		defer r.busy.Store(false)
		defer launching.end("scheduled starts")
		rep, err := r.run()
		if err != nil {
			r.logf("schedule: %v", err)
		}
		for _, s := range rep.Queued {
			r.logf("schedule: %s start %s on %s handed over (%s)", s.When, s.Title, s.Project, s.LastRun)
		}
		for _, f := range rep.Failed {
			r.logf("schedule: refused %s", f)
		}
	}()
}
