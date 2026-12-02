package api

import (
	"slices"
	"strings"
	"testing"
)

// item_329: a pin runs crow-portfolio pin with the owner's reason and logs it.
func TestPinHealthRunsScript(t *testing.T) {
	s, calls, log := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":true,"action":"pin","target":"demo","message":"pinned at risk for 7 days","code":0}`), nil
	})
	w := do(t, s, post("/api/portfolio/demo/pin", `{"health":"at risk","reason":"vendor late"}`))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "pinned at risk") {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	c := (*calls)[len(*calls)-1]
	if c.Name != PortfolioScript || !slices.Equal(c.Args, []string{"pin", "demo", "at risk", "--reason", "vendor late"}) {
		t.Errorf("call = %+v", c)
	}
	if evs := logLines(t, log); len(evs) != 1 || evs[0].Action != "pin" || evs[0].Text != "vendor late" {
		t.Errorf("log = %+v", evs)
	}
	if w := do(t, s, post("/api/portfolio/demo/unpin", ``)); w.Code != 200 {
		t.Fatalf("unpin status %d: %s", w.Code, w.Body)
	}
	if c := (*calls)[len(*calls)-1]; !slices.Equal(c.Args, []string{"unpin", "demo"}) {
		t.Errorf("call = %+v", c)
	}
}

// Bad input never reaches the script; no pin to remove answers 409.
func TestPinHealthRefusals(t *testing.T) {
	s, calls, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":false,"action":"unpin","target":"demo","message":"no pin","code":1}`), exitOne(t)
	})
	for _, tc := range []struct{ path, body string }{
		{"/api/portfolio/nope/pin", `{"health":"late","reason":"x"}`},
		{"/api/portfolio/demo/pin", `{"health":"bad","reason":"x"}`},
		{"/api/portfolio/demo/pin", `{"health":"late","reason":"  "}`},
		{"/api/portfolio/demo/pin", `{"health":"late","reason":"a\nb"}`},
		{"/api/portfolio/demo/pin", `{"health":"late"}`},
		{"/api/portfolio/nope/unpin", ``},
	} {
		if w := do(t, s, post(tc.path, tc.body)); w.Code != 400 {
			t.Errorf("%s %s: status %d", tc.path, tc.body, w.Code)
		}
	}
	if n := len(*calls); n != 0 {
		t.Fatalf("script ran %d times", n)
	}
	if w := do(t, s, post("/api/portfolio/demo/unpin", ``)); w.Code != 409 || !strings.Contains(w.Body.String(), "no pin") {
		t.Errorf("status %d: %s", w.Code, w.Body)
	}
}
