package api

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"crow-core/internal/mission"
)

// streamClient reads server-sent events from GET /api/stream.
type streamClient struct {
	t      *testing.T
	events chan [2]string // event name, data
	cancel context.CancelFunc
}

func openStream(t *testing.T, ts *httptest.Server) *streamClient {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, ts.URL+"/api/stream", nil)
	res, err := ts.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if ct := res.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content type %q", ct)
	}
	c := &streamClient{t: t, events: make(chan [2]string, 16), cancel: cancel}
	go func() {
		defer res.Body.Close()
		defer close(c.events)
		sc := bufio.NewScanner(res.Body)
		var name, data string
		for sc.Scan() {
			line := sc.Text()
			switch {
			case strings.HasPrefix(line, "event: "):
				name = strings.TrimPrefix(line, "event: ")
			case strings.HasPrefix(line, "data: "):
				data = strings.TrimPrefix(line, "data: ")
			case line == "":
				if name != "" {
					c.events <- [2]string{name, data}
				}
				name, data = "", ""
			}
		}
	}()
	t.Cleanup(cancel)
	if e := c.next(); e[0] != "hello" {
		t.Fatalf("first event %q, want hello", e[0])
	}
	return c
}

func (c *streamClient) next() [2]string {
	c.t.Helper()
	select {
	case e, ok := <-c.events:
		if !ok {
			c.t.Fatal("stream closed")
		}
		return e
	case <-time.After(3 * time.Second):
		c.t.Fatal("no event within 3 s")
	}
	return [2]string{}
}

func (c *streamClient) sections() []string {
	c.t.Helper()
	e := c.next()
	if e[0] != "sections" {
		c.t.Fatalf("event %q, want sections", e[0])
	}
	var ch Changed
	if err := json.Unmarshal([]byte(e[1]), &ch); err != nil {
		c.t.Fatal(err)
	}
	return ch.Sections
}

// quietHub stops the watch loop from pulsing on its own: the tests call Pulse.
func quietHub(t *testing.T) {
	old := StreamTick
	StreamTick = time.Hour
	t.Cleanup(func() { StreamTick = old })
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for i := 0; i < 300; i++ {
		if ok() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

// A script section that changes reaches the stream as one sections event naming it.
func TestStreamNamesTheChangedSection(t *testing.T) {
	quietHub(t)
	var n atomic.Int32
	srv := New(Options{Env: mission.Env{}, Sources: []Source{
		{Name: "dispatch", TTL: time.Hour, Fetch: func() (any, error) { return map[string]any{"n": n.Load()}, nil }},
		{Name: "accounts", TTL: time.Hour, Fetch: func() (any, error) { return map[string]any{}, nil }},
	}})
	srv.Refresh("dispatch")
	srv.Refresh("accounts")
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	srv.Pulse()
	n.Store(1)
	srv.Refresh("dispatch")
	srv.Pulse()
	if got := c.sections(); len(got) != 1 || got[0] != "dispatch" {
		t.Fatalf("sections %v, want [dispatch]", got)
	}
}

// onlyExt serves the stream of a server without a store: versions skips the store sections.
func onlyExt(s *Server) http.Handler {
	s.order = nil
	for name := range s.ext {
		s.order = append(s.order, name)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/stream", s.stream)
	return mux
}

// A new ask moves the store inbox: the stream names inbox.
func TestStreamNamesInboxOnNewAsk(t *testing.T) {
	quietHub(t)
	s, _, _ := actionServer(t)
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	ts := httptest.NewServer(s.Handler(true))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	s.Pulse()
	if _, err := s.o.Env.PostAsk(mission.AskSpec{Title: "T", Question: "Q"}); err != nil {
		t.Fatal(err)
	}
	s.Pulse()
	got := c.sections()
	if !strings.Contains(strings.Join(got, ","), "inbox") {
		t.Fatalf("sections %v, want inbox", got)
	}
}

// A watched file that moves refreshes its section at once, whatever the TTL.
func TestStreamWatchRefreshesBeforeTTL(t *testing.T) {
	quietHub(t)
	ledger := filepath.Join(t.TempDir(), "runs.jsonl")
	writeFile(t, ledger, []byte("{}\n"))
	var runs atomic.Int32
	srv := New(Options{Env: mission.Env{}, Sources: []Source{{Name: "dispatch", TTL: time.Hour, Watch: []string{ledger},
		Fetch: func() (any, error) {
			b, _ := os.ReadFile(ledger)
			runs.Add(1)
			return string(b), nil
		}}}})
	srv.Refresh("dispatch")
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	srv.Pulse()
	writeFile(t, ledger, []byte("{}\n{\"run_id\":\"r2\"}\n"))
	srv.Pulse() // sees the move, starts the refresh
	waitFor(t, "the refresh", func() bool { return runs.Load() == 2 && !srv.ext["dispatch"].busy() })
	srv.Pulse()
	if got := c.sections(); len(got) != 1 || got[0] != "dispatch" {
		t.Fatalf("sections %v, want [dispatch]", got)
	}
}

func (e *ext) busy() bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.running
}

// The watch loop runs only while a client listens; CloseStreams ends open streams.
func TestStreamListenersAndClose(t *testing.T) {
	quietHub(t)
	srv := New(Options{Env: mission.Env{}, Sources: []Source{{Name: "accounts", TTL: time.Hour}}})
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	if srv.Listeners() != 1 || srv.hub.cancel == nil {
		t.Fatalf("listeners %d, loop running %v", srv.Listeners(), srv.hub.cancel != nil)
	}
	c.cancel()
	waitFor(t, "the client to leave", func() bool { return srv.Listeners() == 0 })
	srv.hub.mu.Lock()
	running := srv.hub.cancel != nil
	srv.hub.mu.Unlock()
	if running {
		t.Fatal("watch loop still runs with no client")
	}
	c = openStream(t, ts)
	srv.CloseStreams()
	select {
	case _, ok := <-c.events:
		if ok {
			t.Fatal("event after close")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("stream still open after CloseStreams")
	}
}

// An idle stream sends nothing but the keep-alive comment.
func TestStreamIdleSendsOnlyPings(t *testing.T) {
	quietHub(t)
	old := StreamPing
	StreamPing = 20 * time.Millisecond
	t.Cleanup(func() { StreamPing = old })
	srv := New(Options{Env: mission.Env{}, Sources: []Source{{Name: "accounts", TTL: time.Hour}}})
	srv.Refresh("accounts")
	ts := httptest.NewServer(onlyExt(srv))
	t.Cleanup(ts.Close)
	c := openStream(t, ts)
	srv.Pulse()
	srv.Pulse()
	select {
	case e := <-c.events:
		t.Fatalf("event %v on an idle stream", e)
	case <-time.After(150 * time.Millisecond):
	}
}
