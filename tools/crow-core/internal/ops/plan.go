package ops

import (
	"maps"
	"math"
	"slices"
	"strings"
	"time"

	"crow-core/contract"
)

// Plan is the dispatch forecast of `crow-accounts plan` (item_453): per registry scope the
// account a dispatch lands on now, or the accounts that wait and when they free.
type Plan struct {
	Default string
	Scopes  map[string]PlanScope
	Resets  map[string]time.Time // 5h reset per account
}

// PlanScope is the dispatch pick for one scope ("" for none).
type PlanScope struct {
	Account string // empty: a dispatch now is refused
	Why     string // refusal reason, when Account is empty
	Waits   []PlanWait
}

// PlanWait is an account that cannot take the work now.
type PlanWait struct {
	Name, Why, Policy string
	FreeAt            time.Time // zero when unknown
}

// ReadPlan decodes the crow-accounts plan body leniently.
func ReadPlan(m map[string]any) Plan {
	p := Plan{Default: str(m, "default"), Scopes: map[string]PlanScope{}, Resets: map[string]time.Time{}}
	scopes, _ := m["scopes"].(map[string]any)
	for name, v := range scopes {
		sm, _ := v.(map[string]any)
		ps := PlanScope{Account: str(sm, "account"), Why: str(sm, "why")}
		for _, w := range rows(sm, "waits") {
			ps.Waits = append(ps.Waits, PlanWait{Name: str(w, "name"), Why: str(w, "why"), Policy: str(w, "policy"), FreeAt: when(str(w, "free_at"))})
		}
		p.Scopes[name] = ps
	}
	resets, _ := m["resets"].(map[string]any)
	for name, v := range resets {
		rm, _ := v.(map[string]any)
		if t := when(str(rm, "5h")); !t.IsZero() {
			p.Resets[name] = t
		}
	}
	return p
}

func when(s string) time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}
	}
	return t
}

// Expect is the account and expected start of one queued entry. Start is zero when
// unknown; Note says when in words ("now", "after <title>", "03:30 reset") or why not.
type Expect struct {
	Account string
	Start   time.Time
	Note    string
}

// slot is one of the maxRuns run slots: free from free (zero: when an unknown run ends).
type slot struct {
	free  time.Time
	after string // title of the run that holds it
}

// Forecast gives each queued mission its account and expected start, replaying the tick:
// admission in queue order (started-now first), at most maxRuns running missions, one
// refused dispatch holds every mission after it. A running mission frees its slot at its
// start plus its time budget; without a budget the end is unknown. scopeOf maps a
// project to its registry scope.
func Forecast(now time.Time, maxRuns int, ms []contract.Mission, plan Plan, scopeOf func(string) string) map[string]Expect {
	out := map[string]Expect{}
	var slots []slot
	running := 0
	for _, m := range ms {
		if m.State != "running" || m.Linked {
			continue
		}
		running++
		s := slot{after: m.Goal}
		if r := lastRun(m); r != nil && m.Budget.TimeMin > 0 {
			if t := when(r.Started); !t.IsZero() {
				s.free = t.Add(time.Duration(m.Budget.TimeMin) * time.Minute)
			}
		}
		slots = append(slots, s)
	}
	for range max(maxRuns-running, 0) {
		slots = append(slots, slot{free: now})
	}
	if running > maxRuns { // over cap (started now): the extra runs free no slot of their own
		sortSlots(slots)
		slots = slots[running-maxRuns:]
	}
	queued := slices.DeleteFunc(slices.Clone(ms), func(m contract.Mission) bool { return m.State != "queued" && m.State != "preflight" })
	slices.SortStableFunc(queued, func(a, b contract.Mission) int {
		if a.OverCap != b.OverCap {
			if a.OverCap {
				return -1
			}
			return 1
		}
		return contract.QueueCompare(a, b)
	})
	// gate: no queued mission starts before the one ahead of it (zero after an unknown start).
	gate, gateAfter := now, ""
	for _, m := range queued {
		scope := m.Scope
		if scopeOf != nil {
			if s := scopeOf(m.Project); s != "" {
				scope = s
			}
		}
		e := pick(plan, scope)
		if m.State == "preflight" {
			e.Start, e.Note = time.Time{}, "in preflight"
			out[m.ID] = e
			continue
		}
		start, after := now, ""
		if !m.OverCap {
			sortSlots(slots)
			if len(slots) == 0 {
				e.Start, e.Note = time.Time{}, "no run slot (cap 0)"
				out[m.ID] = e
				continue
			}
			start, after = slots[0].free, slots[0].after
			if gate.IsZero() || (!start.IsZero() && gate.After(start)) {
				start, after = gate, gateAfter
			}
		}
		reset := e.Start // the account's reset when no account takes work now
		switch {
		case e.Account == "": // no account and no known reset: the tick holds it
			start = time.Time{}
			if m.Held != "" {
				e.Note = "held: " + m.Held
			}
		case m.OverCap && reset.IsZero():
			e.Note = "started now"
		case reset.IsZero():
			e.Note = startNote(now, start, after)
		case start.IsZero():
			e.Note = "after " + after + ", " + e.Note
		case reset.After(start):
			start = reset
		default:
			e.Note = startNote(now, start, after)
		}
		e.Start = start
		out[m.ID] = e
		if !m.OverCap {
			end := time.Time{}
			if !start.IsZero() && m.Budget.TimeMin > 0 {
				end = start.Add(time.Duration(m.Budget.TimeMin) * time.Minute)
			}
			slots[0] = slot{free: end, after: m.Goal}
			gate, gateAfter = start, m.Goal
		}
	}
	return out
}

