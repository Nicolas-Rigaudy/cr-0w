package main

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/land"
	"crow-core/internal/mission"
)

// Event kicks (item_527): what frees or adds work starts a pass at once. The 2 minute tick stays as
// the fallback for whatever a look misses.

// kickEvery is how often the event sources are read. A look only stats files.
const kickEvery = 2 * time.Second

// startFlow runs the passes that start work, one after the other: due queue entries, queued
// launches, autopilot. A kick during a round runs one more round after it.
type startFlow struct {
	steps          []func() <-chan struct{}
	mu             sync.Mutex
	running, again bool
}

func (f *startFlow) kick() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.running {
		f.again = true
		return
	}
	f.running = true
	go f.rounds()
}

func (f *startFlow) rounds() {
	for {
		for _, step := range f.steps {
			<-step()
		}
		f.mu.Lock()
		if !f.again {
			f.running = false
			f.mu.Unlock()
			return
		}
		f.again = false
		f.mu.Unlock()
	}
}

// The four events that kick.
const (
	kickAnswer = "inbox answer"
	kickLanded = "land finished"
	kickReset  = "account reset"
	kickLogics = "logics change"
)

// kickWatch compares the event sources with its last look and kicks on what changed.
type kickWatch struct {
	stamp  func() (string, error)   // moves when any ask is written
	closed func() ([]string, error) // the asks that are answered or cancelled
	lands  func() string            // moves when a landing ends
	resets func() []time.Time       // when an account frees, as known now
	logics func() (string, error)   // moves with the Logics docs of the open projects
	kick   func(why string)
	now    func() time.Time

	seen                    bool
	last                    time.Time
	askSig, landSig, docSig string
	settling                string // a doc signature seen once: it kicks when the next look finds it again
	done                    map[string]bool
	due                     []time.Time
}

func newKickWatch(home string, env mission.Env, projects func() ([]land.Project, error), resets func() []time.Time, kick func(string)) *kickWatch {
	st := autopilot.NewStore(home)
	return &kickWatch{
		stamp: env.AsksStamp,
		closed: func() ([]string, error) {
			asks, err := env.ListAsks()
			var ids []string
			for _, a := range asks {
				if a.State != "open" {
					ids = append(ids, a.ID)
				}
			}
			return ids, err
		},
		lands: func() string { return api.WatchSig([]string{land.NewStore(home).Log}) },
		resets: func() []time.Time {
			out := resets()
			waits, err := st.Waits() // also known when nobody reads the accounts section
			if err != nil {
				return out
			}
			for _, w := range waits.Items {
				if t, err := time.Parse(time.RFC3339, w.At); err == nil {
					out = append(out, t)
				}
			}
			return out
		},
		logics: func() (string, error) { return openLogics(st, projects) },
		kick:   kick,
		now:    time.Now,
	}
}

// openLogics is the signature of the docs the matcher reads, over the projects with autopilot on.
func openLogics(st autopilot.Store, projects func() ([]land.Project, error)) (string, error) {
	on, err := st.On()
	if err != nil || len(on) == 0 {
		return "", err
	}
	all, err := projects()
	if err != nil {
		return "", err
	}
	var dirs []string
	for _, p := range all {
		if p.Path == "" || !slices.Contains(on, p.Name) {
			continue
		}
		for _, d := range []string{"backlog", "request", "roadmap"} {
			dir := filepath.Join(p.Path, "logics", d)
			if _, err := os.Stat(dir); err == nil {
				dirs = append(dirs, dir)
			}
		}
	}
	return api.WatchSig(dirs), nil
}

// look reads every source once. The first look only remembers: the first tick reads it all anyway.
func (w *kickWatch) look() {
	first := !w.seen
	w.seen = true
	tell := func(why string) {
		if !first {
			w.kick(why)
		}
	}
	if sig, err := w.stamp(); err == nil && (first || sig != w.askSig) {
		if ids, err := w.closed(); err == nil {
			w.askSig = sig
			done, fresh := map[string]bool{}, false
			for _, id := range ids {
				done[id] = true
				fresh = fresh || !w.done[id]
			}
			w.done = done
			if fresh {
				tell(kickAnswer)
			}
		}
	}
	if sig := w.lands(); sig != w.landSig {
		w.landSig = sig
		tell(kickLanded)
	}
	w.lookResets(tell)
	sig, err := w.logics()
	switch {
	case err != nil: // the registry is not readable now
	case first:
		w.docSig, w.settling = sig, sig
	case sig == w.docSig:
		w.settling = sig
	case sig != w.settling: // still being written
		w.settling = sig
	default:
		w.docSig = sig
		tell(kickLogics)
	}
}

// lookResets kicks for a reset passed since the last look. The times of the last look count too:
// a fresh account read already names the next window.
func (w *kickWatch) lookResets(tell func(string)) {
	now, known := w.now(), w.resets()
	if slices.ContainsFunc(slices.Concat(w.due, known), func(t time.Time) bool {
		t = t.Add(time.Second) // the limits count a window as free once its reset is past
		return t.After(w.last) && !t.After(now)
	}) {
		tell(kickReset)
	}
	w.due, w.last = known, now
}

func (w *kickWatch) loop(ctx context.Context) {
	tk := time.NewTicker(kickEvery)
	defer tk.Stop()
	for {
		w.look()
		select {
		case <-ctx.Done():
			return
		case <-tk.C:
		}
	}
}

// onKick starts what the event can free, the start passes always.
func onKick(flow, lands, resume func(), logf func(string, ...any)) func(string) {
	return func(why string) {
		logf("kick: %s", why)
		switch why {
		case kickAnswer: // the land stage asks too
			lands()
		case kickReset: // limit-cut children
			resume()
		}
		flow()
	}
}
