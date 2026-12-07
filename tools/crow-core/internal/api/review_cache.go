package api

// Forge cache of the review screen (item_379): crow-mrs show --forge reads diff, threads and
// history from the forge (about 3 s). Core keeps that part per MR while the MR head and its
// updated time in the mrs section stay the same, and merges the local part (findings, runs)
// from crow-mrs show --local on every open. An act that posts drops the MR's entry.

import (
	"encoding/json"
	"sort"
	"sync"
)

// forgeCache holds the forge part of each MR, keyed by its target (group/name!n).
type forgeCache struct {
	mu  sync.Mutex
	m   map[string]forgeEntry
	gen map[string]uint64 // bumped by drop: a read started before it is not stored
}

type forgeEntry struct {
	key  string // head sha and updated time from the mrs section
	body map[string]any
}

// get returns the cached forge part when its key matches, and the generation to store under.
func (c *forgeCache) get(target, key string) (map[string]any, uint64, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.m[target]
	return e.body, c.gen[target], ok && key != "" && e.key == key
}

// put stores a forge part unless the MR was dropped since gen was read.
func (c *forgeCache) put(target, key string, gen uint64, body map[string]any) {
	if key == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.gen[target] != gen {
		return
	}
	if c.m == nil {
		c.m = map[string]forgeEntry{}
	}
	c.m[target] = forgeEntry{key: key, body: body}
}

// drop forgets one MR's forge part and any read in flight for it.
func (c *forgeCache) drop(target string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.m, target)
	if c.gen == nil {
		c.gen = map[string]uint64{}
	}
	c.gen[target]++
}

// mrKey is the cache key of an MR from the mrs section: head sha and updated time, or
// empty when the section does not list it (nothing is cached then).
func (s *Server) mrKey(ref ReviewRef) string {
	e := s.ext["mrs"]
	if e == nil {
		return ""
	}
	m, _ := s.extSection(e, false).Data.(map[string]any)
	rows, _ := m["mrs"].([]any)
	for _, r := range rows {
		row, _ := r.(map[string]any)
		n, _ := row["number"].(float64)
		if row["repo"] != ref.Repo || int(n) != ref.Number {
			continue
		}
		head, _ := row["head"].(string)
		updated, _ := row["updated"].(string)
		if head == "" && updated == "" {
			return ""
		}
		return head + "|" + updated
	}
	return ""
}

// mergeShow builds the show reply as crow-mrs merge does: the local part over the forge
// part, with the owner's review end event sorted into the history. forge is not changed.
func mergeShow(forge, local map[string]any) map[string]any {
	out := make(map[string]any, len(forge)+len(local))
	for k, v := range forge {
		out[k] = v
	}
	end, _ := local["end"].(map[string]any)
	for k, v := range local {
		if k != "end" {
			out[k] = v
		}
	}
	if end != nil {
		old, _ := forge["history"].([]any)
		h := append(append(make([]any, 0, len(old)+1), old...), end)
		sort.SliceStable(h, func(i, j int) bool { return eventAt(h[i]) < eventAt(h[j]) })
		out["history"] = h
	}
	return out
}

func eventAt(e any) string {
	m, _ := e.(map[string]any)
	at, _ := m["at"].(string)
	return at
}

// scriptObject runs a read subcommand and decodes its JSON object.
func (s *Server) scriptObject(name string, args ...string) (map[string]any, error) {
	out, err := s.o.Script(nil, name, args...)
	if err != nil {
		return nil, err
	}
	var m map[string]any
	if err := json.Unmarshal(out, &m); err != nil || m == nil {
		return nil, errNoJSON(name + " " + args[0])
	}
	return m, nil
}

type errNoJSON string

func (e errNoJSON) Error() string { return string(e) + ": no JSON reply" }
