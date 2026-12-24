package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"crow-core/internal/scorecard"
)

func TestKindsEndpoint(t *testing.T) {
	s, _ := newServer(t)
	now := s.o.Now()
	calls := 0
	s.o.StateDir = t.TempDir()
	s.o.Script = func(_ []string, name string, args ...string) ([]byte, error) {
		calls++
		if name != "crow-runs" || strings.Join(args, " ") != "history" {
			t.Errorf("ran %s %v", name, args)
		}
		row := func(id, status string, ago time.Duration) map[string]any {
			return map[string]any{"run_id": id, "project": "hub", "kind": "ritual", "status": status, "started_at": now.Add(-ago).Format(time.RFC3339), "cost_usd": 1.5}
		}
		return json.Marshal(map[string]any{"runs": []any{row("a", "done", time.Hour), row("b", "failed", 2*time.Hour), row("c", "done", 9*24*time.Hour)}})
	}
	get := func(q string, code int) scorecard.Card {
		t.Helper()
		w := do(t, s, call{path: "/api/state/kinds" + q, trusted: true})
		if w.Code != code {
			t.Fatalf("%s: %d %s", q, w.Code, w.Body)
		}
		var c scorecard.Card
		if code == http.StatusOK {
			if err := json.Unmarshal(w.Body.Bytes(), &c); err != nil {
				t.Fatal(err)
			}
		}
		return c
	}
	if c := get("?project=hub&days=7", 200); len(c.Kinds) != 1 || c.Kinds[0].Count != 2 || *c.Kinds[0].SuccessRate != 0.5 {
		t.Errorf("7 days = %+v", c)
	}
	if c := get("?project=hub&days=10", 200); c.Kinds[0].Count != 3 {
		t.Errorf("10 days = %+v", c)
	}
	if c := get("?project=none", 200); c.Kinds == nil || len(c.Kinds) != 0 {
		t.Errorf("unknown project = %+v", c)
	}
	if c := get("?week=2020-W10", 200); c.Week != "2020-W10" || len(c.Kinds) != 0 {
		t.Errorf("week = %+v", c)
	}
	for _, q := range []string{"?days=0", "?days=31", "?days=x", "?week=2026-60", "?week=2026-W10&days=7"} {
		get(q, 400)
	}
	if calls != 1 {
		t.Errorf("history ran %d times within a minute", calls)
	}
}
