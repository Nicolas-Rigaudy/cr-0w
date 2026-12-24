package api

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"testing"

	"crow-core/internal/land"
)

// item_552: the feed shows a run that lands by itself as queued, an ask again once the project is held.
func TestAutoRunIsNoAskInTheFeed(t *testing.T) {
	f := landServer(t, false)
	st := land.NewStore(f.home)
	if err := os.MkdirAll(filepath.Dir(st.Auto), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(st.Auto, []byte(`{"since":{"demo":"2026-11-10T07:00:00Z","job":"2026-11-10T07:00:00Z"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	edit := func(section, list string, set map[string]any) {
		v, err := f.s.ext[section].src.Fetch()
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range v.(map[string]any)[list].([]any) {
			for k, x := range set {
				row.(map[string]any)[k] = x
			}
		}
		b, _ := json.Marshal(v)
		f.s.ext[section].src.Fetch = func() (any, error) {
			var out any
			return out, json.Unmarshal(b, &out)
		}
		f.s.Refresh(section)
	}
	edit("projects", "projects", map[string]any{"land": "auto", "check": []any{"make check"}})
	edit("dispatch", "finished", map[string]any{"land_auto": map[string]any{"ok": true}})
	if it := f.item(t, "c0de0001"); it.State != "queued" || it.Land == nil || !it.Land.Auto {
		t.Errorf("auto run: %+v land %+v", it, it.Land)
	}
	if it := f.item(t, "c0de0002"); it.State != "needs" || it.Land != nil {
		t.Errorf("work run: %+v", it)
	}
	if err := st.Set("demo", false); err != nil {
		t.Fatal(err)
	}
	if it := f.item(t, "c0de0001"); it.State != "needs" || it.Land == nil || it.Land.Auto {
		t.Errorf("held: %+v land %+v", it, it.Land)
	}
}

// A stop after a repair that rewrote the commits: the run asks with the cause, its Land works, and the
// repair run's own row asks nothing.
func TestStopAfterARewritingRepairInTheFeed(t *testing.T) {
	f := landServer(t, false)
	v, err := f.s.ext["dispatch"].src.Fetch()
	if err != nil {
		t.Fatal(err)
	}
	m := v.(map[string]any)
	own := m["finished"].([]any)[0].(map[string]any)
	fix := maps.Clone(own)
	fix["run_id"], fix["label"] = "c0de0009", "land-repair-item-7-abc"
	stop := land.Outcome{TS: "2026-11-10T09:00:00Z", RunID: "c0de0001", Project: "demo", Branch: "item-7", Main: "main", State: "needs", Step: land.StepCheck, Reason: "failed: pytest", Auto: true}
	delete(own, "shipping")
	own["land"] = map[string]any{"state": stop.State, "step": stop.Step, "reason": stop.Reason}
	m["finished"] = []any{fix, own}
	b, _ := json.Marshal(m)
	f.s.ext["dispatch"].src.Fetch = func() (any, error) {
		var out any
		return out, json.Unmarshal(b, &out)
	}
	f.s.Refresh("dispatch")
	if err := land.NewStore(f.home).Record(stop); err != nil {
		t.Fatal(err)
	}
	if it := f.item(t, "c0de0001"); it.State != "needs" || it.Why != "Landing stopped at the checks: failed: pytest" || it.Land == nil || it.Land.Branch != "item-7" {
		t.Errorf("run: %+v land %+v", it, it.Land)
	}
	if it := f.item(t, "c0de0009"); it.State != "done" || it.Land != nil {
		t.Errorf("repair run: %+v land %+v", it, it.Land)
	}
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 {
		t.Fatalf("tap: %d %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != gitT(t, f.wt, "rev-parse", "HEAD") {
		t.Error("the tap did not land the branch")
	}
}
