package api

import (
	"bytes"
	"context"
	"crow-core/internal/land"
	"errors"
	"maps"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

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
	var dead map[string]bool
	in.Dispatch, dead = dropDead(in.Dispatch, s.o.Alive)
	in.Asking, in.Parent, in.Signals = s.openAsks(), procParent, s.runSignals()
	if in.Questions, err = s.o.Env.RunQuestions(); err != nil {
		stale = append(stale, "asks: "+err.Error())
	}
	in.RoundsCap = s.roundsCap
	if s.lands != nil && in.Projects != nil && in.Dispatch != nil {
		projects, runs := LandProjects(in.Projects), land.FinishedRows(in.Dispatch)
		var err error
		if in.AutoLand, err = s.lands.st.AutoRuns(projects, runs); err != nil {
			stale = append(stale, "automatic landings: "+err.Error())
		}
		if in.LandRows, err = s.lands.st.Rows(projects, runs); err != nil {
			stale = append(stale, "land stage: "+err.Error())
		}
	}
	items := s.closed.track(work.Build(in), in.Now, in.Dispatch != nil && !slices.ContainsFunc(stale, func(e string) bool { return strings.HasPrefix(e, "dispatch:") }), dead)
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

// dropDead returns the dispatch section without the sessions whose process is gone, and their
// feed ids. A slow or failed scan would list them as working until its next good read (item_489).
func dropDead(dispatch map[string]any, alive func(int) bool) (map[string]any, map[string]bool) {
	agents, _ := dispatch["agents"].([]any)
	if alive == nil || len(agents) == 0 {
		return dispatch, nil
	}
	dead := map[string]bool{}
	kept := make([]any, 0, len(agents))
	for _, r := range agents {
		a, _ := r.(map[string]any)
		if pid, ok := a["pid"].(float64); ok && pid > 0 && str(a, "kind") == "session" && !alive(int(pid)) {
			dead["session:"+strconv.Itoa(int(pid))] = true
			continue
		}
		kept = append(kept, r)
	}
	if len(dead) == 0 {
		return dispatch, nil
	}
	out := maps.Clone(dispatch)
	out["agents"] = kept
	return out, dead
}

// PidAlive says whether pid runs; a zombie does not.
func PidAlive(pid int) bool {
	st, _, known := procStat(pid)
	return known && !strings.HasPrefix(st, "Z")
}

// procParent is a process's parent pid (0 when gone or unreadable).
func procParent(pid int) int {
	_, parent, _ := procStat(pid)
	return parent
}

// procStat reads a process's state and parent pid from /proc, else from ps (macOS has no /proc).
// known is false when pid is gone.
func procStat(pid int) (state string, parent int, known bool) {
	b, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	if err != nil {
		if _, e := os.Stat("/proc/self"); e == nil {
			return "", 0, !os.IsNotExist(err)
		}
		return psStat(pid)
	}
	// The command name sits in parentheses and may hold spaces: fields start after the last ')'.
	return statFields(string(b[bytes.LastIndexByte(b, ')')+1:]))
}

// psStat is procStat through ps. A ps that cannot run says nothing about pid: it counts as known.
func psStat(pid int) (state string, parent int, known bool) {
	if pid <= 0 || errors.Is(syscall.Kill(pid, 0), syscall.ESRCH) {
		return "", 0, false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "ps", "-o", "stat=", "-o", "ppid=", "-p", strconv.Itoa(pid)).Output()
	if err != nil {
		return "", 0, !errors.Is(syscall.Kill(pid, 0), syscall.ESRCH)
	}
	return statFields(string(out))
}

func statFields(s string) (state string, parent int, known bool) {
	f := strings.Fields(s)
	if len(f) > 0 {
		state = f[0]
	}
	if len(f) > 1 {
		parent, _ = strconv.Atoi(f[1])
	}
	return state, parent, true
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
