package api

// Butler notices (item_255): the butler records the runs and missions it starts; core
// follows them in the work feed and, when one ends or waits on the owner, posts one
// notice turn into the conversation that started it. Changes seen within the batch
// window go out as one turn.

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"crow-core/contract"
	"crow-core/internal/butler"
)

const (
	watchEvery  = 10 * time.Second // feed poll
	watchBatch  = 20 * time.Second // changes seen within this go out together
	watchExpire = 12 * time.Hour   // a watched id the feed never showed is dropped after this
)

type pending struct {
	first   time.Time
	notices map[string]butler.Notice
}

type watcher struct {
	mu      sync.Mutex
	pending map[string]*pending // by conversation
	// feed returns the work feed and the finished runs by id; nil reads the server's.
	feed func() ([]contract.WorkItem, map[string]map[string]any, error)
}

// WatchButler follows the butler's watched work until ctx ends.
func (s *Server) WatchButler(ctx context.Context) {
	if s.o.Butler == nil {
		return
	}
	t := time.NewTicker(watchEvery)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.watchOnce()
		}
	}
}

// watchOnce compares the watched work with the feed and posts the batches that are due.
func (s *Server) watchOnce() {
	now := s.o.Now()
	all := s.o.Butler.Watching()
	s.watch.mu.Lock()
	defer s.watch.mu.Unlock()
	if s.watch.pending == nil {
		s.watch.pending = map[string]*pending{}
	}
	if len(all) == 0 && len(s.watch.pending) == 0 {
		return
	}
	var items []contract.WorkItem
	var runs map[string]map[string]any
	if len(all) > 0 {
		feed := s.watch.feed
		if feed == nil {
			feed = s.watchFeed
		}
		var err error
		if items, runs, err = feed(); err != nil {
			return
		}
	}
	for conv, ws := range all {
		seen := map[string]string{}
		var gone []string
		p := s.watch.pending[conv]
		for id, w := range ws {
			if p != nil {
				if _, ok := p.notices[id]; ok {
					continue
				}
			}
			it := findWork(items, id)
			st := ""
			switch {
			case it != nil:
				st = it.State
			case w.State != "" && strings.HasPrefix(id, contract.WorkMission+":"):
				st = "done" // a linked mission the feed let go of has ended
			case w.State != "":
				gone = append(gone, id) // seen once, then out of the feed: nothing left to say
				continue
			default:
				if added, err := time.Parse(time.RFC3339, w.Added); err == nil && now.Sub(added) > watchExpire {
					gone = append(gone, id)
				}
				continue
			}
			if st == w.State {
				continue
			}
			if st != "done" && st != "failed" && st != "needs" {
				seen[id] = st
				continue
			}
			if p == nil {
				p = &pending{first: now, notices: map[string]butler.Notice{}}
				s.watch.pending[conv] = p
			}
			p.notices[id] = notice(id, st, it, runs)
		}
		if len(seen) > 0 || len(gone) > 0 {
			_ = s.o.Butler.Update(conv, seen, gone, nil)
		}
	}
	for conv, p := range s.watch.pending {
		if now.Sub(p.first) < watchBatch {
			continue
		}
		ns := make([]butler.Notice, 0, len(p.notices))
		for _, n := range p.notices {
			ns = append(ns, n)
		}
		sortNotices(ns)
		delete(s.watch.pending, conv)
		_ = s.o.Butler.Update(conv, nil, nil, ns)
	}
}

func (s *Server) watchFeed() ([]contract.WorkItem, map[string]map[string]any, error) {
	sec, err := s.work()
	if err != nil {
		return nil, nil, err
	}
	items, _ := sec.Data.([]contract.WorkItem)
	return items, s.finishedRuns(), nil
}

// findWork returns the feed item of a watched id: an exact feed id, or a run id prefix.
func findWork(items []contract.WorkItem, id string) *contract.WorkItem {
	for i := range items {
		if items[i].ID == id {
			return &items[i]
		}
	}
	for i := range items {
		if strings.HasPrefix(id, contract.WorkRun+":") && strings.HasPrefix(items[i].ID, id) {
			return &items[i]
		}
	}
	return nil
}

// finishedRuns maps the finished dispatch rows by run id.
func (s *Server) finishedRuns() map[string]map[string]any {
	out := map[string]map[string]any{}
	e := s.ext["dispatch"]
	if e == nil {
		return out
	}
	m, _ := s.readExt(e).Data.(map[string]any)
	for _, f := range rows(m, "finished") {
		if id := str(f, "run_id"); id != "" {
			out[id] = f
		}
	}
	return out
}

// notice is the line one change gives: what, where, the state and how to read more.
func notice(id, state string, it *contract.WorkItem, runs map[string]map[string]any) butler.Notice {
	n := butler.Notice{ID: id, State: state}
	kind, ref, _ := strings.Cut(id, ":")
	short := ref
	if kind == contract.WorkRun && len(short) > 8 {
		short = short[:8]
	}
	var b strings.Builder
	fmt.Fprintf(&b, "%s %s", kind, short)
	if it != nil {
		if it.Project != "" {
			fmt.Fprintf(&b, " · %s", it.Project)
		}
		if it.Title != "" {
			fmt.Fprintf(&b, " · %s", oneLine(it.Title, 80))
		}
		ref = it.Source.Ref
	}
	fmt.Fprintf(&b, ": %s", map[string]string{"done": "done", "failed": "failed", "needs": "waits on you"}[state])
	if it != nil && it.Why != "" && state != "done" {
		fmt.Fprintf(&b, " (%s)", oneLine(it.Why, 120))
	}
	if kind == contract.WorkRun {
		if f := runs[ref]; f != nil {
			if c, ok := f["cost_usd"].(float64); ok {
				fmt.Fprintf(&b, ", $%.2f", c)
			}
			if cs, _ := f["commits"].([]any); len(cs) > 0 {
				fmt.Fprintf(&b, ", %d commit(s)", len(cs))
			}
		}
		if state != "needs" {
			fmt.Fprintf(&b, ". Report: `crow report %s`", short)
		}
	}
	if kind == contract.WorkMission {
		n.Chips = append(n.Chips, butler.Chip{Label: "Open mission", Href: "/missions/" + ref})
		if state == "needs" {
			n.Chips = append(n.Chips, butler.Chip{Label: "Open inbox", Href: "/inbox"})
		}
	}
	n.Text = b.String()
	return n
}

func sortNotices(ns []butler.Notice) {
	for i := 1; i < len(ns); i++ {
		for j := i; j > 0 && ns[j].ID < ns[j-1].ID; j-- {
			ns[j], ns[j-1] = ns[j-1], ns[j]
		}
	}
}

func oneLine(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}
