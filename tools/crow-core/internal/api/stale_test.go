package api

import (
	"errors"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const timedOut = "crow-runs: timed out after 20s"

func pageReply(scriptCall) ([]byte, error) {
	return []byte(`{"ok":true,"account":"spare","conversation_id":"c","entries":[]}`), nil
}

// failDispatch makes every later dispatch refresh time out and counts them.
func failDispatch(s *Server) *atomic.Int32 {
	var n atomic.Int32
	s.ext["dispatch"].src.Fetch = func() (any, error) { n.Add(1); return nil, errors.New(timedOut) }
	return &n
}

// A known session's chat opens after the dispatch refresh timed out, without another refresh.
func TestChatOpensWhileDispatchIsStale(t *testing.T) {
	s, calls, _ := liveServer(t, pageReply)
	s.Refresh("dispatch")
	asked := failDispatch(s)
	s.Refresh("dispatch")
	w := do(t, s, call{path: "/api/sessions/4242/conversation"})
	if w.Code != 200 || len(*calls) != 1 {
		t.Fatalf("status %d calls %v: %s", w.Code, *calls, w.Body)
	}
	if n := asked.Load(); n != 1 {
		t.Errorf("%d refreshes, want the first only", n)
	}
}

// A session the view lacks opens through its session file, on a stale view and on a cold core.
func TestChatOpensFromSessionFile(t *testing.T) {
	for _, cold := range []bool{false, true} {
		s, calls, _ := liveServer(t, pageReply)
		s.Refresh("dispatch")
		if cold {
			s.ext["dispatch"] = &ext{src: s.ext["dispatch"].src}
		}
		asked := failDispatch(s)
		s.o.SessionFile = func(pid string) (string, string, bool) { return "spare", "new-1", pid == "6161" }
		w := do(t, s, call{path: "/api/sessions/6161/conversation"})
		if w.Code != 200 || len(*calls) != 1 || !strings.Contains(strings.Join((*calls)[0].Args, " "), "--account spare --conversation new-1") {
			t.Errorf("cold %v: status %d calls %v: %s", cold, w.Code, *calls, w.Body)
		}
		if n := asked.Load(); n != 0 {
			t.Errorf("cold %v: %d refreshes", cold, n)
		}
	}
}

// What the owner reads is plain, with the time of the last good view; the raw error goes to the log once.
func TestStaleTextIsPlain(t *testing.T) {
	s, calls, _ := liveServer(t, nil)
	var logged []string
	s.o.Logf = func(f string, a ...any) {
		for _, v := range a {
			if err, ok := v.(error); ok {
				logged = append(logged, err.Error())
			}
		}
	}
	good := s.ext["dispatch"].src.Fetch
	s.ext["dispatch"] = &ext{src: s.ext["dispatch"].src}
	failDispatch(s)
	if _, err := s.live("dispatch"); !errors.Is(err, errStale) || err.Error() != "Updating, runs not loaded yet. Try again in a moment." {
		t.Errorf("never loaded: %v", err)
	}
	s.ext["dispatch"].src.Fetch = good
	at := time.Date(2026, 12, 23, 10, 33, 0, 0, time.Local)
	s.o.Now = func() time.Time { return at }
	s.Refresh("dispatch")
	at = at.Add(5 * time.Minute)
	logged = nil
	failDispatch(s)
	s.Refresh("dispatch")
	for range 2 { // stop asks for a fresh view and still refuses
		w := do(t, s, post("/api/sessions/4242/stop", ""))
		if w.Code != 409 || !strings.Contains(w.Body.String(), "Updating, runs as of 10:33. Try again in a moment.") || strings.Contains(w.Body.String(), "timed out") {
			t.Errorf("stop: %d %s", w.Code, w.Body)
		}
	}
	if len(*calls) != 0 {
		t.Errorf("stop ran %v", *calls)
	}
	if len(logged) != 1 || logged[0] != timedOut {
		t.Errorf("logged %q", logged)
	}
}

// A refresh asked while one runs waits for it and starts no second.
func TestOneRefreshAtATime(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	var n atomic.Int32
	began, release := make(chan struct{}), make(chan struct{})
	s.ext["dispatch"].src.Fetch = func() (any, error) {
		if n.Add(1) == 1 {
			close(began)
		}
		<-release
		return map[string]any{"agents": []any{}}, nil
	}
	go s.Refresh("dispatch")
	<-began
	done := make(chan error, 1)
	go func() { _, err := s.live("dispatch"); done <- err }()
	select {
	case err := <-done:
		t.Fatalf("did not wait for the running refresh: %v", err)
	case <-time.After(100 * time.Millisecond):
	}
	close(release)
	if err := <-done; err != nil || n.Load() != 1 {
		t.Errorf("err %v, %d refreshes", err, n.Load())
	}
}
