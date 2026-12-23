package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"
)

// StreamTick is how often the hub compares section versions while a client listens (item_378).
var StreamTick = time.Second

// StreamPing is the keep-alive comment period of GET /api/stream.
var StreamPing = 25 * time.Second

// StreamRetry is the reconnect delay in ms the stream asks EventSource to use.
const StreamRetry = 3000

// Changed is the data of a "sections" event: the sections whose version moved.
type Changed struct {
	Sections []string `json:"sections"`
}

// hub fans section changes out to the GET /api/stream clients. Its watch loop runs only
// while at least one client listens: it marks the script sections requested, so they keep
// refreshing on their TTL, and refreshes a source at once when a file it watches moves.
type hub struct {
	mu     sync.Mutex
	subs   map[*sub]struct{}
	cancel context.CancelFunc
	closed chan struct{} // closed by CloseStreams
	last   map[string]string
}

// sub is one stream client: pending names wait until the handler writes them.
type sub struct {
	wake    chan struct{}
	pending map[string]bool
}

func (h *hub) init() {
	if h.subs == nil {
		h.subs = map[*sub]struct{}{}
		h.closed = make(chan struct{})
	}
}

// Listeners counts the open streams.
func (s *Server) Listeners() int {
	s.hub.mu.Lock()
	defer s.hub.mu.Unlock()
	return len(s.hub.subs)
}

// CloseStreams ends every open stream, so a shutdown does not wait on them.
func (s *Server) CloseStreams() {
	h := &s.hub
	h.mu.Lock()
	defer h.mu.Unlock()
	h.init()
	select {
	case <-h.closed:
	default:
		close(h.closed)
	}
}

func (s *Server) subscribe() (*sub, <-chan struct{}) {
	h := &s.hub
	h.mu.Lock()
	defer h.mu.Unlock()
	h.init()
	c := &sub{wake: make(chan struct{}, 1), pending: map[string]bool{}}
	h.subs[c] = struct{}{}
	if h.cancel == nil {
		ctx, cancel := context.WithCancel(context.Background())
		h.cancel = cancel
		h.last = s.versions()
		go s.watch(ctx)
	}
	return c, h.closed
}

func (s *Server) unsubscribe(c *sub) {
	h := &s.hub
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.subs, c)
	if len(h.subs) == 0 && h.cancel != nil {
		h.cancel()
		h.cancel = nil
	}
}

// take returns the pending names of c and clears them.
func (s *Server) take(c *sub) []string {
	s.hub.mu.Lock()
	defer s.hub.mu.Unlock()
	var out []string
	for _, name := range s.order {
		if c.pending[name] {
			out = append(out, name)
		}
	}
	c.pending = map[string]bool{}
	return out
}

func (s *Server) watch(ctx context.Context) {
	t := time.NewTicker(StreamTick)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.Pulse()
		case <-s.fresh:
			s.Pulse() // a new body goes out now, not on the next tick (item_332)
		}
	}
}

// Pulse compares every section version with the last pass and wakes the clients on a
// change. The watch loop calls it each StreamTick; tests call it directly.
func (s *Server) Pulse() {
	s.watchFiles()
	now := s.versions()
	h := &s.hub
	h.mu.Lock()
	defer h.mu.Unlock()
	var moved []string
	for _, name := range s.order {
		if v, ok := now[name]; ok && v != h.last[name] {
			moved = append(moved, name)
		}
	}
	h.last = now
	if len(moved) == 0 {
		return
	}
	for c := range h.subs {
		for _, name := range moved {
			c.pending[name] = true
		}
		select {
		case c.wake <- struct{}{}:
		default:
		}
	}
}

// versions reads the version of every section that is on. Script sections count as
// requested, so they refresh on their TTL while a client listens. A section that fails
// to build is left out and shows no change.
func (s *Server) versions() map[string]string {
	r := &http.Request{Method: http.MethodGet, URL: &url.URL{}}
	mods := s.mods()
	out := map[string]string{}
	for _, name := range s.order {
		if mods.sectionOff(name) {
			continue
		}
		sec, err := s.read(name, r)
		if err == nil {
			out[name] = sec.Version
		}
	}
	return out
}

// watchFiles marks a source due when a file it watches moved since the last pass.
func (s *Server) watchFiles() {
	for _, e := range s.ext {
		if len(e.src.Watch) == 0 {
			continue
		}
		sig := WatchSig(e.src.Watch)
		e.mu.Lock()
		if e.watched != "" && sig != e.watched {
			e.dirty = true
		}
		e.watched = sig
		e.mu.Unlock()
	}
}

// WatchSig is the size and mtime of each path and, for a directory, of its entries.
func WatchSig(paths []string) string {
	sig := ""
	add := func(p string) {
		fi, err := os.Stat(p)
		if err != nil {
			sig += p + ":-;"
			return
		}
		sig += p + ":" + strconv.FormatInt(fi.Size(), 10) + ":" + strconv.FormatInt(fi.ModTime().UnixNano(), 10) + ";"
	}
	for _, p := range paths {
		add(p)
		if ents, err := os.ReadDir(p); err == nil {
			for _, d := range ents {
				add(filepath.Join(p, d.Name()))
			}
		}
	}
	return sig
}

// stream serves GET /api/stream (item_378): server-sent events. Each "sections" event
// names the sections whose version moved; the client refetches those. A comment line
// keeps the connection open every StreamPing.
func (s *Server) stream(w http.ResponseWriter, r *http.Request) {
	rc := http.NewResponseController(w)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	c, closed := s.subscribe()
	defer s.unsubscribe(c)
	fmt.Fprintf(w, "retry: %d\nevent: hello\ndata: {}\n\n", StreamRetry)
	if rc.Flush() != nil {
		return
	}
	ping := time.NewTicker(StreamPing)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-closed:
			return
		case <-ping.C:
			fmt.Fprint(w, ":\n\n")
		case <-c.wake:
			names := s.take(c)
			if len(names) == 0 {
				continue
			}
			b, _ := json.Marshal(Changed{Sections: names})
			fmt.Fprintf(w, "event: sections\ndata: %s\n\n", b)
		}
		if rc.Flush() != nil {
			return
		}
	}
}
