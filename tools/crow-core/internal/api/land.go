package api

// Inputs of the land tick (item_275): the finished runs of the dispatch section and the
// project registry. The tick itself lives in crow-core serve (land_cmd.go).

import (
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
func (s *Server) FinishedRuns() ([]land.Run, error) {
	m, err := s.live("dispatch")
	if err != nil {
		return nil, err
	}
	return land.FinishedRows(m), nil
}

// RegistryProjects are the registered projects with their path, scope and check commands.
// Before the section's first good read it answers land.ErrLoading: an empty registry would
// read as a project without a scope (item_543).
func (s *Server) RegistryProjects() ([]land.Project, error) {
	e := s.ext["projects"]
	if e == nil {
		return nil, land.ErrLoading
	}
	sec := s.extSection(e, true)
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
		out = append(out, land.Project{Name: p.Name, Path: p.Path, Scope: p.Scope, Check: p.Check, Hook: p.Hook})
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

// landRun lands a finished personal run on main (item_499). It refuses an unknown run, a
// work project, a run with nothing to land and a second landing of the same project, then
// answers 202 at once: the check can run for minutes, the work feed shows it as landing.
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
	rn, p, err := land.Find(lt.d, run)
	code := http.StatusInternalServerError
	switch {
	case errors.Is(err, land.ErrUnknown):
		code = http.StatusNotFound
	case errors.Is(err, land.ErrScope):
		code = http.StatusForbidden
	case errors.Is(err, land.ErrNothing):
		code = http.StatusConflict
	case errors.Is(err, land.ErrLoading):
		code = http.StatusServiceUnavailable
	}
	if err != nil {
		fail(w, code, fmt.Sprintf("run %s: %v", run, err))
		return
	}
	if !land.TryStart(rn.Project, rn.RunID) {
		why := land.ErrBusy
		if land.Held() {
			why = land.ErrHeld
		}
		fail(w, http.StatusConflict, fmt.Sprintf("run %s: %v", run, why))
		return
	}
	// Read under the claim: the stage takes the same one to start a repair.
	if busy, err := lt.st.Repairing(rn.Project, rn.Branch); err != nil || busy {
		land.Finish(rn.Project)
		if err != nil {
			fail(w, http.StatusInternalServerError, "landing not started, the land stage is unreadable: "+err.Error())
			return
		}
		fail(w, http.StatusConflict, fmt.Sprintf("run %s: %v", run, land.ErrRepair))
		return
	}
	ev := LiveAction{Action: "run_land", Target: run, Project: rn.Project, OK: true,
		TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface,
		Message: fmt.Sprintf("landing %s on %s", rn.Branch, rn.Main)}
	if lerr := s.logAction(ev); lerr != nil {
		land.Finish(rn.Project)
		fail(w, http.StatusInternalServerError, "landing not started, not logged: "+lerr.Error())
		return
	}
	lt.runs.Add(1)
	go func() {
		defer lt.runs.Done()
		o := land.Land(rn, p, lt.d)
		rerr := lt.st.Record(o)
		done := LiveAction{Action: "run_land", Target: run, Project: rn.Project, OK: o.State == "landed" && rerr == nil,
			TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface, Message: o.Line()}
		if rerr != nil {
			done.Code, done.Message = 2, "landing ran but was not recorded: "+rerr.Error()
		} else if o.State != "landed" {
			done.Code = 2
		}
		_ = s.logAction(done)
		land.Finish(rn.Project) // recorded and logged first: a waiting core restart goes on from here
		s.Refresh("dispatch")
		if note := land.RunHook(p, o, lt.d); note != "" {
			log.Print(note)
		}
	}()
	go s.Refresh("dispatch") // the row turns to landing
	writeJSON(w, http.StatusAccepted, ev)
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
