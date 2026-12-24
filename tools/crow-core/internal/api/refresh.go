package api

import (
	"context"
	"slices"
	"sync"
	"time"
)

// IdleAfter stops refreshing a section nobody requested for this long, so an idle phone
// costs no script runs.
const IdleAfter = 2 * time.Minute

// Source is a section read outside the store: a deck script's JSON or a systemd listing.
// Fetch runs off the request path, at most once at a time per section, when the last run
// is older than TTL and the section was requested in the last IdleAfter.
type Source struct {
	Name  string
	Fetch Fetch
	TTL   time.Duration
	// Watch lists files or directories whose change makes the section due at once while
	// a stream client listens (item_378).
	Watch []string
	// Gap is the shortest time between two runs a moved Watch path starts. A session at work
	// moves its files all the time (item_375).
	Gap time.Duration
}

// ext holds one source's last good body and the state of its refresh.
type ext struct {
	src     Source
	mu      sync.Mutex
	running bool
	done    chan struct{} // closed when the running refresh ends
	ran     time.Time     // end of the last run, good or bad; zero before the first
	good    time.Time     // end of the last run that succeeded
	took    time.Duration // how long the last run took
	asked   time.Time     // last request
	have    bool          // one run succeeded
	data    any
	hash    string
	updated string // when data last changed, RFC 3339
	err     string // last run's error, empty when it succeeded
	watched string // signature of the Watch paths at the last stream pass
	dirty   bool   // a watched path moved: the next kick ignores TTL
	sig     string // signature of the Watch paths when the last run started
}

// read marks the section requested, starts a refresh when one is due and returns the
// last good body at once. It never waits for a script.
func (s *Server) readExt(e *ext) Section {
	s.asked.Store(s.o.Now().UnixNano())
	sec := s.extSection(e, true)
	if e.src.Name == "dispatch" {
		return dedupeAgents(s.withPrompts(sec))
	}
	return sec
}

// extSection returns the last good body. ask marks the section requested and starts a
// due refresh; without it the read changes nothing.
func (s *Server) extSection(e *ext, ask bool) Section {
	now := s.o.Now()
	e.mu.Lock()
	defer e.mu.Unlock()
	if ask {
		e.asked = now
		s.kick(e, now)
	}
	sec := Section{Section: e.src.Name, Data: e.data, Error: e.err}
	if !e.have {
		sec.Data, sec.Stale = []any{}, true
		if sec.Error == "" {
			sec.Error = "not loaded yet"
		}
		sec.Version = hash([]any{"empty", sec.Error})
		return sec
	}
	u := e.updated
	sec.UpdatedAt = &u
	sec.Version = e.hash
	if e.err != "" {
		sec.Stale = true
		sec.Version = hash([]any{e.hash, e.err})
	}
	return sec
}

// kick starts a run when the section is due. The caller holds e.mu.
func (s *Server) kick(e *ext, now time.Time) {
	if e.running || now.Sub(e.asked) >= IdleAfter {
		return
	}
	wait := s.ttl(e)
	if e.dirty {
		wait = min(wait, e.src.Gap)
	}
	if !e.ran.IsZero() && now.Sub(e.ran) < wait {
		return
	}
	e.dirty = false
	e.begin()
	go s.run(e)
}

// begin marks a refresh running. The caller holds e.mu.
func (e *ext) begin() {
	e.running, e.done = true, make(chan struct{})
	if len(e.src.Watch) > 0 {
		e.sig = WatchSig(e.src.Watch)
	}
}

// slowTTL is the shortest TTL that stretches on battery. Runs and sessions stay under it.
const slowTTL = time.Minute

// ttl is the refresh period now: twice as long on battery for the slow sections.
func (s *Server) ttl(e *ext) time.Duration {
	if e.src.TTL >= slowTTL && s.o.OnBattery != nil && s.o.OnBattery() {
		return 2 * e.src.TTL
	}
	return e.src.TTL
}

// moved says a watched path changed since the last run started. The caller holds e.mu.
func (e *ext) moved() bool { return len(e.src.Watch) > 0 && WatchSig(e.src.Watch) != e.sig }

// failWait is the shortest wait before core retries a failed source whose files stand still.
const failWait = time.Minute

// RecentAge is how old a section core reads for itself may be. One tick then shares one run.
const RecentAge = 25 * time.Second

// recent is live for core's own passes: a run younger than RecentAge serves, good or failed, while
// its watched files stand still. An owner action checks its target with live.
func (s *Server) recent(name string) (map[string]any, error) {
	e := s.ext[name]
	if e == nil {
		return s.live(name)
	}
	e.mu.Lock()
	fresh := !e.ran.IsZero() && s.o.Now().Sub(e.ran) < RecentAge && !e.moved()
	e.mu.Unlock()
	if !fresh {
		return s.live(name)
	}
	return s.body(e)
}

// Busy says the last dispatch read shows work in progress, or shows nothing usable.
func (s *Server) Busy() bool {
	e := s.ext["dispatch"]
	if e == nil {
		return true
	}
	m, err := s.body(e)
	if err != nil {
		return true
	}
	return slices.ContainsFunc(rows(m, "agents"), func(a map[string]any) bool {
		st := str(a, "state")
		return st != "idle" && st != "done"
	})
}

// Active says a client read a section in the last IdleAfter. An open stream reads all the time.
func (s *Server) Active() bool {
	at := s.asked.Load()
	return at != 0 && s.o.Now().Sub(time.Unix(0, at)) < IdleAfter
}

// run fetches once and stores the result. A failure keeps the last good body; its error goes to the
// core log when it changes, never to the owner.
func (s *Server) run(e *ext) {
	var data any
	var err error
	from := s.o.Now()
	if e.src.Fetch == nil {
		data = []any{}
	} else {
		data, err = e.src.Fetch()
	}
	now := s.o.Now()
	e.mu.Lock()
	defer e.mu.Unlock()
	e.running, e.ran, e.took = false, now, now.Sub(from)
	close(e.done)
	if err != nil {
		if s.o.Logf != nil && err.Error() != e.err {
			s.o.Logf("section %s: refresh failed: %v", e.src.Name, err)
		}
		e.err = err.Error()
		return
	}
	h := hash(data)
	if !e.have || h != e.hash {
		e.data, e.hash, e.updated = data, h, now.UTC().Format(time.RFC3339)
		select {
		case s.fresh <- struct{}{}:
		default:
		}
	}
	e.have, e.good, e.err = true, now, ""
}

// Refresh runs one section's fetch now and waits for it, whatever its TTL. When one is already
// running it waits for that one and starts no second.
func (s *Server) Refresh(name string) {
	e := s.ext[name]
	if e == nil {
		return
	}
	e.mu.Lock()
	if e.running {
		done := e.done
		e.mu.Unlock()
		<-done
		return
	}
	e.begin()
	e.mu.Unlock()
	s.run(e)
}

// tick starts every due refresh. Sections of off bricks never run their script.
func (s *Server) tick() {
	now := s.o.Now()
	mods := s.mods()
	for _, name := range s.order {
		e := s.ext[name]
		if e == nil || mods.sectionOff(name) {
			continue
		}
		e.mu.Lock()
		s.kick(e, now)
		e.mu.Unlock()
	}
}

// Run keeps requested sections fresh in the background until ctx ends.
func (s *Server) Run(ctx context.Context) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.tick()
		}
	}
}