// pick is the account of scope with, when no account takes work now, the allowed
// account that frees first as Start and its reset as Note.
func pick(plan Plan, scope string) Expect {
	ps, ok := plan.Scopes[scope]
	if !ok {
		ps = plan.Scopes[""]
	}
	if ps.Account != "" {
		return Expect{Account: ps.Account}
	}
	var best *PlanWait
	for i, w := range ps.Waits {
		if w.Policy != "use" || w.FreeAt.IsZero() {
			continue
		}
		if best == nil || w.FreeAt.Before(best.FreeAt) {
			best = &ps.Waits[i]
		}
	}
	if best == nil {
		why := ps.Why
		if why == "" {
			why = "no account data"
		}
		return Expect{Note: why}
	}
	return Expect{Account: best.Name, Start: best.FreeAt, Note: best.FreeAt.Local().Format("15:04") + " reset"}
}

// startNote is a start in words.
func startNote(now, start time.Time, after string) string {
	switch {
	case start.IsZero():
		return "after " + after
	case !start.After(now.Add(time.Minute)):
		return "now"
	case after != "":
		return "after " + after + " (~" + start.Local().Format("15:04") + ")"
	}
	return start.Local().Format("15:04")
}

// sortSlots puts free slots first, then known ends by time, then unknown ends.
func sortSlots(s []slot) {
	slices.SortStableFunc(s, func(a, b slot) int {
		switch {
		case a.free.IsZero() && b.free.IsZero():
			return 0
		case a.free.IsZero():
			return 1
		case b.free.IsZero():
			return -1
		}
		return a.free.Compare(b.free)
	})
}

func lastRun(m contract.Mission) *contract.Run {
	if len(m.Runs) == 0 {
		return nil
	}
	return &m.Runs[len(m.Runs)-1]
}

// Launch is a launch entry of the queue (crow-children enqueue, item_413).
type Launch struct {
	ID, Kind, Project, Account, Why, QueuedAt string
	Task                                      string // what the queued command starts: its --task, item or label
	Failed                                    bool   // it failed for good (item_555): Cause says why, Retry queues it again
	Cause                                     string
}

