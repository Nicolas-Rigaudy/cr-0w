package api

// Inputs of the land tick (item_275): the finished runs of the dispatch section and the
// project registry. The tick itself lives in crow-core serve (land_cmd.go).

import (
	"cmp"
	"errors"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"crow-core/contract"
	"crow-core/internal/land"
	"crow-core/internal/work"
)

// FinishedRuns are the finished rows of the dispatch section, with their shipping block.
func (s *Server) FinishedRuns() ([]land.Run, error) { return finishedRows(s.live("dispatch")) }

// RecentRuns is FinishedRuns for the tick: it may be RecentAge old.
func (s *Server) RecentRuns() ([]land.Run, error) { return finishedRows(s.recent("dispatch")) }

func finishedRows(m map[string]any, err error) ([]land.Run, error) {
	if err != nil {
		return nil, err
	}
	return land.FinishedRows(m), nil
}

// DispatchRows is the dispatch section for the tick: every session and run core knows (item_531).
func (s *Server) DispatchRows() (map[string]any, error) { return s.recent("dispatch") }

// registryKeep is how long the registry serves core's own reads: they use its paths and scopes only,
// and the registry file is watched.
const registryKeep = 30 * time.Minute

// RegistryProjects are the registered projects with their path, scope and check commands.
// Before the section's first good read it answers land.ErrLoading: an empty registry would
// read as a project without a scope (item_543).
func (s *Server) RegistryProjects() ([]land.Project, error) {
	e := s.ext["projects"]
	if e == nil {
		return nil, land.ErrLoading
	}
	e.mu.Lock()
	keep := registryKeep
	switch {
	case e.moved():
		keep = e.src.Gap
	case e.err != "":
		keep = max(s.ttl(e), failWait)
	}
	if !e.running && (e.ran.IsZero() || s.o.Now().Sub(e.ran) >= keep) {
		e.begin()
		go s.run(e)
	}
	e.mu.Unlock()
	sec := s.extSection(e, false)
	m, loaded := sec.Data.(map[string]any)
	if !loaded {
		return nil, fmt.Errorf("%w (%s)", land.ErrLoading, sec.Error)
	}
	return LandProjects(m), nil
}

// LandProjects are the registry rows (crow-registry json) as the land stage reads them.
func LandProjects(m map[string]any) []land.Project {
	reg := work.Registry(m)
	out := make([]land.Project, 0, len(reg))
	for _, p := range reg {
		out = append(out, land.Project{Name: p.Name, Path: p.Path, Scope: p.Scope, Land: p.Land, Check: p.Check, Hook: p.Hook})
	}
	return out
}

// landTap lands one run on the owner's tap: the same land.Land as the tick, any label.
type landTap struct {
	st   land.Store
	d    land.Deps
	runs sync.WaitGroup // landings started and not finished, waited on by tests
}

// SetLand wires the owner's land tap (item_499). Set it before serving.
func (s *Server) SetLand(st land.Store, d land.Deps) { s.lands = &landTap{st: st, d: d} }

