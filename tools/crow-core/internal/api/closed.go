package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"crow-core/contract"
	"crow-core/internal/work"
)

// closedSessions remembers live sessions that closed, so the work feed lists them as done
// for work.DoneFor after they leave the dispatch scan (item_376). The list survives a core
// restart through a state file; the sessions seen at the last read only live in memory.
type closedSessions struct {
	mu     sync.Mutex
	path   string // empty keeps the list in memory only
	loaded bool
	seen   map[string]contract.WorkItem // live session items at the last read
	gone   []contract.WorkItem          // closed sessions, oldest first
}

func newClosedSessions(stateDir string) *closedSessions {
	c := &closedSessions{}
	if stateDir != "" {
		c.path = filepath.Join(stateDir, "work", "closed-sessions.json")
	}
	return c
}

// track compares the live sessions of items with the last read, records the ones that left
// as closed, and returns items with the closed sessions still within work.DoneFor added.
// scanned is false when the dispatch scan is missing: nothing is closed on a gap, except the
// sessions in dead, whose process is known to be gone.
func (c *closedSessions) track(items []contract.WorkItem, now time.Time, scanned bool, dead map[string]bool) []contract.WorkItem {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.load()
	cur := map[string]contract.WorkItem{}
	for _, it := range items {
		if it.Kind == contract.WorkSession && it.Source.Section == "dispatch" {
			cur[it.ID] = it
		}
	}
	changed := false
	if scanned || len(dead) > 0 {
		stamp := now.UTC().Format(time.RFC3339)
		for id, it := range c.seen {
			if _, live := cur[id]; !live && (scanned || dead[id]) {
				delete(c.seen, id)
				it.State, it.Why, it.Since, it.WaitS = "done", "closed", stamp, nil
				it.Live = false
				c.gone = append(slices.DeleteFunc(c.gone, func(g contract.WorkItem) bool { return g.ID == id }), it)
				changed = true
			}
		}
		// A pid back in the scan is a live session again.
		n := len(c.gone)
		c.gone = slices.DeleteFunc(c.gone, func(g contract.WorkItem) bool { _, live := cur[g.ID]; return live })
		changed = changed || len(c.gone) != n
		if scanned {
			c.seen = cur
		}
	}
	n := len(c.gone)
	c.gone = slices.DeleteFunc(c.gone, func(g contract.WorkItem) bool {
		t, err := time.Parse(time.RFC3339, g.Since)
		return err != nil || now.Sub(t) > work.DoneFor
	})
	if changed || len(c.gone) != n {
		c.save()
	}
	out := slices.Clone(items)
	for _, g := range c.gone {
		if _, live := cur[g.ID]; !live {
			out = append(out, g)
		}
	}
	return out
}

func (c *closedSessions) load() {
	if c.loaded {
		return
	}
	c.loaded = true
	if c.path == "" {
		return
	}
	if b, err := os.ReadFile(c.path); err == nil {
		_ = json.Unmarshal(b, &c.gone)
	}
}

// save writes the list; a failed write keeps it in memory until the next change.
func (c *closedSessions) save() {
	if c.path == "" {
		return
	}
	b, err := json.Marshal(c.gone)
	if err != nil || os.MkdirAll(filepath.Dir(c.path), 0o755) != nil {
		return
	}
	tmp := c.path + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, c.path)
	}
}
