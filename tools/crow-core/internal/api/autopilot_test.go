package api

import (
	"encoding/json"
	"testing"
	"time"

	"crow-core/internal/autopilot"
)

func TestAutopilotRoutes(t *testing.T) {
	s, _ := newServer(t)
	s.o.Home = t.TempDir()
	var v AutopilotView
	get := func() {
		w := do(t, s, call{path: "/api/autopilot"})
		if w.Code != 200 {
			t.Fatalf("GET: %d %s", w.Code, w.Body)
		}
		v = AutopilotView{}
		if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
	}
	get()
	if len(v.Projects) == 0 {
		t.Fatal("no projects listed")
	}
	name := v.Projects[0].Name
	for _, p := range v.Projects {
		if p.On {
			t.Fatalf("%s is on by default", p.Name)
		}
	}
	if w := do(t, s, call{method: "POST", path: "/api/autopilot/" + name, header: writeHeader, body: `{"on":true}`}); w.Code != 200 {
		t.Fatalf("POST on: %d %s", w.Code, w.Body)
	}
	get()
	if !v.Projects[0].On {
		t.Fatalf("not on: %+v", v.Projects)
	}
	st := autopilot.NewStore(s.o.Home)
	if on, _ := st.On(); len(on) != 1 || on[0] != name {
		t.Fatalf("stored %v", on)
	}
	if w := do(t, s, call{method: "POST", path: "/api/autopilot/nope-project", header: writeHeader, body: `{"on":true}`}); w.Code != 400 {
		t.Fatalf("unknown project: %d", w.Code)
	}
	if w := do(t, s, call{method: "POST", path: "/api/autopilot/" + name, body: `{"on":false}`}); w.Code == 200 {
		t.Fatal("a POST without the write header must be refused")
	}
	do(t, s, call{method: "POST", path: "/api/autopilot/" + name, header: writeHeader, body: `{"on":false}`})
	get()
	if v.Projects[0].On {
		t.Fatal("still on after off")
	}
}

func TestAutopilotDecisionLines(t *testing.T) {
	s, _ := newServer(t)
	s.o.Home = t.TempDir()
	st := autopilot.NewStore(s.o.Home)
	_ = st.Set("x", true)
	deps := autopilot.Deps{
		Ready: func() ([]autopilot.Item, error) {
			return []autopilot.Item{{Project: "x", Ref: "item_9", Path: "/p"}}, nil
		},
		Slots: func() (int, int, error) { return 0, 2, nil },
		Dispatch: func(autopilot.Item, string, string, string) (autopilot.Result, error) {
			return autopilot.Result{RunID: "r", Account: "acct-a"}, nil
		},
		Now: time.Now,
	}
	if _, err := autopilot.Tick(st, deps); err != nil {
		t.Fatal(err)
	}
	w := do(t, s, call{path: "/api/autopilot"})
	var v AutopilotView
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil || len(v.Lines) != 1 || v.Decisions[0].Ref != "item_9" {
		t.Fatalf("view %+v err %v", v, err)
	}
}

func TestAutopilotViewShowsTheWaits(t *testing.T) { // item_527
	s, _ := newServer(t)
	s.o.Home = t.TempDir()
	st := autopilot.NewStore(s.o.Home)
	_ = st.Set("x", true)
	at := "2026-12-21T10:00:00Z"
	deps := autopilot.Deps{Now: time.Now, Slots: func() (int, int, error) { return 0, 2, nil },
		Ready: func() ([]autopilot.Item, error) {
			return []autopilot.Item{{Project: "x", Ref: "item_9", Path: "/p"}}, nil
		},
		Fit: func([]autopilot.Item) ([]autopilot.Fit, error) {
			return []autopilot.Fit{{Why: "no room", At: at}}, nil
		},
	}
	if _, err := autopilot.Tick(st, deps); err != nil {
		t.Fatal(err)
	}
	var v AutopilotView
	w := do(t, s, call{path: "/api/autopilot"})
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil || len(v.Waits.Items) != 1 || v.Waits.Items[0].At != at || v.Waits.Items[0].Why != "no room" {
		t.Fatalf("waits %+v err %v", v.Waits, err)
	}
}

func TestAccountResetsReadBothWindows(t *testing.T) { // item_527
	s, _ := newServer(t)
	if got := s.AccountResets(); len(got) != 0 {
		t.Fatal(got)
	}
	s.ext["plan"] = &ext{have: true, data: map[string]any{"resets": map[string]any{
		"a": map[string]any{"5h": "2026-12-21T10:00:00+00:00", "week": "2026-12-24T10:00:00+00:00"}, "b": map[string]any{"5h": nil}}}}
	if got := s.AccountResets(); len(got) != 2 {
		t.Fatal(got)
	}
}
