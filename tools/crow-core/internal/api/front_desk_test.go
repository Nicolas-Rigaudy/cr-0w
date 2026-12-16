package api

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/butler"
	"crow-core/internal/mission"
)

// item_415 AC2: an open supervisor ask is announced once in Butler's chat; an owner ask
// (no child) is not.
func TestAnnounceSupervisorAsksOnce(t *testing.T) {
	s, _, _ := actionServer(t)
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	s.o.Butler = butler.New(butler.Options{Dir: t.TempDir()})
	defer s.o.Butler.Close()
	post := func(spec mission.AskSpec) mission.Ask {
		a, err := s.o.Env.PostAsk(spec)
		if err != nil {
			t.Fatal(err)
		}
		return a
	}
	small := post(mission.AskSpec{Title: "Rebase", Question: "Rebase or merge?", Child: "h-1", Project: "p",
		Options: []mission.AskOption{{Label: "Rebase"}, {Label: "Merge"}}, Recommend: 2})
	post(mission.AskSpec{Title: "Board", Question: "Pick a board", Child: "h-2", Attachments: nil,
		Options: []mission.AskOption{{Label: "A"}, {Label: "B"}, {Label: "C"}, {Label: "D"}, {Label: "E"}}})
	post(mission.AskSpec{Title: "Own", Question: "Owner's own ask?", Options: []mission.AskOption{{Label: "Yes"}}})

	if n := s.announceOnce(); n != 2 {
		t.Fatalf("first pass announced %d", n)
	}
	if n := s.announceOnce(); n != 0 {
		t.Fatalf("second pass announced %d", n)
	}
	w := do(t, s, call{method: http.MethodGet, path: "/api/butler/main"})
	var v butler.View
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil || len(v.Messages) != 2 {
		t.Fatalf("view %s", w.Body)
	}
	var got map[string]*butler.InboxAsk
	got = map[string]*butler.InboxAsk{}
	for _, m := range v.Messages {
		got[m.Ask.Child] = m.Ask
	}
	if a := got["h-1"]; a == nil || a.ID != small.ID || a.Big || a.Recommend != 2 || len(a.Options) != 2 {
		t.Fatalf("small ask %+v", a)
	}
	if a := got["h-2"]; a == nil || !a.Big {
		t.Fatalf("five options stay in the Inbox: %+v", a)
	}
}

func TestDeskAskSize(t *testing.T) {
	two := []mission.AskOption{{Label: "A"}, {Label: "B"}}
	for name, c := range map[string]struct {
		a   mission.Ask
		big bool
	}{
		"small":       {mission.Ask{Question: "q", Options: two}, false},
		"no options":  {mission.Ask{Question: "q"}, true},
		"multi":       {mission.Ask{Question: "q", Options: two, Multi: true}, true},
		"attachments": {mission.Ask{Question: "q", Options: two, Attachments: []string{"board.png"}}, true},
		"long":        {mission.Ask{Question: strings.Repeat("x", bigQuestion+1), Options: two}, true},
	} {
		if got := deskAsk(c.a).Big; got != c.big {
			t.Errorf("%s: big %v", name, got)
		}
	}
	if r := deskAsk(mission.Ask{Question: "q", Options: two, Recommend: 5}).Recommend; r != 0 {
		t.Errorf("out of range recommend kept: %d", r)
	}
}

// item_415 AC1: Butler messages a live child through crow-children send, labeled butler.
func TestChildSend(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	var got []string
	s.o.Script = func(_ []string, name string, args ...string) ([]byte, error) {
		got = append([]string{name}, args...)
		return []byte(`{"ok":true,"message":"sent to h-1"}`), nil
	}
	if w := do(t, s, post("/api/children/h-1/send", `{"text":" "}`)); w.Code != 400 {
		t.Fatalf("empty text: %d", w.Code)
	}
	w := do(t, s, post("/api/children/h-1/send", `{"text":"status?"}`))
	if w.Code != 200 {
		t.Fatalf("status %d %s", w.Code, w.Body)
	}
	if want := "crow-children send --id h-1 --text status? --from butler --json"; strings.Join(got, " ") != want {
		t.Fatalf("script %q", got)
	}
}

// The supervisor thread reads the supervisor's conversation and takes the owner's reply.
func TestSupervisorThread(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	if w := do(t, s, call{method: http.MethodGet, path: "/api/supervisor"}); w.Code != 404 {
		t.Fatalf("off: %d", w.Code)
	}
	script := "#!/bin/sh\necho '{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"S\",\"tools\":[]}'\nwhile read l; do echo '{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"Noted.\"}]}}'; echo '{\"type\":\"result\",\"subtype\":\"success\"}'; done\n"
	s.o.Supervisor = butler.New(butler.Options{Dir: t.TempDir(), Name: "supervisor",
		Pick:   func() (string, error) { return "main", nil },
		Launch: func(string, string) (*exec.Cmd, error) { return exec.Command("sh", "-c", script), nil }})
	defer s.o.Supervisor.Close()
	if w := do(t, s, post("/api/supervisor/say", `{"text":"hold the merge"}`)); w.Code != 202 {
		t.Fatalf("say: %d %s", w.Code, w.Body)
	}
	w := do(t, s, call{method: http.MethodGet, path: "/api/supervisor"})
	var v butler.View
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil || v.Conv != "supervisor" || len(v.Messages) == 0 ||
		v.Messages[0].Text != "hold the merge" {
		t.Fatalf("view %s", w.Body)
	}
}

// item_435 AC3: Butler relays an order; the supervisor acts and its last line comes back.
func TestSupervisorOrderRelaysTheReply(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	dir := t.TempDir()
	got := filepath.Join(dir, "order.txt")
	script := "#!/bin/sh\necho '{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"S\",\"tools\":[]}'\n" +
		"while read -r l; do printf '%s\\n' \"$l\" >> " + got + "; printf '%s\\n' '{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"Checked the run.\\nRelaunched run 3e76a299 as 9f00aa11.\"}]}}'; echo '{\"type\":\"result\",\"subtype\":\"success\"}'; done\n"
	s.o.Supervisor = butler.New(butler.Options{Dir: dir, Name: "supervisor",
		Pick:   func() (string, error) { return "main", nil },
		Launch: func(string, string) (*exec.Cmd, error) { return exec.Command("sh", "-c", script), nil }})
	defer s.o.Supervisor.Close()
	w := do(t, s, post("/api/supervisor/order", `{"text":"relaunch run 3e76a299","target":"3e76a299"}`))
	var out OrderReply
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || w.Code != 200 {
		t.Fatalf("order: %d %s", w.Code, w.Body)
	}
	if out.Pending || out.Reply != "Relaunched run 3e76a299 as 9f00aa11." {
		t.Fatalf("reply %+v", out)
	}
	b, _ := os.ReadFile(got)
	if !strings.Contains(string(b), "relaunch run 3e76a299") || !strings.Contains(string(b), "Target: 3e76a299") ||
		!strings.Contains(string(b), "grants no push") {
		t.Fatalf("order text %s", b)
	}
	if w := do(t, s, post("/api/supervisor/order", `{"text":" "}`)); w.Code != 400 {
		t.Fatalf("empty: %d", w.Code)
	}
}
