package api

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/land"
)

// runPushServer serves one finished run of project (scope) on branch in a temp repo whose
// remote is a bare repo, with the shipping block crow-runs would write.
func runPushServer(t *testing.T, scope, branch string) (*Server, string, string) {
	t.Helper()
	tmp := t.TempDir()
	bare, repo := filepath.Join(tmp, "remote.git"), filepath.Join(tmp, "repo")
	gitT(t, tmp, "init", "-q", "--bare", "-b", "main", bare)
	gitT(t, tmp, "init", "-q", "-b", "main", repo)
	gitT(t, repo, "-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "base")
	gitT(t, repo, "remote", "add", "origin", bare)
	gitT(t, repo, "push", "-q", "origin", "main")
	if branch != "main" {
		gitT(t, repo, "checkout", "-q", "-b", branch)
	}
	gitT(t, repo, "-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "run work")
	tip := gitT(t, repo, "log", "--oneline", "-1")
	s, _, _ := liveServer(t, nil)
	data := map[string]any{
		"projects": map[string]any{"projects": []any{map[string]any{"name": "demo", "scope": scope}}},
		"dispatch": map[string]any{"agents": []any{}, "finished": []any{map[string]any{
			"run_id": "c0de0001", "project": "demo", "account": "main", "status": "done", "label": "fix",
			"ended_at": "2026-11-10T08:00:00Z", "cwd": repo,
			"shipping": map[string]any{"branch": branch, "main": "main", "remote": "origin",
				"unpushed": 1.0, "unlanded": 0.0, "to_push": []any{tip}},
		}}},
	}
	for name, v := range data {
		b, _ := json.Marshal(v)
		s.ext[name].src.Fetch = func() (any, error) {
			var out any
			return out, json.Unmarshal(b, &out)
		}
		s.Refresh(name)
	}
	return s, repo, bare
}

// AC3, AC4: Push sends the run's branch to its remote and logs it; a work repo's main is
// refused and nothing reaches the remote.
func TestPushRun(t *testing.T) {
	t.Run("work branch pushes", func(t *testing.T) {
		s, repo, bare := runPushServer(t, "work", "item-7")
		w := do(t, s, post("/api/dispatch/c0de0001/push", ""))
		if w.Code != 200 {
			t.Fatalf("status %d: %s", w.Code, w.Body)
		}
		if got, want := gitT(t, bare, "rev-parse", "item-7"), gitT(t, repo, "rev-parse", "item-7"); got != want {
			t.Errorf("remote item-7 = %s, want %s", got, want)
		}
		ev := logLines(t, s.o.ActionLog)
		if len(ev) != 1 || ev[0].Action != "run_push" || !ev[0].OK || ev[0].Message != "pushed item-7 to origin" {
			t.Errorf("log = %+v", ev)
		}
	})
	t.Run("personal run lands instead", func(t *testing.T) { // item_499: one ask, Land on main
		s, repo, bare := runPushServer(t, "personal", "item-7")
		if w := do(t, s, post("/api/dispatch/c0de0001/push", "")); w.Code != 409 {
			t.Fatalf("status %d, want 409: %s", w.Code, w.Body)
		}
		if _, err := land.Git(bare, "rev-parse", "--verify", "-q", "item-7"); err == nil {
			t.Errorf("item-7 reached the remote from %s", repo)
		}
	})
	t.Run("work main is refused", func(t *testing.T) {
		s, repo, bare := runPushServer(t, "work", "main")
		w := do(t, s, post("/api/dispatch/c0de0001/push", ""))
		if w.Code != 409 || !strings.Contains(w.Body.String(), "nothing to push") {
			t.Fatalf("status %d: %s", w.Code, w.Body)
		}
		if gitT(t, bare, "rev-parse", "main") == gitT(t, repo, "rev-parse", "main") {
			t.Error("work main reached the remote")
		}
		if ev := logLines(t, s.o.ActionLog); len(ev) != 0 {
			t.Errorf("refused push logged %+v", ev)
		}
	})
	t.Run("unknown run", func(t *testing.T) {
		s, _, _ := runPushServer(t, "work", "item-7")
		if w := do(t, s, post("/api/dispatch/nope/push", "")); w.Code != 404 {
			t.Errorf("status %d, want 404", w.Code)
		}
	})
}
