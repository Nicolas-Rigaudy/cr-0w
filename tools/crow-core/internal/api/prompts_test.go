package api

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"crow-core/internal/mission"
)

func agentRows(data any) map[string]map[string]any {
	out := map[string]map[string]any{}
	for _, x := range data.(map[string]any)["agents"].([]any) {
		a := x.(map[string]any)
		out[str(a, "pid")] = a
	}
	return out
}

// The prompts section decides a session's prompt: a new one shows at once, an answered
// one goes, runs and the cached dispatch body stay as they were.
func TestDispatchCarriesThePromptsSection(t *testing.T) {
	dispatch := map[string]any{"agents": []any{
		map[string]any{"kind": "session", "provider": "claude", "pid": float64(7), "state": "idle", "prompt": nil},
		map[string]any{"kind": "session", "provider": "claude", "pid": float64(8), "state": "waiting", "prompt": map[string]any{"id": "a"}},
		map[string]any{"kind": "run", "provider": "claude", "pid": float64(9), "state": "working", "prompt": nil},
	}}
	var prompts atomic.Value
	prompts.Store(map[string]any{"prompts": map[string]any{"7": map[string]any{"id": "b", "tool": "Bash"}}})
	srv := New(Options{Env: mission.Env{}, Sources: []Source{
		{Name: "dispatch", TTL: time.Hour, Fetch: func() (any, error) { return dispatch, nil }},
		{Name: PromptsSection, TTL: time.Hour, Fetch: func() (any, error) { return prompts.Load(), nil }},
	}})
	srv.Refresh("dispatch")
	srv.Refresh(PromptsSection)
	sec := srv.readExt(srv.ext["dispatch"])
	if sec.Version == srv.extSection(srv.ext["dispatch"], false).Version {
		t.Fatal("version ignores the prompts section")
	}
	rows := agentRows(sec.Data)
	if p, _ := rows["7"]["prompt"].(map[string]any); p == nil || p["id"] != "b" || rows["7"]["state"] != "waiting" {
		t.Fatalf("pid 7 %v, want prompt b waiting", rows["7"])
	}
	if rows["8"]["prompt"] != nil || rows["8"]["state"] != "working" {
		t.Fatalf("pid 8 %v, want no prompt, working", rows["8"])
	}
	if rows["9"]["state"] != "working" {
		t.Fatalf("run %v changed", rows["9"])
	}
	if agentRows(dispatch)["7"]["prompt"] != nil {
		t.Fatal("the cached dispatch body changed")
	}
	prompts.Store(map[string]any{"prompts": map[string]any{"8": map[string]any{"id": "a"}}})
	srv.Refresh(PromptsSection)
	same := srv.readExt(srv.ext["dispatch"])
	if same.Version != srv.extSection(srv.ext["dispatch"], false).Version {
		t.Fatal("a prompts section that matches dispatch still changes the version")
	}
}

// A stale prompts section changes nothing.
func TestDispatchIgnoresStalePrompts(t *testing.T) {
	srv := New(Options{Env: mission.Env{}, Sources: []Source{
		{Name: "dispatch", TTL: time.Hour, Fetch: func() (any, error) {
			return map[string]any{"agents": []any{map[string]any{"kind": "session", "pid": float64(7), "state": "waiting", "prompt": map[string]any{"id": "a"}}}}, nil
		}},
		{Name: PromptsSection, TTL: time.Hour},
	}})
	srv.Refresh("dispatch")
	if p := agentRows(srv.readExt(srv.ext["dispatch"]).Data)["7"]["prompt"]; p == nil {
		t.Fatal("prompt dropped by a prompts section that never loaded")
	}
}

// A source that fetches a new body reaches the stream at once, without waiting for the tick.
func TestStreamPushesANewBodyBeforeTheTick(t *testing.T) {
	quietHub(t)
	var n atomic.Int32
	srv := New(Options{Env: mission.Env{}, Sources: []Source{
		{Name: PromptsSection, TTL: time.Hour, Fetch: func() (any, error) { return map[string]any{"n": n.Load()}, nil }},
	}})
	srv.Refresh(PromptsSection)
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	srv.Pulse()
	n.Store(1)
	start := time.Now()
	srv.Refresh(PromptsSection)
	if got := c.sections(); len(got) != 1 || got[0] != PromptsSection {
		t.Fatalf("sections %v, want [prompts]", got)
	}
	if d := time.Since(start); d > time.Second {
		t.Fatalf("event after %v, want well under the tick", d)
	}
}

// A prompt file the hook writes reaches the stream within 1.5 s on the real tick (AC2).
func TestNewPromptFileReachesTheStreamFast(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "7.json")
	srv := New(Options{Env: mission.Env{}, Sources: []Source{{Name: PromptsSection, TTL: time.Hour, Watch: []string{dir},
		Fetch: func() (any, error) {
			b, _ := os.ReadFile(file)
			return map[string]any{"prompts": map[string]any{"raw": string(b)}}, nil
		}}}})
	srv.Refresh(PromptsSection)
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	time.Sleep(1200 * time.Millisecond) // the first pass records the watch signature
	var worst time.Duration
	for i := 0; i < 3; i++ {
		start := time.Now()
		writeFile(t, file, []byte(strconv.Itoa(i)))
		if got := c.sections(); len(got) != 1 || got[0] != PromptsSection {
			t.Fatalf("sections %v, want [prompts]", got)
		}
		worst = max(worst, time.Since(start))
	}
	t.Logf("worst prompt file to stream event: %v", worst)
	if worst > 1500*time.Millisecond {
		t.Fatalf("worst %v, want under 1.5 s", worst)
	}
}
