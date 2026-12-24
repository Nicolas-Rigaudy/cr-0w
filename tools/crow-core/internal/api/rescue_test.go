package api

import (
	"encoding/json"
	"errors"
	"slices"
	"testing"
)

func TestRescue(t *testing.T) {
	s, calls, log := liveServer(t, func(c scriptCall) ([]byte, error) {
		if slices.Contains(c.Args, "--dry-run") {
			return []byte(`{"ok":true,"source":"main","target":"spare","left":[],"sessions":[{"id":"c1","cwd":"/src/demo","why":"cut off","prompt":"go","open":false}]}`), nil
		}
		return []byte(`{"ok":false,"code":2,"message":"moved 1 of 2 sessions from main to spare; c2: gone"}`), errors.New("exit status 1")
	})
	w := do(t, s, call{path: "/api/rescue/main"})
	var p RescuePreview
	if err := json.Unmarshal(w.Body.Bytes(), &p); w.Code != 200 || err != nil || p.Target != "spare" || len(p.Sessions) != 1 || p.Sessions[0].ID != "c1" {
		t.Fatalf("preview %d %s", w.Code, w.Body)
	}
	if !slices.Equal((*calls)[0].Args, []string{"rescue", "main", "--dry-run", "--json"}) || len(logLines(t, log)) != 0 {
		t.Errorf("preview call %+v", *calls)
	}
	*calls = nil
	if w := do(t, s, post("/api/rescue/main", `{"to":"spare","sessions":["c1","c2"]}`)); w.Code != 502 {
		t.Errorf("a partial rescue replies %d %s", w.Code, w.Body)
	}
	want := []string{"rescue", "main", "--to", "spare", "--only", "c1,c2", "--picked", "--json"}
	if len(*calls) != 1 || !slices.Equal((*calls)[0].Args, want) || !slices.Equal((*calls)[0].Env, []string{"CROW_TERMINAL=headless"}) {
		t.Errorf("calls %+v", *calls)
	}
	if l := logLines(t, log); len(l) != 1 || l[0].Action != "rescue" || l[0].OK || l[0].Message != "moved 1 of 2 sessions from main to spare; c2: gone" {
		t.Errorf("log %+v", l)
	}
	*calls = nil
	for _, b := range []string{`{"to":"spare"}`, `{"sessions":["c1"]}`, `{"to":"spare","sessions":["--here"]}`, `{"to":"locked","sessions":["c1"]}`} {
		if w := do(t, s, post("/api/rescue/main", b)); w.Code != 400 {
			t.Errorf("%s: %d", b, w.Code)
		}
	}
	if w := do(t, s, call{path: "/api/rescue/nobody"}); w.Code != 400 || len(*calls) != 0 {
		t.Errorf("unknown account %d, calls %+v", w.Code, *calls)
	}
}
