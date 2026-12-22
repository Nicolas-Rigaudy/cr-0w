package main

// Short answers for the read tools (item_504): brief, usage and children answered 20 to 24 KB,
// cut mid-row. The default is now a few fields per row under shortMax. full, part, id and offset
// reach everything else. Only the MCP answer is shorter: /api/state, which Nest reads, is unchanged.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/url"
	"sort"
	"strings"
)

const (
	shortMax    = 5 << 10 // one default answer, the counts and hint come on top
	shortClip   = 140     // runes kept of one text field
	shortSettle = 8       // finished rows kept per list: the live ones matter
)

const shortHint = "short answer: id=<row id> gives one row in full, part=<list> with full=true gives a whole list, offset pages it"

// shortFields are the fields kept per list; a list with no entry keeps every scalar.
var shortFields = map[string][]string{
	"inbox":                 {"id", "mission", "kind", "project", "ask", "file", "verbs", "blocking", "state", "created"},
	"missions":              {"id", "kind", "project", "goal", "state", "linked", "feed_state", "feed_why", "updated"},
	"runs":                  {"run", "mission", "account", "started", "ended", "cause", "exit"},
	"work":                  {"id", "kind", "project", "state", "title", "why", "since", "mission"},
	"sessions.sessions":     {"conversation_id", "project", "account", "branch", "last_event", "limit", "message", "mission", "last_prompt"},
	"dispatch.agents":       {"run_id", "session_id", "label", "project", "account", "state", "state_reason", "stalled", "stall_reason", "last_action", "started_at", "mission"},
	"dispatch.finished":     {"run_id", "label", "project", "account", "status", "stall_reason", "ended_at", "mission"},
	"dispatch.mission_runs": {"run_id", "mission", "status"},
	"projects.projects":     {"name", "path", "scope", "kind", "forge", "status"},
	"children.children":     {"id", "kind", "project", "account", "label", "task", "end_state", "state", "live", "last_event", "mission", "updated_at"},
}

// shortLists are the lists of a section worth showing by default, in order; a section with no
// entry shows all of its lists.
var shortLists = map[string][]string{"usage": {"limits"}}

var rowIDs = []string{"id", "run_id", "run", "session_id", "conversation_id", "unit", "account", "name"}

var rowTimes = []string{"updated_at", "updated", "ended_at", "ended", "last_event", "since", "started_at", "started", "created"}

// readArgs are the arguments that reach past the short answer.
func readArgs(props map[string]any) map[string]any {
	props["full"] = map[string]any{"type": "boolean", "description": "every field instead of the short answer, up to 24 KB per call"}
	props["part"] = strProp("only this key of the section's data, e.g. limits, sessions, finished")
	props["id"] = strProp("one row in full, by its id, run id, session id or name")
	props["offset"] = map[string]any{"type": "integer", "minimum": 0, "description": "first row of a full list, from next_offset"}
	return props
}

// readSection answers one /api/state section, short unless the arguments ask for more.
func readSection(c *coreClient, section string, in map[string]any) (string, error) {
	raw, err := c.getAll("/api/state/" + url.PathEscape(section))
	if err != nil {
		return "", err
	}
	full, _ := in["full"].(bool)
	off, _ := in["offset"].(float64)
	id, part := arg(in, "id"), arg(in, "part")
	if len(raw) <= shortMax && id == "" && part == "" && off == 0 {
		return string(raw), nil
	}
	var env map[string]any
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if dec.Decode(&env) != nil || env["data"] == nil {
		return cut(raw), nil
	}
	data := env["data"]
	delete(env, "data")
	delete(env, "version")
	if part != "" {
		m, _ := data.(map[string]any)
		v, ok := m[part]
		if !ok {
			return "", fmt.Errorf("%s has no part %q, it has: %s", section, part, strings.Join(keys(m), ", "))
		}
		env["part"] = part
		data = v
	}
	switch {
	case id != "":
		row := findRow(data, id)
		if row == nil {
			return "", fmt.Errorf("no row %q in %s", id, section)
		}
		env["row"] = row
		return cut(encode(env)), nil
	case full || off > 0:
		return fullAnswer(env, data, int(off)), nil
	}
	return shortAnswer(env, section, part, data), nil
}

func shortAnswer(env map[string]any, section, part string, data any) string {
	left := shortMax
	add := func(name, key string, rows []any) {
		out, counts := shortRows(rows, shortFields[key], &left)
		env[name] = out
		if len(out) < len(rows) {
			more, _ := env["rows_left_out"].(map[string]int)
			if more == nil {
				more = map[string]int{}
				env["rows_left_out"] = more
			}
			more[name] = len(rows) - len(out)
		}
		if len(counts) > 0 {
			env[name+"_by_state"] = counts
		}
	}
	key := section
	if part != "" {
		key += "." + part
	}
	switch d := data.(type) {
	case []any:
		add("rows", key, d)
	case map[string]any:
		var lists, omitted []string
		for _, k := range keys(d) {
			switch v := d[k].(type) {
			case []any:
				lists = append(lists, k)
			case map[string]any:
				s := scalars(v, nil)
				if n := len(encode(s)); len(s) > 0 && n <= left {
					left -= n
					env[k] = s
				} else {
					omitted = append(omitted, k)
				}
			default:
				env[k] = v
			}
		}
		if show, ok := shortLists[section]; ok && part == "" {
			for _, k := range lists {
				if !has(show, k) {
					omitted = append(omitted, k)
				}
			}
			lists = show
		}
		for _, k := range lists {
			if rows, ok := d[k].([]any); ok {
				add(k, key+"."+k, rows)
			}
		}
		if len(omitted) > 0 {
			env["parts_left_out"] = omitted
		}
	default:
		env["value"] = d
	}
	env["hint"] = shortHint
	return cut(encode(env))
}

