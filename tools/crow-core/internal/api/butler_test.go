package api

import (
	"encoding/json"
	"net/http"
	"os/exec"
	"strings"
	"testing"
	"time"

	"crow-core/internal/butler"
)

func TestButlerRoutes(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	var launched []string
	script := "#!/bin/sh\necho '{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"S\",\"tools\":[]}'\nwhile read l; do echo '{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"Very good, Sir.\"}]}}'; echo '{\"type\":\"result\",\"subtype\":\"success\"}'; done\n"
	s.o.Butler = butler.New(butler.Options{Dir: t.TempDir(),
		Pick: func() (string, error) { return "main", nil },
		Launch: func(account, resume string) (*exec.Cmd, error) {
			launched = append(launched, account)
			return exec.Command("sh", "-c", script), nil
		}})
	defer s.o.Butler.Close()

	for name, c := range map[string]struct {
		call call
		code int
	}{
		"never account":   {post("/api/butler/main/say", `{"text":"hi","account":"locked"}`), 400},
		"unknown account": {post("/api/butler/main/say", `{"text":"hi","account":"ghost"}`), 400},
		"bad conv":        {post("/api/butler/Main!/say", `{"text":"hi"}`), 400},
		"bad surface":     {post("/api/butler/main/say", `{"text":"hi","surface":"tv"}`), 400},
		"empty text":      {post("/api/butler/main/say", `{"text":" "}`), 400},
		"no csrf":         {call{method: http.MethodPost, path: "/api/butler/main/say", body: `{"text":"hi"}`}, 403},
	} {
		if w := do(t, s, c.call); w.Code != c.code {
			t.Errorf("%s: %d %s", name, w.Code, w.Body)
		}
	}
	if len(launched) != 0 {
		t.Fatalf("refused calls launched %v", launched)
	}
	if w := do(t, s, post("/api/butler/main/say", `{"text":"What runs?","surface":"nest","account":"spare"}`)); w.Code != 202 {
		t.Fatalf("say: %d %s", w.Code, w.Body)
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		w := do(t, s, call{method: http.MethodGet, path: "/api/butler/main?after=1"})
		var v butler.View
		if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		if len(v.Messages) == 1 && v.Messages[0].Text == "Very good, Sir." && v.Account == "spare" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("view %s", w.Body)
		}
		time.Sleep(20 * time.Millisecond)
	}
	if strings.Join(launched, ",") != "spare" {
		t.Fatalf("launched %v", launched)
	}
	if w := do(t, s, call{method: http.MethodPost, path: "/api/butler/main/clear"}); w.Code != 403 {
		t.Fatalf("clear without csrf: %d", w.Code)
	}
	w := do(t, s, post("/api/butler/main/clear", ``))
	var v butler.View
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &v) != nil || len(v.Messages) != 0 || v.Cleared != v.Last || v.Cleared == 0 {
		t.Fatalf("clear: %d %s", w.Code, w.Body)
	}
}

func TestButlerPermissionRoutes(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	s.o.Butler = butler.New(butler.Options{Dir: t.TempDir(), AskWait: time.Minute})
	defer s.o.Butler.Close()
	if w := do(t, s, post("/api/butler/main/permission", `{"input":{}}`)); w.Code != 400 {
		t.Fatalf("no tool: %d", w.Code)
	}
	if w := do(t, s, post("/api/butler/main/ask/nope", `{"allow":true}`)); w.Code != 409 {
		t.Fatalf("unknown ask: %d %s", w.Code, w.Body)
	}
	got := make(chan string, 1)
	go func() {
		got <- do(t, s, post("/api/butler/main/permission", `{"tool_name":"Bash","input":{"command":"git push"}}`)).Body.String()
	}()
	var v butler.View
	for deadline := time.Now().Add(2 * time.Second); len(v.Asks) == 0; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("no ask in the view")
		}
		_ = json.Unmarshal(do(t, s, call{method: http.MethodGet, path: "/api/butler/main"}).Body.Bytes(), &v)
	}
	if v.Asks[0].Text != "git push" {
		t.Fatalf("ask %+v", v.Asks[0])
	}
	if w := do(t, s, post("/api/butler/main/ask/"+v.Asks[0].ID, `{"allow":false}`)); w.Code != 200 {
		t.Fatalf("answer: %d %s", w.Code, w.Body)
	}
	if b := <-got; !strings.Contains(b, `"allow":false`) || !strings.Contains(b, "denied") {
		t.Fatalf("decision %s", b)
	}
}

// An AskUserQuestion ask is answered with answers and returns the updated input (item_474).
func TestButlerQuestionRoutes(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	s.o.Butler = butler.New(butler.Options{Dir: t.TempDir(), AskWait: time.Minute})
	defer s.o.Butler.Close()
	got := make(chan string, 1)
	go func() {
		got <- do(t, s, post("/api/butler/main/permission", `{"tool_name":"AskUserQuestion","input":{"questions":[
			{"header":"A","question":"First?","multiSelect":false,"options":[{"label":"Yes"},{"label":"No"}]},
			{"header":"B","question":"Second?","multiSelect":false,"options":[{"label":"Red"},{"label":"Blue"}]}]}}`)).Body.String()
	}()
	var v butler.View
	for deadline := time.Now().Add(2 * time.Second); len(v.Asks) == 0; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("no ask in the view")
		}
		_ = json.Unmarshal(do(t, s, call{method: http.MethodGet, path: "/api/butler/main"}).Body.Bytes(), &v)
	}
	if len(v.Asks[0].Questions) != 2 {
		t.Fatalf("ask %+v", v.Asks[0])
	}
	id := v.Asks[0].ID
	if w := do(t, s, post("/api/butler/main/ask/"+id, `{"allow":true}`)); w.Code != 400 {
		t.Fatalf("allow on questions: %d %s", w.Code, w.Body)
	}
	if w := do(t, s, post("/api/butler/main/ask/"+id, `{"answers":[[5],[0]]}`)); w.Code != 400 {
		t.Fatalf("bad answers: %d %s", w.Code, w.Body)
	}
	if w := do(t, s, post("/api/butler/main/ask/"+id, `{"answers":[[0],[1]]}`)); w.Code != 200 {
		t.Fatalf("answers: %d %s", w.Code, w.Body)
	}
	b := <-got
	if !strings.Contains(b, `"allow":true`) || !strings.Contains(b, `"answers":{"First?":"Yes","Second?":"Blue"}`) {
		t.Fatalf("decision %s", b)
	}
}
