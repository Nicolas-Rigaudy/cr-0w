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
		Dispatch: func(_, _, _, _, _ string) (autopilot.Result, error) {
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
