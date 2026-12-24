package api

// PromptsSection is the pending prompt of every live session, by pid (item_332), read
// from `crow-prompt json`. It costs a fraction of the dispatch script and refreshes as
// soon as a prompt or status file moves, so a new ask reaches Nest in about a second.
const PromptsSection = "prompts"

// withPrompts lays the prompts section over the dispatch agents: a session's prompt is
// the one the prompts section names, or none. A session that gains a prompt is waiting;
// one whose prompt went away is working again until the next dispatch read says more.
// The cached dispatch body is never changed: touched parts are copied.
func (s *Server) withPrompts(sec Section) Section {
	e := s.ext[PromptsSection]
	if e == nil {
		return sec
	}
	return overlay(sec, s.readExt(e))
}

// overlay puts the prompts of ps on the dispatch rows of sec.
func overlay(sec, ps Section) Section {
	if ps.Stale {
		return sec
	}
	m, _ := ps.Data.(map[string]any)
	prompts, _ := m["prompts"].(map[string]any)
	d, _ := sec.Data.(map[string]any)
	agents, _ := d["agents"].([]any)
	if prompts == nil || agents == nil {
		return sec
	}
	var out []any
	for i, x := range agents {
		a, _ := x.(map[string]any)
		if a == nil || str(a, "kind") != "session" || str(a, "provider") == "codex" {
			continue
		}
		p := prompts[str(a, "pid")]
		old, _ := a["prompt"].(map[string]any)
		np, _ := p.(map[string]any)
		if (old == nil && np == nil) || (old != nil && np != nil && old["id"] == np["id"]) {
			continue
		}
		if out == nil {
			out = append([]any(nil), agents...)
		}
		c := make(map[string]any, len(a))
		for k, v := range a {
			c[k] = v
		}
		if np != nil {
			c["prompt"], c["state"] = np, "waiting"
		} else {
			c["prompt"] = nil
			if c["state"] == "waiting" {
				c["state"] = "working"
			}
		}
		out[i] = c
	}
	if out == nil {
		return sec
	}
	nd := make(map[string]any, len(d))
	for k, v := range d {
		nd[k] = v
	}
	nd["agents"] = out
	sec.Data = nd
	sec.Version = hash([]any{sec.Version, ps.Version})
	return sec
}
