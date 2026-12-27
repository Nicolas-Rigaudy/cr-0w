package api

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// GET /api/quota: the samples of the 5h window going now, per account (item_297).
func TestQuotaAPI(t *testing.T) {
	clk := &fakeClock{t: clock}
	dir := t.TempDir()
	reset := clock.Add(2 * time.Hour)
	s := New(Options{Now: clk.Now, StateDir: dir, Sources: []Source{{Name: "plan", TTL: time.Hour, Fetch: func() (any, error) {
		return map[string]any{"resets": map[string]any{
			"main":  map[string]any{"5h": reset.Format(time.RFC3339)},
			"spare": map[string]any{"5h": clock.Add(-time.Hour).Format(time.RFC3339)}, // past: no window open
		}}, nil
	}}}})
	get := func() Quota {
		t.Helper()
		w := do(t, s, call{path: "/api/quota", trusted: true})
		var q Quota
		if err := json.Unmarshal(w.Body.Bytes(), &q); w.Code != 200 || err != nil {
			t.Fatalf("%d %s", w.Code, w.Body)
		}
		return q
	}
	if q := get(); q.Accounts == nil || len(q.Accounts) != 0 {
		t.Fatalf("no file: %+v", q)
	}
	var text string
	for _, x := range []struct {
		ago  time.Duration
		a    string
		left string
	}{
		{4 * time.Hour, "main", "9"}, // the window before
		{150 * time.Minute, "main", "100"},
		{140 * time.Minute, "main", "100"},
		{130 * time.Minute, "main", "100"},
		{time.Minute, "main", "40"},
		{time.Hour, "main", "70"}, // out of order
		{30 * time.Minute, "main", "null"},
		{4 * time.Hour, "spare", "55"},
		{6 * time.Hour, "spare", "10"},
	} {
		text += fmt.Sprintf(`{"t": %d.5, "a": %q, "h5": %s, "wk": 50}`+"\n", clock.Add(-x.ago).Unix(), x.a, x.left)
	}
	if err := os.WriteFile(filepath.Join(dir, "limit-samples.jsonl"), []byte(text+`{"t": 17`), 0o600); err != nil {
		t.Fatal(err)
	}
	q := get()
	if len(q.Accounts) != 2 {
		t.Fatalf("accounts %+v", q)
	}
	left := func(a QuotaAccount) (out []float64) {
		for _, x := range a.Samples {
			out = append(out, x.Left)
		}
		return out
	}
	main, spare := q.Accounts[0], q.Accounts[1]
	if got := fmt.Sprint(left(main)); got != "[100 100 70 40]" {
		t.Errorf("main %s", got)
	}
	if main.ResetAt != reset.Format(time.RFC3339) || main.Start != reset.Add(-5*time.Hour).Format(time.RFC3339) {
		t.Errorf("main window %s to %s", main.Start, main.ResetAt)
	}
	if got := fmt.Sprint(left(spare)); got != "[55]" || spare.ResetAt != "" {
		t.Errorf("spare %s, reset %q", got, spare.ResetAt)
	}
}
