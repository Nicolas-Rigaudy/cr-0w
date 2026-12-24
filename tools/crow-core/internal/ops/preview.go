package ops

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
	"time"

	"crow-core/contract"
)

// Candidate is a crow-runs dispatch not queued yet (item_453, item_443). Now starts it past the
// soft limits, NotBefore holds it until then, Account names its account.
type Candidate struct {
	Project   string
	Account   string
	Now       bool
	NotBefore time.Time
}

// Preview is the account and expected start the candidate would get, last in the queue by default.
// It follows the admission of crow-runs dispatch: every background run counts on its account, and
// the work queued ahead goes first. Start is zero when a run of unknown end holds the slot.
// Nothing is queued.
func Preview(in Input, cand Candidate) Expect {
	r := newRoom(in)
	scopeOf := ScopeOf(in.Projects)
	names, wait := in.Plan.targets(cand.Account, scopeOf(cand.Project))
	if cand.Now {
		return r.startNow(names, wait, cand.Account != "")
	}
	for _, m := range queuedMissions(in.Missions) {
		scope := cmp.Or(scopeOf(m.Project), m.Scope)
		to, w := in.Plan.targets("", scope)
		r.take(to, w, false, m.Goal, m.Budget.TimeMin)
	}
	for _, l := range in.Ahead {
		to, w := in.Plan.targets(l.Account, scopeOf(l.Project))
		r.take(to, w, l.Account != "", launchTitle(l), 0)
	}
	e := r.take(names, wait, cand.Account != "", "", 0)
	// Held until later: the wait of today says nothing past that time, except a known later one.
	if cand.NotBefore.After(in.Now) && !e.Start.After(cand.NotBefore) {
		e.Start, e.Note = cand.NotBefore, cand.NotBefore.Local().Format("15:04")
	}
	return e
}

// queuedMissions is the missions the tick starts before new work, in its order.
func queuedMissions(ms []contract.Mission) []contract.Mission {
	out := slices.DeleteFunc(slices.Clone(ms), func(m contract.Mission) bool {
		return m.Linked || (m.State != "queued" && m.State != "preflight")
	})
	slices.SortStableFunc(out, contract.QueueCompare)
	return out
}

// targets is the accounts a dispatch can start on, best first. With none, the wait says which
// account frees first and when, or why nobody knows.
func (p Plan) targets(account, scope string) ([]string, Expect) {
	ps, ok := p.Scopes[scope]
	if !ok {
		ps = p.Scopes[""]
	}
	if account != "" { // the owner's pick overrides the policy
		for _, w := range ps.Waits {
			if w.Name != account {
				continue
			}
			if w.FreeAt.IsZero() {
				return nil, Expect{Account: account, Note: account + ": " + w.Why}
			}
			return nil, Expect{Account: account, Start: w.FreeAt, Note: resetNote(w.FreeAt)}
		}
		return []string{account}, Expect{}
	}
	if len(ps.Targets) > 0 {
		return ps.Targets, Expect{}
	}
	if ps.Account != "" {
		return []string{ps.Account}, Expect{}
	}
	return nil, pick(p, scope)
}

func resetNote(t time.Time) string { return t.Local().Format("15:04") + " reset" }

// room is the run slots of each account, filled with the runs going and the work placed so far.
type room struct {
	in   Input
	busy map[string][]slot // per account, one per run placed; free is zero when its end is unknown
}

