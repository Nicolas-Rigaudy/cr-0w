package api

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"crow-core/internal/mission"
)

// TestAskAnswerDeliversAndClosesTheRow answers a crow ask from Nest (item_348): the row
// leaves the open inbox and the answer goes to the asking session.
func TestAskAnswerDeliversAndClosesTheRow(t *testing.T) {
	s, _, _ := actionServer(t)
	var sent []string
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	s.o.Env.Deliver = func(_ mission.AskSession, text string) error { sent = append(sent, text); return nil }
	a, err := s.o.Env.PostAsk(mission.AskSpec{Title: "Theme", Question: "Which?",
		Options: []mission.AskOption{{Label: "Amber"}, {Label: "Teal"}},
		Session: mission.AskSession{Account: "acct", Pid: 7}})
	if err != nil {
		t.Fatal(err)
	}
	show := do(t, s, call{method: http.MethodGet, path: "/api/asks/" + a.ID})
	var v AskView
	if err := json.Unmarshal(show.Body.Bytes(), &v); show.Code != 200 || err != nil {
		t.Fatalf("show: status %d %s", show.Code, show.Body)
	}
	if cs := v.Question.Choices; cs == nil || len(*cs) != 2 || (*cs)[1].ID != "2" || (*cs)[1].Label != "Teal" {
		t.Fatalf("show question: %+v", v.Question)
	}
	if w := do(t, s, post("/api/asks/"+a.ID[:6]+"/answer", `{"text":"2"}`)); w.Code != 404 {
		t.Fatalf("prefix: status %d %s", w.Code, w.Body)
	}
	w := do(t, s, post("/api/asks/"+a.ID+"/answer", `{"text":"2"}`))
	if w.Code != 200 {
		t.Fatalf("status %d %s", w.Code, w.Body)
	}
	var got mission.Ask
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.State != "answered" || got.Answer.Text != "Teal" || got.Answer.Surface != "nest" || len(sent) != 1 {
		t.Fatalf("%+v %+v %v", got.Answer, got.Delivery, sent)
	}
	for _, it := range s.storeInbox() {
		if it.ID == mission.AskPrefix+a.ID {
			t.Fatalf("answered ask still in the store inbox: %+v", it)
		}
	}
	if w := do(t, s, post("/api/asks/"+a.ID+"/answer", `{"text":"1"}`)); w.Code != 409 {
		t.Fatalf("second answer: status %d", w.Code)
	}
}

// TestAskRowsReachTheStoreInbox: an open ask is an inbox row Nest reads.
func TestAskRowsReachTheStoreInbox(t *testing.T) {
	s, _, _ := actionServer(t)
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	a, err := s.o.Env.PostAsk(mission.AskSpec{Title: "T", Question: "Q"})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.syncStore(); err != nil {
		t.Fatal(err)
	}
	for _, it := range s.storeInbox() {
		if it.ID == mission.AskPrefix+a.ID && it.Kind == "ask" {
			if w := do(t, s, post("/api/asks/"+a.ID+"/cancel", "")); w.Code != 200 {
				t.Fatalf("cancel: status %d %s", w.Code, w.Body)
			}
			return
		}
	}
	t.Fatalf("no ask row in %+v", s.storeInbox())
}