// shortRows keeps the rows that need a look first, then the live ones, then the newest finished
// ones, while they fit in left. counts covers every row, shown or not.
func shortRows(rows []any, fields []string, left *int) ([]any, map[string]int) {
	type ranked struct {
		m    map[string]any
		rank int
		at   string
	}
	rs, counts := make([]ranked, 0, len(rows)), map[string]int{}
	for _, r := range rows {
		m, ok := r.(map[string]any)
		if !ok {
			m = map[string]any{"value": r}
		}
		st := rowState(m)
		if st != "" {
			counts[st]++
		}
		rs = append(rs, ranked{m, rowRank(m, st), rowTime(m)})
	}
	sort.SliceStable(rs, func(i, j int) bool {
		if rs[i].rank != rs[j].rank {
			return rs[i].rank < rs[j].rank
		}
		return rs[i].at > rs[j].at
	})
	out, settled := []any{}, 0
	for _, r := range rs {
		if r.rank == rankSettled {
			if settled++; settled > shortSettle {
				break
			}
		}
		s := scalars(r.m, fields)
		n := len(encode(s)) + 1
		if n > *left {
			break
		}
		*left -= n
		out = append(out, s)
	}
	return out, counts
}

const (
	rankLook = iota
	rankLive
	rankSettled
)

func rowRank(m map[string]any, st string) int {
	if live, ok := m["live"].(bool); ok && !live { // an old failed child is history, not a call for help
		return rankSettled
	}
	switch st {
	case "failed", "waiting", "blocked", "stalled", "limit", "needs_you", "question":
		return rankLook
	case "done", "ended", "stopped", "cancelled", "closed", "merged", "passed":
		return rankSettled
	}
	return rankLive
}

// rowState is the state the owner would read: a linked mission's is its feed_state.
func rowState(m map[string]any) string {
	if s, _ := m["feed_state"].(string); s != "" && m["linked"] == true {
		return s
	}
	for _, k := range []string{"state", "status", "cause"} {
		if s, _ := m[k].(string); s != "" {
			return s
		}
	}
	return ""
}

func rowTime(m map[string]any) string {
	for _, k := range rowTimes {
		if s, _ := m[k].(string); len(s) > 9 && s[4] == '-' {
			return s
		}
	}
	return ""
}

// scalars keeps the named fields (every scalar when none is named), clips texts and drops empties.
func scalars(m map[string]any, fields []string) map[string]any {
	out := map[string]any{}
	named := len(fields) > 0
	if !named {
		fields = keys(m)
	}
	for _, k := range fields {
		switch v := m[k].(type) {
		case nil:
		case string:
			if v != "" {
				out[k] = clipText(v)
			}
		case []any:
			if named && len(v) > 0 && len(encode(v)) <= shortClip {
				out[k] = v
			}
		case map[string]any:
		default:
			out[k] = v
		}
	}
	return out
}

func clipText(s string) string {
	r := []rune(s)
	if len(r) <= shortClip {
		return s
	}
	return string(r[:shortClip-1]) + "…"
}

// fullAnswer gives whole rows or whole parts up to mcpMax and names what is left.
func fullAnswer(env map[string]any, data any, off int) string {
	const room = mcpMax - 1<<10
	switch d := data.(type) {
	case []any:
		rows, size, i := []any{}, 0, min(off, len(d))
		for ; i < len(d); i++ {
			n := len(encode(d[i])) + 1
			if size+n > room && len(rows) > 0 {
				break
			}
			size += n
			rows = append(rows, d[i])
		}
		env["rows"], env["total"] = rows, len(d)
		if i < len(d) {
			env["next_offset"] = i
		}
	case map[string]any:
		out, size, later := map[string]any{}, 0, []string{}
		for _, k := range keys(d) {
			if n := len(encode(d[k])) + len(k) + 4; size+n <= room {
				size += n
				out[k] = d[k]
			} else {
				later = append(later, k)
			}
		}
		env["data"] = out
		if len(later) > 0 {
			env["parts_left_out"], env["hint"] = later, "ask each with part=<name> and full=true"
		}
	default:
		env["data"] = d
	}
	return cut(encode(env))
}

func findRow(data any, id string) any {
	switch d := data.(type) {
	case []any:
		for _, r := range d {
			m, _ := r.(map[string]any)
			for _, k := range rowIDs {
				if s, _ := m[k].(string); s == id {
					return r
				}
			}
		}
	case map[string]any:
		for _, k := range keys(d) {
			if l, ok := d[k].([]any); ok {
				if r := findRow(l, id); r != nil {
					return r
				}
			}
		}
	}
	return nil
}

func encode(v any) []byte {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
	return bytes.TrimRight(b.Bytes(), "\n")
}

func keys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func has(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}
