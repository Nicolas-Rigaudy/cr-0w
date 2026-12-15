package api

import (
	"context"
	"flag"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// measure runs TestIdleBytes for this long per mode; zero skips it (item_378).
// go test -run IdleBytes ./internal/api -args -measure=60s
var measure = flag.Duration("measure", 0, "idle bytes window per mode")

// countConn counts the wire bytes a client reads and writes.
type countConn struct {
	net.Conn
	n *atomic.Int64
}

func (c countConn) Read(b []byte) (int, error) {
	n, err := c.Conn.Read(b)
	c.n.Add(int64(n))
	return n, err
}

func (c countConn) Write(b []byte) (int, error) {
	n, err := c.Conn.Write(b)
	c.n.Add(int64(n))
	return n, err
}

// nestClient replays the Nest page's idle reads: every poll it sends an ETag GET for
// missions, inbox, modules, usage and each section, like feed() does on a full refresh.
type nestClient struct {
	base  string
	http  *http.Client
	mu    sync.Mutex
	etags map[string]string
	gets  atomic.Int64
}

func newNestClient(base string, n *atomic.Int64) *nestClient {
	dial := &net.Dialer{}
	tr := &http.Transport{DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
		c, err := dial.DialContext(ctx, network, addr)
		if err != nil {
			return nil, err
		}
		return countConn{c, n}, nil
	}}
	return &nestClient{base: base, http: &http.Client{Transport: tr}, etags: map[string]string{}}
}

func (c *nestClient) get(path string) {
	req, _ := http.NewRequest(http.MethodGet, c.base+path, nil)
	c.mu.Lock()
	if tag := c.etags[path]; tag != "" {
		req.Header.Set("If-None-Match", tag)
	}
	c.mu.Unlock()
	res, err := c.http.Do(req)
	if err != nil {
		return
	}
	io.Copy(io.Discard, res.Body)
	res.Body.Close()
	c.gets.Add(1)
	if tag := res.Header.Get("ETag"); tag != "" {
		c.mu.Lock()
		c.etags[path] = tag
		c.mu.Unlock()
	}
}

func (c *nestClient) poll(sections []string) {
	for _, p := range []string{"/api/state/missions", "/api/state/inbox?all=1", "/api/modules", "/api/usage"} {
		c.get(p)
	}
	for _, name := range sections {
		c.get("/api/state/" + name)
	}
}

// idleBytes counts the bytes one idle page costs over window: a poll every `every`, plus the
// change stream when stream is set. The first full read is left out of the count.
func idleBytes(t *testing.T, s *Server, window, every time.Duration, stream bool) (int64, int64) {
	ts := httptest.NewServer(s.Handler(true))
	t.Cleanup(ts.Close)
	var n atomic.Int64
	c := newNestClient(ts.URL, &n)
	names := s.Sections()
	c.poll(names)
	n.Store(0)
	c.gets.Store(0)
	ctx, cancel := context.WithTimeout(context.Background(), window)
	defer cancel()
	if stream {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, ts.URL+"/api/stream", nil)
		go func() {
			res, err := c.http.Do(req)
			if err == nil {
				io.Copy(io.Discard, res.Body)
				res.Body.Close()
			}
		}()
	}
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return n.Load(), c.gets.Load()
		case <-tick.C:
			c.poll(names)
		}
	}
}

// TestIdleBytes prints the idle API bytes per minute of one page before item_378 (5 s
// poll) and after (stream plus 60 s poll), on a fixture core on a free local port.
func TestIdleBytes(t *testing.T) {
	if *measure == 0 {
		t.Skip("pass -args -measure=60s")
	}
	s, _ := newServer(t)
	perMin := func(b int64) float64 { return float64(b) * float64(time.Minute) / float64(*measure) }
	before, gb := idleBytes(t, s, *measure, 5*time.Second, false)
	after, ga := idleBytes(t, s, *measure, time.Minute, true)
	t.Logf("sections polled: %d", len(s.Sections()))
	t.Logf("before (5 s poll): %.0f B/min, %d GETs in %s", perMin(before), gb, *measure)
	t.Logf("after (stream + 60 s poll): %.0f B/min, %d GETs in %s", perMin(after), ga, *measure)
}
