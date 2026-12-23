package api

import (
	"encoding/json"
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
