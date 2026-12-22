package api

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"crow-core/contract"
)

// subMax is the longest sub line of a run row, in runes.
const subMax = 140

// runNotes caches the ledger records by run id, reread when the ledger file changes.
type runNotes struct {
	mu   sync.Mutex
	size int64
	mod  time.Time
	recs map[string]ledgerRecord
}

func first(v ...string) string {
	for _, x := range v {
		if x != "" {
			return x
		}
	}
	return ""
}

// readPrompt is the text of a prompt copy, empty when the file is gone.
func readPrompt(path string) string {
	if path == "" {
		return ""
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

// firstLine is the first non-empty line of text, cut to subMax runes.
func firstLine(text string) string {
	for _, l := range strings.Split(text, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			r := []rune(l)
			if len(r) > subMax {
				return string(r[:subMax-1]) + "…"
			}
			return l
		}
	}
	return ""
}

// ledger returns the merged ledger records by run id.
func (n *runNotes) ledger(stateDir string) map[string]ledgerRecord {
	n.mu.Lock()
	defer n.mu.Unlock()
	path := filepath.Join(stateDir, RunsLedger)
	st, err := os.Stat(path)
	if err != nil {
		return nil
	}
	if n.recs != nil && st.Size() == n.size && st.ModTime().Equal(n.mod) {
		return n.recs
	}
	f, err := os.Open(path)
	if err != nil {
		return n.recs
	}
	defer f.Close()
	recs := map[string]ledgerRecord{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		var x ledgerRecord
		if json.Unmarshal(sc.Bytes(), &x) != nil || x.RunID == "" {
			continue
		}
		if cur, ok := recs[x.RunID]; ok {
			cur.merge(x)
			x = cur
		}
		recs[x.RunID] = x
	}
	n.size, n.mod, n.recs = st.Size(), st.ModTime(), recs
	return recs
}

// missionByID is the store mission with the id, nil when none. It locks mu.
func (s *Server) missionByID(id string) *contract.Mission {
	if id == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.syncStore() != nil {
		return nil
	}
	for _, m := range s.storeMissions() {
		if m.ID == id {
			return &m
		}
	}
	return nil
}

// withSubs sets Sub on the run items and on a mission's attempts the feed lists: the end state
// of the run's mission, else the first line of its prompt (item_452).
func (s *Server) withSubs(items []contract.WorkItem, missions []contract.Mission) {
	var recs map[string]ledgerRecord
	sub := func(mission, run string) string {
		for _, m := range missions {
			if m.ID == mission && m.EndState != "" {
				return firstLine(m.EndState)
			}
		}
		if s.o.StateDir == "" {
			return ""
		}
		if recs == nil {
			recs = s.notes.ledger(s.o.StateDir)
		}
		if x, ok := recs[run]; ok {
			return firstLine(readPrompt(x.PromptCopy))
		}
		return ""
	}
	for i := range items {
		it := &items[i]
		if it.Kind == contract.WorkRun {
			it.Sub = sub(it.Mission, it.Source.Ref)
			continue
		}
		for j := range it.Attempts {
			if a := &it.Attempts[j]; a.State != "" {
				a.Sub = sub(it.Mission, a.Run)
			}
		}
	}
}
