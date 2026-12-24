package api

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/mission"
)

// An approval answered over HTTP: the hash of the text shown is required, a changed text is a
// 409, and each answer leaves an event with the hash (item_175).
func TestApprovalAnswerRoute(t *testing.T) {
	s, _, _ := actionServer(t)
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	s.o.ActionLog = filepath.Join(t.TempDir(), ActionLogName)
	f := filepath.Join(t.TempDir(), "mail.txt")
	write := func(text string) {
		if err := os.WriteFile(f, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	file := func() mission.Ask {
		a, err := s.o.Env.PostApproval(mission.ApprovalSpec{Approval: mission.Approval{Action: "mail", Target: "a@example.com", File: f}, Project: "demo", Timeout: time.Hour})
		if err != nil {
			t.Fatal(err)
		}
		return a
	}
	answer := func(id, verb, hash, note string) int {
		b, _ := json.Marshal(ApprovalReply{Verb: verb, Hash: hash, Note: note})
		return do(t, s, post("/api/approvals/"+id+"/answer", string(b))).Code
	}

	write("Dear A, first draft")
	a := file()
	write("Dear A, second draft")
	if c := answer(a.ID, "approve", a.Approval.Hash, ""); c != 409 {
		t.Fatalf("changed text: %d", c)
	}
	if _, err := os.Stat(s.o.ActionLog); err == nil {
		t.Fatal("a refused answer must leave no approval event")
	}
	now, err := s.o.Env.FindAsk(a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if c := answer(a.ID, "approve", "", ""); c != 409 {
		t.Errorf("no hash: %d", c)
	}
	if c := answer(a.ID, "maybe", now.Approval.Hash, ""); c != 400 {
		t.Errorf("bad verb: %d", c)
	}
	if c := answer(a.ID, "approve", now.Approval.Hash, ""); c != 200 {
		t.Fatalf("approve: %d", c)
	}
	if c := answer(a.ID, "reject", now.Approval.Hash, ""); c != 409 {
		t.Errorf("second answer: %d", c)
	}
	b := file()
	if c := answer(b.ID, "reject", b.Approval.Hash, "wrong recipient"); c != 200 {
		t.Fatalf("reject: %d", c)
	}

	raw, err := os.ReadFile(s.o.ActionLog)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, l := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		var e LiveAction
		if err := json.Unmarshal([]byte(l), &e); err != nil {
			t.Fatal(err)
		}
		got = append(got, fmt.Sprintln(e.Actor, e.Surface, e.Action, e.Target, e.TextHash, e.Message))
	}
	want := []string{
		fmt.Sprintln("owner", Surface, "approval-approve", a.ID, now.Approval.Hash, ""),
		fmt.Sprintln("owner", Surface, "approval-reject", b.ID, b.Approval.Hash, "wrong recipient"),
	}
	if strings.Join(got, "") != strings.Join(want, "") {
		t.Errorf("events:\n%swant:\n%s", strings.Join(got, ""), strings.Join(want, ""))
	}
}
