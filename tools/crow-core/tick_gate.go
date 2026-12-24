package main

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/config"
	"crow-core/internal/land"
	"crow-core/internal/mission"
	"crow-core/internal/queue"
)

// quietMax is the longest core goes without a full pass: the net under a missed change (item_375).
const quietMax = 30 * time.Minute

// tickGate says when a scheduled pass has nothing to do. A quiet pass starts no script. A client,
// work in progress, a moved state file or quietMax makes the pass a full one. Inbox answers,
// landings, account resets and Logics changes start their pass through kickWatch.
type tickGate struct {
	active func() bool // a client is open
	busy   func() bool // work in progress
	sig    func() string
	now    func() time.Time

	last string
	full time.Time
}

func newTickGate(home string, env mission.Env, srv *api.Server, compact config.AskCompact) *tickGate {
	paths := gatePaths(home, os.Getenv)
	return &tickGate{
		active: srv.Active,
		busy:   func() bool { return srv.Busy() || pendingWork(home, env, compact, time.Now()) },
		sig: func() string {
			asks, _ := env.AsksStamp()
			return asks + api.WatchSig(paths)
		},
		now: time.Now,
	}
}

// gatePaths are the files whose change can give a tick work. Files a pass writes itself are left
// out: they would make the next pass a full one.
func gatePaths(home string, getenv func(string) string) []string {
	w := scriptWatch(home, getenv)
	st := filepath.Join(home, "local", "state")
	ls := land.NewStore(home)
	qs := queue.NewStore(st)
	return slices.Concat(w["dispatch"], w["projects"], w[api.PromptsSection], []string{
		filepath.Join(st, "children.json"), autopilot.NewStore(home).Flags, ls.Flags, ls.Stage, qs.Path, qs.Settings,
	})
}

// quiet decides one pass. The signature is taken before the pass: a change during it counts next time.
func (g *tickGate) quiet() bool {
	now, sig := g.now(), g.sig()
	if !g.full.IsZero() && now.Sub(g.full) < quietMax && sig == g.last && !g.active() && !g.busy() {
		return true
	}
	g.full, g.last = now, sig
	return false
}

// pendingWork says the state files hold work a tick moves forward: a live mission, a queue entry
// a tick can act on now, a branch on its way to main that waits for no owner answer, an away wake
// not delivered yet, or an ask due for its compaction.
// A read that fails counts as work.
func pendingWork(home string, env mission.Env, compact config.AskCompact, now time.Time) bool {
	ms, err := env.List()
	if err != nil {
		return true
	}
	for _, m := range ms {
		if m.State == "queued" || m.State == "running" {
			return true
		}
	}
	es, err := queue.NewStore(filepath.Join(home, "local", "state")).List()
	if err != nil || slices.ContainsFunc(es, func(e queue.Entry) bool { return e.Actionable(now) }) {
		return true
	}
	works, err := land.NewStore(home).Works()
	if err != nil || slices.ContainsFunc(works, func(w land.Item) bool { return w.Ask == "" }) {
		return true
	}
	if awayWaiting(home, now) {
		return true
	}
	if compact.Off {
		return false
	}
	asks, err := env.ListAsks()
	if err != nil {
		return true
	}
	return slices.ContainsFunc(asks, func(a mission.Ask) bool {
		at, err := time.Parse(time.RFC3339, a.Created)
		age := now.Sub(at)
		return err == nil && a.State == "open" && a.Approval == nil && a.Compacted == nil && age >= compact.After && age < compact.After+15*time.Minute
	})
}

// onBattery reads the mains state under dir (/sys/class/power_supply), at most twice a minute.
// A machine without a mains entry is not on battery.
func onBattery(dir string, now func() time.Time) func() bool {
	var (
		mu  sync.Mutex
		at  time.Time
		off bool
	)
	return func() bool {
		mu.Lock()
		defer mu.Unlock()
		if t := now(); at.IsZero() || t.Sub(at) >= 30*time.Second {
			at = t
			files, _ := filepath.Glob(filepath.Join(dir, "*", "online"))
			mains, on := 0, 0
			for _, f := range files {
				typ, _ := os.ReadFile(filepath.Join(filepath.Dir(f), "type"))
				if strings.TrimSpace(string(typ)) != "Mains" {
					continue
				}
				mains++
				if b, err := os.ReadFile(f); err == nil && strings.TrimSpace(string(b)) == "1" {
					on++
				}
			}
			off = mains > 0 && on == 0
		}
		return off
	}
}
