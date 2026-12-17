package api

// dedupeAgents keeps one dispatch agent per session (item_380). crow-runs lists
// processes, so a conversation resumed while its old process still runs shows up
// twice under two pids. readExt (the work feed, /api/state, Nest's Home), opsInput
// apply it (the run report matches by run_id); prompts are merged first so a waiting row wins.
//
// Key: run_id for runs, else session_id, else pid. Among rows sharing a key the
// one that needs the owner wins, then the newest started_at, then the first seen.
func dedupeAgents(sec Section) Section {
	d, _ := sec.Data.(map[string]any)
	agents, _ := d["agents"].([]any)
	if len(agents) < 2 {
		return sec
	}
	at := map[string]int{}
	out := make([]any, 0, len(agents))
	for _, x := range agents {
		a, _ := x.(map[string]any)
		k := agentKey(a)
		if k == "" {
			out = append(out, x)
			continue
		}
		i, seen := at[k]
		if !seen {
			at[k] = len(out)
			out = append(out, x)
			continue
		}
		if better(a, out[i].(map[string]any)) {
			out[i] = x
		}
	}
	if len(out) == len(agents) {
		return sec
	}
	nd := make(map[string]any, len(d))
	for k, v := range d {
		nd[k] = v
	}
	nd["agents"] = out
	sec.Data = nd
	sec.Version = hash([]any{sec.Version, "dedupe", len(out)})
	return sec
}

func agentKey(a map[string]any) string {
	if a == nil {
		return ""
	}
	if r := str(a, "run_id"); r != "" {
		return "run:" + r
	}
	if s := str(a, "session_id"); s != "" {
		return "session:" + s
	}
	if p := str(a, "pid"); p != "" {
		return "pid:" + p
	}
	return ""
}

// needsOwner mirrors the states Nest flags for the owner.
func needsOwner(a map[string]any) bool {
	switch str(a, "state") {
	case "waiting", "setup", "failed":
		return true
	}
	return false
}

// better reports whether a should replace the kept row b.
func better(a, b map[string]any) bool {
	if na, nb := needsOwner(a), needsOwner(b); na != nb {
		return na
	}
	return str(a, "started_at") > str(b, "started_at")
}