// landRun takes the owner's tap on a finished personal run (item_499). It refuses an unknown run, a
// work project, a run with nothing to land and one whose branch is not known. Any other tap is kept in
// the land stage and answered 202 at once: it lands now, or by itself after the landing under way, a
// repair or a core restart (item_550). The work feed shows which.
func (s *Server) landRun(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	if s.lands == nil {
		fail(w, http.StatusServiceUnavailable, "landing is not wired in this server")
		return
	}
	run := r.PathValue("run")
	lt := s.lands
	rn, _, err := lt.st.Find(lt.d, run)
	code := http.StatusInternalServerError
	switch {
	case errors.Is(err, land.ErrUnknown):
		code = http.StatusNotFound
	case errors.Is(err, land.ErrScope):
		code = http.StatusForbidden
	case errors.Is(err, land.ErrNothing), errors.Is(err, land.ErrUnclear):
		code = http.StatusConflict
	case errors.Is(err, land.ErrLoading):
		code = http.StatusServiceUnavailable
	}
	if err != nil {
		fail(w, code, "Not landed: "+err.Error())
		return
	}
	fresh, err := lt.st.Tap(rn, s.o.Now())
	if err != nil {
		fail(w, http.StatusInternalServerError, "Not landed, the tap was not saved: "+err.Error())
		return
	}
	names := s.rowNames()
	ev := LiveAction{Action: "run_land", Target: run, Project: rn.Project, OK: true,
		TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface,
		Message: s.tapSays(run, nameOf(names, run), names)}
	if fresh {
		if lerr := s.logAction(ev); lerr != nil {
			fail(w, http.StatusInternalServerError, "Not landed, the tap was not logged: "+errors.Join(lerr, lt.st.Untap(run)).Error())
			return
		}
		s.DrainTaps()
	}
	go s.Refresh("dispatch") // the row turns to landing or queued
	writeJSON(w, http.StatusAccepted, ev)
}

// tapSays words what a tap does now.
func (s *Server) tapSays(run, name string, names map[string]string) string {
	taps, _ := s.lands.st.Taps()
	now := land.Landing()
	if why := tapWaits(taps, now, names)[run]; why != "" {
		return name + " waits " + why + ". It lands by itself"
	}
	return name + " is landing"
}

// tapWaits words what each tap waits for, by run id: a repair, a core restart, or the landing before it
// in its project. A tap that can start now is not in it.
func tapWaits(taps []land.Item, now map[string]land.Progress, names map[string]string) map[string]string {
	ahead := map[string]string{} // project: the run that lands before the next tap
	for run, p := range now {
		ahead[p.Project] = run
	}
	held := land.Held()
	out := map[string]string{}
	for _, w := range taps {
		if _, on := now[w.ID]; on {
			continue
		}
		before, busy := ahead[w.Project]
		wait := w.WaitWords()
		switch {
		case w.InRepair():
			out[w.ID] = "for the repair of its branch"
			continue // the next tap does not wait for it
		case wait != "":
			out[w.ID] = wait
			continue // same
		case busy:
			out[w.ID] = "behind " + nameOf(names, before)
		case held:
			out[w.ID] = "for the core restart"
		}
		ahead[w.Project] = w.ID
	}
	return out
}

// rowNames are the names the owner reads on the run rows, by run id.
func (s *Server) rowNames() map[string]string {
	sec, err := s.work()
	if err != nil {
		return nil
	}
	items, _ := sec.Data.([]contract.WorkItem)
	return namesOf(items)
}

func namesOf(items []contract.WorkItem) map[string]string {
	out := map[string]string{}
	for _, it := range items {
		if it.Kind == contract.WorkRun {
			out[it.Source.Ref] = it.Title
		}
		for _, a := range it.Attempts {
			out[a.Run] = it.Title
		}
	}
	return out
}

func nameOf(names map[string]string, run string) string {
	return cmp.Or(names[run], "another branch")
}

// DrainTaps starts the first waiting tap of every project that is free. It runs on a tap, after each
// landing and once per core tick: that one picks up the taps a restart left.
func (s *Server) DrainTaps() {
	if s.lands == nil {
		return
	}
	taps, err := s.lands.st.Taps()
	if err != nil {
		log.Printf("land taps: %v", err)
		return
	}
	seen := map[string]bool{}
	for _, w := range taps {
		if !seen[w.Project] {
			seen[w.Project] = true
			s.landNext(w.Project)
		}
	}
}