// LaunchExpect is the expected start of a queued launch: the 5h reset of its account when
// the window is past the admission cap, else when one of its live children ends.
func LaunchExpect(now time.Time, l Launch, plan Plan) Expect {
	e := Expect{Account: l.Account}
	who, _, leaves := strings.Cut(l.Why, " to leave ")
	switch {
	case l.Failed:
		e.Note = l.Cause
	case leaves && strings.HasPrefix(who, "waits for "):
		e.Note = who + " to finish: it works in the same folder"
	case strings.Contains(l.Why, "5h window"):
		if t, ok := plan.Resets[l.Account]; ok && t.After(now) {
			e.Start, e.Note = t, t.Local().Format("15:04")+" reset"
			return e
		}
		e.Note = "waiting for quota on " + l.Account + ": starts when its 5h use drops"
	case strings.Contains(l.Why, "run slots busy"):
		e.Note = "waiting for a run slot on " + l.Account + ": starts when a run there ends"
	case strings.Contains(l.Why, "already works in"):
		e.Note = "waiting for its folder: starts when the session or run working there closes"
	default:
		e.Note = l.Why
	}
	if e.Account == "" && e.Note == "" {
		e.Note = "unknown"
	}
	return e
}

// withExpect copies e into q.
func withExpect(q contract.OpsQueued, e Expect) contract.OpsQueued {
	q.Account, q.Reason = e.Account, e.Note
	if !e.Start.IsZero() {
		q.ExpectedStart = e.Start.Format(time.RFC3339)
	}
	return q
}

// ScopeOf maps a registry project (name or short name) to its scope.
func ScopeOf(projects map[string]any) func(string) string {
	by := map[string]string{}
	for _, p := range rows(projects, "projects") {
		for _, n := range []string{str(p, "name"), str(p, "short")} {
			if n != "" {
				by[n] = str(p, "scope")
			}
		}
	}
	return func(name string) string { return by[name] }
}

func launchTitle(l Launch) string {
	if t, _, _ := strings.Cut(strings.TrimSpace(l.Task), "\n"); t != "" {
		return t
	}
	if l.Kind != "" {
		return l.Kind + " launch"
	}
	return "launch"
}

// Candidate is work not queued yet (item_453, item_443). Head puts it first in the queue,
// OverCap starts it past the cap, NotBefore holds it until then, Account names its account.
type Candidate struct {
	Project   string
	Account   string
	TimeMin   int
	Head      bool
	OverCap   bool
	NotBefore time.Time
}

// Preview is the account and expected start the candidate would get, last in the queue by
// default. Nothing is queued.
func Preview(in Input, cand Candidate) Expect {
	const id = "preview"
	m := contract.Mission{ID: id, Project: cand.Project, State: "queued", OverCap: cand.OverCap, Goal: "this work",
		Created: "9999", Budget: contract.Budget{TimeMin: cand.TimeMin}}
	if cand.Head {
		first := math.MinInt
		m.Position = &first
	}
	plan, scopeOf := in.Plan, ScopeOf(in.Projects)
	if cand.Account != "" { // a scope of its own: the other queued work keeps its picks
		own := plan.only(cand.Account, scopeOf(cand.Project))
		plan.Scopes = maps.Clone(plan.Scopes)
		if plan.Scopes == nil {
			plan.Scopes = map[string]PlanScope{}
		}
		plan.Scopes[id] = own
		m.Project = id
		scopeOf = func(p string) string {
			if p == id {
				return id
			}
			return ScopeOf(in.Projects)(p)
		}
	}
	e := Forecast(in.Now, in.MaxRuns, append(slices.Clone(in.Missions), m), plan, scopeOf)[id]
	// Held until later: the wait of today says nothing past that time, except a known later one.
	if cand.NotBefore.After(in.Now) && !e.Start.After(cand.NotBefore) {
		e.Start, e.Note = cand.NotBefore, cand.NotBefore.Local().Format("15:04")
	}
	return e
}

// only is the pick of a scope when the owner names the account.
func (p Plan) only(account, scope string) PlanScope {
	ps, ok := p.Scopes[scope]
	if !ok {
		ps = p.Scopes[""]
	}
	for _, w := range ps.Waits {
		if w.Name == account {
			w.Policy = "use" // the owner's pick overrides the policy
			return PlanScope{Why: account + ": " + w.Why, Waits: []PlanWait{w}}
		}
	}
	return PlanScope{Account: account}
}
