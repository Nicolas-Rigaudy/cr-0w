package api

import (
	"errors"
	"os/exec"
	"slices"
	"strings"
	"testing"
)

// exitOne is a script error with exit status 1, a refusal.
func exitOne(t *testing.T) error {
	t.Helper()
	err := exec.Command("sh", "-c", "exit 1").Run()
	var ee *exec.ExitError
	if !errors.As(err, &ee) {
		t.Fatalf("want exit error, got %v", err)
	}
	return err
}

// item_330 AC3: start runs the item script headless with dispatch policy, logs a start
// with its tmux and answers it.
func TestStartItemRunsScript(t *testing.T) {
	s, calls, log := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":true,"message":"started demo on main; item_7 In progress","account":"main","tmux":"crow-demo-1","item":"item_7_x","marked":true}`), nil
	})
	w := do(t, s, post("/api/items/dm/item_7/start", ``))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"tmux":"crow-demo-1"`) {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	c := (*calls)[len(*calls)-1]
	if c.Name != ItemScript || !slices.Equal(c.Args, []string{"start", "dm", "item_7", "--on-busy", "fail"}) {
		t.Errorf("call = %+v", c)
	}
	if !slices.Contains(c.Env, "CROW_TERMINAL=headless") || slices.ContainsFunc(c.Env, func(e string) bool { return strings.HasPrefix(e, "CROW_ACCOUNT=") }) {
		t.Errorf("env = %v", c.Env)
	}
	if evs := logLines(t, log); len(evs) != 1 || evs[0].Action != "start" || evs[0].Tmux != "crow-demo-1" || !evs[0].OK {
		t.Errorf("log = %+v", evs)
	}
}

// A named account is the owner's call: it is passed on and a busy account is allowed.
func TestStartItemNamedAccount(t *testing.T) {
	s, calls, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":true,"tmux":"t"}`), nil
	})
	if w := do(t, s, post("/api/items/demo/item_7_x/start", `{"account":"spare"}`)); w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	c := (*calls)[len(*calls)-1]
	if !slices.Contains(c.Env, "CROW_ACCOUNT=spare") || c.Args[len(c.Args)-1] != "allow" {
		t.Errorf("call = %+v", c)
	}
}

// Bad targets never reach the script; a refusal (closed item) answers 409.
func TestStartItemRefusals(t *testing.T) {
	s, calls, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":false,"code":1,"reason":"closed","message":"item_7 is Done"}`), exitOne(t)
	})
	for _, tc := range []struct{ path, body string }{
		{"/api/items/nope/item_7/start", ``},
		{"/api/items/demo/req_7/start", ``},
		{"/api/items/demo/item_7..x/start", ``},
		{"/api/items/demo/item_7/start", `{"account":"ghost"}`},
	} {
		if w := do(t, s, post(tc.path, tc.body)); w.Code != 400 {
			t.Errorf("%s %s: status %d", tc.path, tc.body, w.Code)
		}
	}
	if n := len(*calls); n != 0 {
		t.Fatalf("script ran %d times", n)
	}
	w := do(t, s, post("/api/items/demo/item_7/start", ``))
	if w.Code != 409 || !strings.Contains(w.Body.String(), "item_7 is Done") {
		t.Errorf("status %d: %s", w.Code, w.Body)
	}
}

// The sheet shows the exact prompt the start would send.
func TestItemPrompt(t *testing.T) {
	s, calls, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"project":"demo","ref":"item_7_x","short":"item_7","title":"X","status":"Ready","prompt":"Build item_7 (X)"}`), nil
	})
	w := do(t, s, call{method: "GET", path: "/api/items/demo/item_7/prompt"})
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"prompt":"Build item_7 (X)"`) {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if c := (*calls)[len(*calls)-1]; c.Name != ItemScript || !slices.Equal(c.Args, []string{"prompt", "demo", "item_7"}) {
		t.Errorf("call = %+v", c)
	}
}

func TestItemPromptUnknownItem(t *testing.T) {
	s, _, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		return []byte(`{"ok":false,"code":1,"reason":"no_item","message":"no single backlog doc for item_9"}`), exitOne(t)
	})
	w := do(t, s, call{method: "GET", path: "/api/items/demo/item_9/prompt"})
	if w.Code != 409 || !strings.Contains(w.Body.String(), "no single backlog doc") {
		t.Errorf("status %d: %s", w.Code, w.Body)
	}
}
