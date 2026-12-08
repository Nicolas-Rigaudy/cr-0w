package api

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// briefServer is liveServer with a Rituals dir, receipts and a registry whose hub project
// sits at the crow home.
func briefServer(t *testing.T) (*Server, *[]scriptCall, string) {
	t.Helper()
	s, calls, _ := liveServer(t, nil)
	s.o.Rituals = t.TempDir()
	s.o.Home = "/crow/home"
	s.ext["projects"].src.Fetch = func() (any, error) {
		var v any
		return v, json.Unmarshal([]byte(`{"projects":[{"name":"demo","short":"dm"},{"name":"hub","path":"/crow/home/"}]}`), &v)
	}
	s.Refresh("projects")
	day := clock.Format("2006-01-02")
	writeFile(t, filepath.Join(s.o.Rituals, "2026-11-09 brief.md"), []byte("---\nkind: brief\nat: \"2026-11-09T07:30:00+01:00\"\nstatus: draft\n---\n# Old brief\n"))
	writeFile(t, filepath.Join(s.o.Rituals, day+" brief.md"), []byte("---\nkind: brief\nat: \"2026-11-10T07:30:00+01:00\"\nstatus: draft\n---\n# Brief: Tuesday\n\nTop 3\n"))
	writeFile(t, filepath.Join(s.o.Rituals, day+" daily.md"), []byte("---\nkind: daily\nat: \"2026-11-10T08:00:00+01:00\"\nstatus: draft\n---\n# Daily\n\nHier : revue.\n"))
	writeFile(t, filepath.Join(s.o.StateDir, "receipts.jsonl"), []byte(
		`{"job":"old","result":"ok","ended":"2026-11-08T09:00:00Z"}
not json
{"job":"ritual-brief","result":"ok","ended":"2026-11-10T06:31:00Z","summary":"brief: Brief: Tuesday"}
{"job":"crow-retro","result":"failed","ended":"2026-11-10T07:00:00Z","summary":"no account"}
`))
	return s, calls, day
}

func briefGet(t *testing.T, s *Server) BriefCard {
	t.Helper()
	w := do(t, s, call{path: "/api/brief"})
	if w.Code != http.StatusOK {
		t.Fatalf("GET /api/brief = %d %s", w.Code, w.Body)
	}
	var c BriefCard
	if err := json.Unmarshal(w.Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	return c
}

func TestBriefCardShowsUntilDone(t *testing.T) {
	s, _, _ := briefServer(t)
	c := briefGet(t, s)
	if !c.Show || c.Brief == nil || c.Brief.Title != "Brief: Tuesday" || c.Brief.Text != "# Brief: Tuesday\n\nTop 3\n" {
		t.Fatalf("card = %+v brief %+v", c, c.Brief)
	}
	if c.Daily == nil || c.Daily.Status != "draft" {
		t.Fatalf("daily = %+v", c.Daily)
	}
	if len(c.Away) != 2 || c.Away[0].Job != "crow-retro" || c.Away[1].Job != "ritual-brief" {
		t.Fatalf("away = %+v (newest first, last 24 hours)", c.Away)
	}
	w := do(t, s, call{method: http.MethodPost, path: "/api/brief/done", header: csrf, body: `{"at":"` + c.Brief.At + `"}`})
	if w.Code != http.StatusOK {
		t.Fatalf("done = %d %s", w.Code, w.Body)
	}
	c = briefGet(t, s)
	if c.Show || c.Done != "2026-11-10T07:30:00+01:00" || c.Since != clock.Format("2006-01-02T15:04:05Z07:00") {
		t.Fatalf("after done: show %v done %q since %q", c.Show, c.Done, c.Since)
	}
	if len(c.Away) != 0 {
		t.Fatalf("away after done = %+v", c.Away)
	}
}

func TestBriefCardEmpty(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	c := briefGet(t, s)
	if c.Show || c.Brief != nil || c.Daily != nil || c.Away == nil {
		t.Fatalf("empty card = %+v", c)
	}
}

func TestRitualSaveAndApprove(t *testing.T) {
	s, calls, day := briefServer(t)
	p := filepath.Join(s.o.Rituals, day+" daily.md")
	w := do(t, s, call{method: http.MethodPut, path: "/api/rituals/daily", header: csrf, body: `{"text":"# Daily\n\nHier : revue de !42.\n"}`})
	if w.Code != http.StatusOK {
		t.Fatalf("save = %d %s", w.Code, w.Body)
	}
	b, _ := os.ReadFile(p)
	if !strings.Contains(string(b), "kind: daily\n") || !strings.Contains(string(b), "edited: ") ||
		!strings.HasSuffix(string(b), "---\n# Daily\n\nHier : revue de !42.\n") {
		t.Fatalf("saved file:\n%s", b)
	}
	w = do(t, s, call{method: http.MethodPost, path: "/api/rituals/daily/approve", header: csrf})
	if w.Code != http.StatusOK {
		t.Fatalf("approve = %d %s", w.Code, w.Body)
	}
	b, _ = os.ReadFile(p)
	if !strings.Contains(string(b), "status: approved\n") || strings.Contains(string(b), "status: draft") {
		t.Fatalf("approved file:\n%s", b)
	}
	if len(*calls) != 1 {
		t.Fatalf("calls = %+v", *calls)
	}
	c := (*calls)[0]
	if c.Name != "crow" || strings.Join(c.Args[:4], " ") != "term --on-busy allow hub" ||
		!strings.HasPrefix(c.Args[4], "/daily ") || !strings.Contains(c.Args[4], p) {
		t.Fatalf("call = %+v", c)
	}
	// approved: no more edits, no second post
	if w := do(t, s, call{method: http.MethodPut, path: "/api/rituals/daily", header: csrf, body: `{"text":"x"}`}); w.Code != http.StatusConflict {
		t.Fatalf("edit after approve = %d", w.Code)
	}
	if w := do(t, s, call{method: http.MethodPost, path: "/api/rituals/daily/approve", header: csrf}); w.Code != http.StatusConflict {
		t.Fatalf("second approve = %d", w.Code)
	}
}

func TestRitualRefusals(t *testing.T) {
	s, calls, _ := briefServer(t)
	for _, c := range []struct {
		path, body string
		code       int
	}{
		{"/api/rituals/Bad..name", `{"text":"x"}`, http.StatusBadRequest},
		{"/api/rituals/weekly", `{"text":"x"}`, http.StatusNotFound},
		{"/api/rituals/daily", `{"text":"  "}`, http.StatusBadRequest},
	} {
		if w := do(t, s, call{method: http.MethodPut, path: c.path, header: csrf, body: c.body}); w.Code != c.code {
			t.Errorf("PUT %s = %d, want %d (%s)", c.path, w.Code, c.code, w.Body)
		}
	}
	s.o.Home = "/elsewhere"
	if w := do(t, s, call{method: http.MethodPost, path: "/api/rituals/daily/approve", header: csrf}); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("approve without hub = %d %s", w.Code, w.Body)
	}
	b, _ := os.ReadFile(filepath.Join(s.o.Rituals, clock.Format("2006-01-02")+" daily.md"))
	if !strings.Contains(string(b), "status: draft") || len(*calls) != 0 {
		t.Fatalf("refused approve changed state: %s calls %+v", b, *calls)
	}
}
