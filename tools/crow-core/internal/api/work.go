package api

import (
	"bytes"
	"crow-core/internal/land"
	"os"
	"slices"
	"strconv"
	"strings"

	"crow-core/contract"
	"crow-core/internal/work"
)

// WorkSection is the work feed (item_202): built on read from the sections it joins, so
// it runs no script of its own and is as fresh as they are.
const WorkSection = "work"

// workInputs are the sections the feed reads besides the store.
var workInputs = []string{"projects", "dispatch", "sessions", "mrs"}

func (s *Server) work() (Section, error) {
	in := work.Input{Now: s.o.Now()}
	var stale []string
	var updated *string
	for _, name := range workInputs {
		e := s.ext[name]
		if e == nil {
			continue
		}
		sec := s.readExt(e)
		if sec.Stale {
			stale = append(stale, name+": "+sec.Error)
		}
		if sec.UpdatedAt != nil && (updated == nil || *sec.UpdatedAt > *updated) {
			updated = sec.UpdatedAt
		}
		m, _ := sec.Data.(map[string]any)
		switch name {
		case "projects":
			in.Projects = m
		case "dispatch":
			in.Dispatch = m
			s.linked.note(m)
		case "sessions":
			in.Sessions = m
		case "mrs":
			in.MRs = m
		}
	}
	s.mu.Lock()
	err := s.syncStore()
	if err == nil {
		in.Missions = slices.Clone(s.storeMissions())
		in.Inbox = slices.Clone(s.storeInbox())
		if s.store.updated != nil && (updated == nil || *s.store.updated > *updated) {
			updated = s.store.updated
		}
	}
	s.mu.Unlock()
	if err != nil {
		return Section{}, err
	}
	in.Asking, in.Parent, in.Signals = s.openAsks(), procParent, s.runSignals()
	in.RoundsCap = s.roundsCap
	if s.lands != nil && in.Projects != nil && in.Dispatch != nil {
		auto, err := s.lands.st.AutoRuns(LandProjects(in.Projects), land.FinishedRows(in.Dispatch))
		if err != nil {
			stale = append(stale, "automatic landings: "+err.Error())
		}
		in.AutoLand = auto
	}
	items := s.closed.track(work.Build(in), in.Now, in.Dispatch != nil && !slices.ContainsFunc(stale, func(e string) bool { return strings.HasPrefix(e, "dispatch:") }))
	work.Settle(items)
	now := land.Landing()
	markLanding(items, now)
	if s.lands != nil {
		taps, err := s.lands.st.Taps()
		if err != nil {
			stale = append(stale, "land stage: "+err.Error())
		}
		markTapped(items, taps, now)
	}
	s.withSubs(items, in.Missions)
	sec := Section{Section: WorkSection, Data: items, UpdatedAt: updated, Version: hash(items)}
	if len(stale) > 0 {
		sec.Stale, sec.Error = true, strings.Join(stale, "; ")
		sec.Version = hash([]any{sec.Version, sec.Error})
	}
	return sec, nil
}

// roundsCap is the rounds cap of a mission kind file, 0 when the kind is unknown or has none.
func (s *Server) roundsCap(kind string) int {
	if s.o.Env.Kinds == nil {
		return 0
	}
	k, err := s.o.Env.Kinds(kind)
	if err != nil || k.Caps.Rounds == nil {
		return 0
	}
	return *k.Caps.Rounds
}

// storeMissions and storeInbox read the last store sync. The caller holds mu.
func (s *Server) storeMissions() []contract.Mission {
	m, _ := s.store.data["missions"].([]contract.Mission)
	return m
}

// lockedMissions is storeMissions for a caller that does not hold mu; none when the store cannot sync.
func (s *Server) lockedMissions() []contract.Mission {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.syncStore() != nil {
		return nil
	}
	return s.storeMissions()
}

// openAsks maps the launcher pid of each session with an open crow ask to the ask's title.
func (s *Server) openAsks() map[int]string {
	asks, err := s.o.Env.ListAsks()
	if err != nil {
		return nil
	}
	out := map[int]string{}
	for _, a := range asks {
		if a.State == "open" && a.Session.Pid > 0 {
			out[a.Session.Pid] = a.Title
		}
	}
	return out
}

// procParent reads a process's parent pid from /proc (0 when gone or unreadable).
func procParent(pid int) int {
	b, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	if err != nil {
		return 0
	}
	// The command name sits in parentheses and may hold spaces: fields start after the last ')'.
	f := strings.Fields(string(b[bytes.LastIndexByte(b, ')')+1:]))
	if len(f) < 2 {
		return 0
	}
	n, _ := strconv.Atoi(f[1])
	return n
}

func (s *Server) storeInbox() []contract.InboxItem {
	r, _ := s.store.data["inbox"].([]contract.InboxItem)
	return r
}

// missionsSection is the store missions section with the feed state of each linked
// mission (item_290): its record stays running while the feed says done once its work
// has ended, and every reader (Nest, the butler) must see the feed's word.
func (s *Server) missionsSection() (Section, error) {
	s.mu.Lock()
	if err := s.syncStore(); err != nil {
		s.mu.Unlock()
		return Section{}, err
	}
	ms := slices.Clone(s.storeMissions())
	updated := s.store.updated
	s.mu.Unlock()
	ms = s.withFeed(ms)
	return Section{Section: "missions", Version: hash(ms), UpdatedAt: updated, Data: ms}, nil
}

// withFeed sets FeedState and FeedWhy on the linked missions of ms from the work feed.
// A feed that fails to build leaves them unset; a linked mission the feed no longer
// lists reads done.
func (s *Server) withFeed(ms []contract.Mission) []contract.Mission {
	if !slices.ContainsFunc(ms, func(m contract.Mission) bool { return m.Linked }) {
		return ms
	}
	sec, err := s.work()
	if err != nil {
		return ms
	}
	items, _ := sec.Data.([]contract.WorkItem)
	for i := range ms {
		if !ms[i].Linked {
			continue
		}
		// Out of the feed: done long enough ago that the feed let it go.
		ms[i].FeedState, ms[i].FeedWhy = "done", "work ended"
		for _, it := range items {
			if it.Kind == contract.WorkMission && it.Mission == ms[i].ID {
				ms[i].FeedState, ms[i].FeedWhy = it.State, it.Why
				break
			}
		}
	}
	return ms
}
