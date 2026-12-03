package api

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/mission"
)

const afkFixture = `{"projects":[{"name":"cr-0w","decisions":[
 {"q":"Which layout?","context":"Two boards.","recommend":"B","options":[{"label":"A. Rail","note":"left"},{"label":"B. Chips"}]},
 {"q":"Ship tonight?","options":[{"label":"Yes"},{"label":"No"}]}]}]}`

func afkServer(t *testing.T) (*Server, string) {
	t.Helper()
	s, _, _ := actionServer(t)
	dir := filepath.Join(t.TempDir(), "afk")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "summary-2026-11-20.json"), []byte(`{"projects":[{"name":"old","decisions":[{"q":"Old?"}]}]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "summary-2026-12-02.json"), []byte(afkFixture), 0o600); err != nil {
		t.Fatal(err)
	}
	s.o.Env.AfkDir = dir
	s.o.ActionLog = filepath.Join(t.TempDir(), "actions.jsonl")
	return s, dir
}

func afkOpen(s *Server) []string {
	var ids []string
	for _, it := range s.storeInbox() {
		if it.Source == "afk" {
			ids = append(ids, it.ID)
		}
	}
	return ids
}

// TestAfkDecisionsAreRows: the latest summary's two decisions are two open choice rows
// (item_353 AC1), with the options and the recommended one.
func TestAfkDecisionsAreRows(t *testing.T) {
	s, _ := afkServer(t)
	if err := s.syncStore(); err != nil {
		t.Fatal(err)
	}
	ids := afkOpen(s)
	if strings.Join(ids, ",") != "afk:2026-12-02:cr-0w:1,afk:2026-12-02:cr-0w:2" {
		t.Fatalf("rows %v", ids)
	}
	for _, it := range s.storeInbox() {
		if it.ID == ids[0] && (it.Type != "choice" || it.Kind != "afk" || it.Ask != "Which layout?" || !it.Blocking) {
			t.Fatalf("row %+v", it)
		}
	}
	w := do(t, s, call{method: http.MethodGet, path: "/api/decisions/" + ids[0]})
	var v AfkView
	if err := json.Unmarshal(w.Body.Bytes(), &v); w.Code != 200 || err != nil {
		t.Fatalf("show: %d %s", w.Code, w.Body)
	}
	cs := *v.Question.Choices
	if len(cs) != 2 || cs[0].Label != "A. Rail" || *cs[0].Note != "left" || v.Question.Recommended == nil || *v.Question.Recommended != "2" || v.Decision.Context != "Two boards." {
		t.Fatalf("view %+v", v)
	}
}

// TestAfkAnswerWritesTheLine: a pick appends to decisions-<date>.md and the action log, the
// row leaves the open inbox and stays closed on a fresh read (AC2, AC3).
func TestAfkAnswerWritesTheLine(t *testing.T) {
	s, dir := afkServer(t)
	md := filepath.Join(dir, "decisions-2026-12-02.md")
	if err := os.WriteFile(md, []byte("# AFK 2026-12-02\n- owner notes"), 0o600); err != nil {
		t.Fatal(err)
	}
	id := "afk:2026-12-02:cr-0w:1"
	w := do(t, s, post("/api/decisions/"+id+"/answer", `{"option":"2","note":"go\nnow"}`))
	if w.Code != 200 {
		t.Fatalf("answer: %d %s", w.Code, w.Body)
	}
	b, _ := os.ReadFile(md)
	want := "# AFK 2026-12-02\n- owner notes\n\n## Answers from Nest\n- "
	if !strings.HasPrefix(string(b), want) || !strings.Contains(string(b), `[`+id+`] picked "B. Chips": Which layout? Note: go now`) {
		t.Fatalf("decisions file:\n%s", b)
	}
	log, _ := os.ReadFile(s.o.ActionLog)
	var ev LiveAction
	if err := json.Unmarshal(log, &ev); err != nil || ev.Actor != "owner" || ev.Surface != "nest" || ev.Action != "afk-answer" || ev.Target != id || ev.Text != "B. Chips" {
		t.Fatalf("action log %s", log)
	}
	if ids := afkOpen(s); len(ids) != 1 || ids[0] != "afk:2026-12-02:cr-0w:2" {
		t.Fatalf("open after answer %v", ids)
	}
	d, err := s.o.Env.FindAfk(id)
	if err != nil || d.State != "answered" || d.Pick != "B. Chips" || d.Answered == nil {
		t.Fatalf("fresh read %+v %v", d, err)
	}
	all, err := s.o.Env.Inbox(true)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, it := range all {
		found = found || (it.ID == id && it.State == "answered")
	}
	if !found {
		t.Fatal("answered row missing from the full inbox (Done today)")
	}
	if w := do(t, s, post("/api/inbox/afk:2026-12-02:cr-0w:2/hide", "")); w.Code != 200 {
		t.Fatalf("hide: %d %s", w.Code, w.Body)
	}
	if ids := afkOpen(s); len(ids) != 0 {
		t.Fatalf("open after hide %v", ids)
	}
	b, _ = os.ReadFile(md)
	if strings.Count(string(b), "## Answers from Nest") != 1 || !strings.Contains(string(b), "[afk:2026-12-02:cr-0w:2] hidden: Ship tonight?") {
		t.Fatalf("decisions file:\n%s", b)
	}
}

// TestAfkAnswerRefusals: 409 on a closed decision, 404 on an unknown or older one, 400 on a
// bad option (AC4).
func TestAfkAnswerRefusals(t *testing.T) {
	s, _ := afkServer(t)
	id := "afk:2026-12-02:cr-0w:2"
	for _, c := range []struct {
		path, body string
		code       int
	}{
		{"/api/decisions/" + id + "/answer", `{"option":"3"}`, 400},
		{"/api/decisions/afk:2026-12-02:cr-0w:9/answer", `{"option":"1"}`, 404},
		{"/api/decisions/afk:2026-11-20:old:1/answer", `{"option":"1"}`, 404},
		{"/api/decisions/" + id + "/answer", `{"option":"1"}`, 200},
		{"/api/decisions/" + id + "/answer", `{"option":"1"}`, 409},
		{"/api/inbox/" + id + "/hide", ``, 409},
	} {
		if w := do(t, s, post(c.path, c.body)); w.Code != c.code {
			t.Fatalf("%s %s: %d %s, want %d", c.path, c.body, w.Code, w.Body, c.code)
		}
	}
	if w := do(t, s, call{method: http.MethodGet, path: "/api/decisions/nope"}); w.Code != 404 {
		t.Fatalf("show unknown: %d", w.Code)
	}
}

// TestAfkProjectsAsObject: a summary keyed by project name reads too; an empty one has no rows.
func TestAfkProjectsAsObject(t *testing.T) {
	dir := t.TempDir()
	env := mission.Env{AfkDir: dir}
	os.WriteFile(filepath.Join(dir, "summary-2026-11-25.json"), []byte(`{"projects":{}}`), 0o600)
	if ds, err := env.AfkDecisions(); err != nil || len(ds) != 0 {
		t.Fatalf("%v %v", ds, err)
	}
	os.WriteFile(filepath.Join(dir, "summary-2026-11-26.json"), []byte(`{"projects":{"Nest UI":{"decisions":[{"q":"Q?","options":[{"label":"x"}]}]}}}`), 0o600)
	ds, err := env.AfkDecisions()
	if err != nil || len(ds) != 1 || ds[0].ID != "afk:2026-11-26:nest-ui:1" || ds[0].Project != "Nest UI" {
		t.Fatalf("%+v %v", ds, err)
	}
}
