package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"testing"
)

// shortCore serves a busy day: 120 children (oldest first, as the registry writes them), the
// usage section with its 170 sessions, and a work feed whose failed row comes last.
func shortCore(t *testing.T) *coreClient {
	t.Helper()
	long := strings.Repeat("a long prompt é ", 60)
	var kids, sess, work []any
	for i := range 120 {
		st := "done"
		switch i {
		case 3:
			st = "started"
		case 5:
			st = "failed"
		}
		kids = append(kids, map[string]any{"id": fmt.Sprintf("h-%03d", i), "state": st, "live": i == 3, "task": long,
			"updated_at": fmt.Sprintf("2026-12-22T%02d:%02d:00+00:00", i/60, i%60)})
	}
	for i := range 170 {
		sess = append(sess, map[string]any{"id": fmt.Sprintf("s-%03d", i), "title": long, "tokens": i})
	}
	for i := range 40 {
		work = append(work, map[string]any{"id": fmt.Sprintf("run:%d", i), "state": "working", "title": long})
	}
	work = append(work, map[string]any{"id": "run:bad", "state": "failed", "why": "tests red"})
	data := map[string]any{
		"children": map[string]any{"children": kids, "live": 1},
		"usage": map[string]any{"sessions": sess, "today": map[string]any{"cost_usd": 12.5, "by_project": sess[:3]},
			"limits": []any{map[string]any{"account": "a", "in_policy": false, "policy": "never", "remaining_week_pct": 40}}},
		"work":  work,
		"today": map[string]any{"events": []any{}},
	}
	sock := testSock(t, "core.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := strings.TrimPrefix(r.URL.Path, "/api/state/")
		_ = json.NewEncoder(w).Encode(map[string]any{"section": n, "version": "v", "updated_at": "now", "data": data[n]})
	})}
	go func() { _ = srv.Serve(l) }()
	t.Cleanup(func() { _ = srv.Close() })
	return newCoreClient(sock)
}

func readJSON(t *testing.T, c *coreClient, section string, in map[string]any) (map[string]any, int) {
	t.Helper()
	s, err := readSection(c, section, in)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(s), &m); err != nil {
		t.Fatalf("%s %v: not JSON: %v", section, in, err)
	}
	return m, len(s)
}

func TestShortAnswersStayUnder6KB(t *testing.T) {
	c := shortCore(t)
	for _, s := range []string{"children", "usage", "work", "today"} {
		if _, n := readJSON(t, c, s, nil); n > 6<<10 {
			t.Errorf("%s: %d bytes", s, n)
		}
	}
}

func TestShortPutsWhatNeedsALookFirst(t *testing.T) {
	c := shortCore(t)
	m, _ := readJSON(t, c, "work", nil)
	if first := m["rows"].([]any)[0].(map[string]any); first["id"] != "run:bad" || first["why"] != "tests red" {
		t.Fatalf("first work row %v", first)
	}
	m, _ = readJSON(t, c, "children", nil)
	rows := m["children"].([]any)
	if rows[0].(map[string]any)["id"] != "h-003" || rows[1].(map[string]any)["id"] != "h-119" {
		t.Fatalf("children order %v, %v", rows[0], rows[1])
	}
	if by := m["children_by_state"].(map[string]any); by["done"] != 118.0 || by["failed"] != 1.0 || by["started"] != 1.0 {
		t.Fatalf("counts %v", by)
	}
	if left := m["rows_left_out"].(map[string]any)["children"].(float64); int(left)+len(rows) != 120 {
		t.Fatalf("left out %v, shown %d", left, len(rows))
	}
}

func TestShortUsageKeepsThePolicyFlag(t *testing.T) {
	m, _ := readJSON(t, shortCore(t), "usage", nil)
	row := m["limits"].([]any)[0].(map[string]any)
	if v, ok := row["in_policy"]; !ok || v != false {
		t.Fatalf("limits row %v", row)
	}
	if m["today"].(map[string]any)["cost_usd"] != 12.5 || m["sessions"] != nil {
		t.Fatalf("usage %v", keys(m))
	}
	if left := fmt.Sprint(m["parts_left_out"]); left != "[sessions]" {
		t.Fatalf("parts left out %s", left)
	}
}

func TestFullDetailStaysReachable(t *testing.T) {
	c := shortCore(t)
	m, _ := readJSON(t, c, "children", map[string]any{"id": "h-050"})
	if task := m["row"].(map[string]any)["task"].(string); len(task) < 900 {
		t.Fatalf("row task cut to %d", len(task))
	}
	seen, off := 0, 0.0
	for {
		m, n := readJSON(t, c, "usage", map[string]any{"part": "sessions", "full": true, "offset": off})
		if n > mcpMax {
			t.Fatalf("page of %d bytes", n)
		}
		for _, r := range m["rows"].([]any) {
			if id := r.(map[string]any)["id"]; id != fmt.Sprintf("s-%03d", seen) {
				t.Fatalf("row %d is %v", seen, id)
			}
			seen++
		}
		next, more := m["next_offset"].(float64)
		if !more {
			break
		}
		off = next
	}
	if seen != 170 {
		t.Fatalf("paged %d sessions", seen)
	}
	if m, _ = readJSON(t, c, "usage", map[string]any{"full": true}); fmt.Sprint(m["parts_left_out"]) != "[sessions]" {
		t.Fatalf("full usage leaves out %v", m["parts_left_out"])
	}
	for _, in := range []map[string]any{{"id": "ghost"}, {"part": "ghost"}} {
		if _, err := readSection(c, "usage", in); err == nil {
			t.Fatalf("%v: no error", in)
		}
	}
}