func newRoom(in Input) *room {
	r := &room{in: in, busy: map[string][]slot{}}
	ends := map[string]time.Time{} // of the mission runs with a time budget
	runs := map[string]contract.Run{}
	titles := map[string]string{}
	for _, m := range in.Missions {
		last := lastRun(m)
		if m.State != "running" || m.Linked || last == nil {
			continue
		}
		runs[last.Run], titles[last.Run] = *last, m.Goal
		if t := when(last.Started); !t.IsZero() && m.Budget.TimeMin > 0 {
			// A run past its budget has not ended: nobody knows when it does.
			if end := t.Add(time.Duration(m.Budget.TimeMin) * time.Minute); end.After(in.Now) {
				ends[last.Run] = end
			}
		}
	}
	for _, a := range rows(in.Dispatch, "agents") {
		if str(a, "kind") != "run" {
			continue
		}
		id := str(a, "run_id")
		account := str(a, "account")
		if account == "" {
			account = runs[id].Account
		}
		r.busy[account] = append(r.busy[account], slot{free: ends[id], after: or(titles[id], str(a, "label"))})
		delete(runs, id)
	}
	for id, run := range runs { // started since the last dispatch reading
		r.busy[run.Account] = append(r.busy[run.Account], slot{free: ends[id], after: titles[id]})
	}
	return r
}

// limit is the run limits of the account and its slots for this launch.
func (r *room) limit(name string, named bool) (RunLimit, int) {
	l, ok := r.in.Plan.Limits[name]
	if !ok { // a plan without limits: the cap of the tick
		return RunLimit{Fit: -1}, r.in.MaxRuns
	}
	if named {
		return l, l.Named
	}
	return l, l.Slots
}

// passed says which limits a start now goes past on the account.
func (r *room) passed(name string, named bool) string {
	l, slots := r.limit(name, named)
	n := len(r.busy[name])
	var out []string
	if n >= slots {
		out = append(out, fmt.Sprintf("%s has %d of %d run slots busy", name, n, slots))
	}
	switch {
	case l.Window != "":
		out = append(out, l.Window)
	case l.Fit >= 0 && n >= l.Fit:
		out = append(out, name+" is short of 5h window for one more run")
	}
	return strings.Join(out, "; ")
}

// startNow is a manual Now start: it goes past the soft limits, on an account with room when there is one.
func (r *room) startNow(names []string, wait Expect, named bool) Expect {
	if len(names) == 0 {
		return wait
	}
	for _, n := range names {
		if r.passed(n, named) == "" {
			return Expect{Account: n, Start: r.in.Now, Note: "started now"}
		}
	}
	return Expect{Account: names[0], Start: r.in.Now, Note: "past a limit: " + r.passed(names[0], named)}
}

// take places one run on the account that has room first and returns its expected start. timeMin 0:
// its end is unknown.
func (r *room) take(names []string, wait Expect, named bool, title string, timeMin int) Expect {
	best := wait
	for i, n := range names {
		if e := r.first(n, named); i == 0 || (!e.Start.IsZero() && (best.Start.IsZero() || e.Start.Before(best.Start))) {
			best = e
		}
	}
	if best.Account == "" {
		return best
	}
	s := slot{after: title}
	if !best.Start.IsZero() && timeMin > 0 {
		s.free = best.Start.Add(time.Duration(timeMin) * time.Minute)
	}
	r.busy[best.Account] = append(r.busy[best.Account], s)
	return best
}

// first is when the account can take one more run.
func (r *room) first(name string, named bool) Expect {
	l, slots := r.limit(name, named)
	busy := slices.Clone(r.busy[name])
	e := Expect{Account: name, Start: r.in.Now, Note: "now"}
	if slots <= 0 {
		return Expect{Account: name, Note: "no run slot on " + name}
	}
	if over := len(busy) - slots; over >= 0 { // enough runs must end to go under the cap
		sortSlots(busy)
		s := busy[over]
		if s.free.IsZero() {
			return Expect{Account: name, Note: "when a run on " + name + " ends"}
		}
		e.Start, e.Note = s.free, startNote(r.in.Now, s.free, s.after)
	}
	if l.Window != "" || (l.Fit >= 0 && len(busy) >= l.Fit) {
		reset := r.in.Plan.Resets[name]
		if !reset.After(r.in.Now) {
			return Expect{Account: name, Note: "waiting for quota on " + name}
		}
		if reset.After(e.Start) {
			e.Start, e.Note = reset, resetNote(reset)
		}
	}
	return e
}