// landNext lands the next tap of the project in the background, then the one after it. tried holds the runs
// this pass left waiting for a clean main checkout: each gets one try per pass.
func (s *Server) landNext(project string, tried ...string) {
	lt := s.lands
	w, ok, err := lt.st.ClaimTap(project, tried...)
	if err != nil {
		log.Printf("land taps of %s: %v", project, err)
	}
	if !ok {
		return
	}
	lt.runs.Add(1)
	go func() {
		defer lt.runs.Done()
		name := nameOf(s.rowNames(), w.ID)
		go s.Refresh("dispatch")
		o, p, repair, err := lt.st.LandTap(w, lt.d)
		ended := o.State != "" && !repair
		if o.State != "" {
			done := LiveAction{Action: "run_land", Target: w.ID, Project: project, OK: o.State == "landed" && err == nil,
				TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface, Message: o.Say(name)}
			if repair {
				done.Message += ". A repair run fixes it, then it lands by itself"
			}
			if err != nil {
				done.Message += ". Not recorded: " + err.Error()
			}
			if !done.OK {
				done.Code = 2
			}
			_ = s.logAction(done)
		} else if err != nil && !errors.Is(err, land.ErrDirty) { // the row says that wait
			log.Printf("land tap of %s: %v", name, err) // it stays in the stage for the next core tick
		}
		land.Finish(project) // recorded and logged first: a waiting core restart goes on from here
		s.Refresh("dispatch")
		if ended {
			if note := land.RunHook(p, o, lt.d); note != "" {
				log.Print(note)
			}
		}
		if errors.Is(err, land.ErrDirty) {
			s.landNext(project, append(tried, w.ID)...)
		} else if err == nil {
			s.landNext(project, tried...)
		}
	}()
}

// markTapped shows on each run row, or mission attempt, that its tap waits and for what.
func markTapped(items []contract.WorkItem, taps []land.Item, now map[string]land.Progress) {
	waits := tapWaits(taps, now, namesOf(items))
	since := map[string]string{}
	for _, w := range taps {
		since[w.ID] = w.Tap
	}
	mark := func(l *contract.WorkLand, run string) string {
		l.State, l.Step, l.Reason, l.Since = "queued", "", cmp.Or(waits[run], "for its turn"), since[run]
		return "Land tapped, it waits " + l.Reason + ". It lands by itself"
	}
	queued := func(l *contract.WorkLand, run string) bool {
		_, on := now[run]
		return l != nil && since[run] != "" && !on
	}
	for i := range items {
		it := &items[i]
		if queued(it.Land, it.Source.Ref) {
			it.Why = mark(it.Land, it.Source.Ref)
		}
		for j := range it.Attempts {
			a := &it.Attempts[j]
			if !queued(a.Land, a.Run) {
				continue
			}
			old := a.Why
			a.Why = mark(a.Land, a.Run)
			if it.Why == work.RunWhy(old) {
				it.Why = work.RunWhy(a.Why)
			}
		}
	}
}

// markLanding shows a landing in progress, its step and its start, on its run row, or on its mission's attempt and
// on the mission when that run gives the mission its reason (item_494).
func markLanding(items []contract.WorkItem, running map[string]land.Progress) {
	mark := func(l *contract.WorkLand, p land.Progress) string {
		l.State, l.Step, l.Reason, l.Since = "landing", p.Step, "", p.Since.UTC().Format(time.RFC3339)
		n := fmt.Sprintf("%d commits", l.Count)
		if l.Count == 1 {
			n = "1 commit"
		}
		return fmt.Sprintf("Landing %s from %s on %s", n, l.Branch, l.Main) // the step stands next to the clock
	}
	for i := range items {
		it := &items[i]
		if p, on := running[it.Source.Ref]; on && it.Land != nil {
			it.Why = mark(it.Land, p)
		}
		for j := range it.Attempts {
			a := &it.Attempts[j]
			p, on := running[a.Run]
			if a.Land == nil || !on {
				continue
			}
			old := a.Why
			a.Why = mark(a.Land, p)
			if it.Why == work.RunWhy(old) {
				it.Why = work.RunWhy(a.Why)
			}
		}
	}
}
