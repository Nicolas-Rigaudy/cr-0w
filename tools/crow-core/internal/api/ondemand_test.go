package api

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

// counted is a source that counts its runs and answers body().
func counted(name string, ttl, gap time.Duration, watch []string, body func() any) (Source, *atomic.Int32) {
	n := &atomic.Int32{}
	return Source{Name: name, TTL: ttl, Gap: gap, Watch: watch, Fetch: func() (any, error) {
		n.Add(1)
		return body(), nil
	}}, n
}

func touch(t *testing.T, p, text string) {
	t.Helper()
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func want(t *testing.T, n *atomic.Int32, runs int32, what string) {
	t.Helper()
	if got := n.Load(); got != runs {
		t.Fatalf("%s: %d runs, want %d", what, got, runs)
	}
}

// A file that moves all the time starts one run per Gap, and the last move is not lost.
func TestWatchGap(t *testing.T) {
	clk := &fakeClock{t: clock}
	f := filepath.Join(t.TempDir(), "ledger")
	src, n := counted("dispatch", 20*time.Second, 10*time.Second, []string{f}, func() any { return map[string]any{} })
	s := New(Options{Now: clk.Now, Sources: []Source{src}})
	e := s.ext["dispatch"]
	s.Refresh("dispatch")
	move := func() {
		e.mu.Lock()
		e.dirty = true
		e.mu.Unlock()
		s.extSection(e, true)
		idle(t, s, "dispatch")
	}
	for range 9 {
		clk.Add(time.Second)
		move()
	}
	want(t, n, 1, "inside the gap")
	clk.Add(time.Second)
	s.extSection(e, true)
	idle(t, s, "dispatch")
	want(t, n, 2, "once the gap passed")
}

// The callers of one tick share a read; a moved file or an old read starts a new one.
func TestRecent(t *testing.T) {
	clk := &fakeClock{t: clock}
	f := filepath.Join(t.TempDir(), "ledger")
	src, n := counted("dispatch", time.Second, 0, []string{f}, func() any { return map[string]any{} })
	s := New(Options{Now: clk.Now, Sources: []Source{src}})
	read := func() {
		t.Helper()
		if _, err := s.recent("dispatch"); err != nil {
			t.Fatal(err)
		}
	}
	read()
	clk.Add(RecentAge - time.Second)
	read()
	want(t, n, 1, "a shared read")
	touch(t, f, "a run ended")
	read()
	want(t, n, 2, "a moved ledger")
	clk.Add(RecentAge)
	read()
	want(t, n, 3, "an old read")
	if _, err := s.live("dispatch"); err != nil {
		t.Fatal(err)
	}
	want(t, n, 4, "an owner action")
}

// Slow sections refresh half as often on battery; runs and sessions keep their period.
func TestBatteryTTL(t *testing.T) {
	battery := false
	mrs, _ := counted("mrs", 2*time.Minute, 0, nil, func() any { return nil })
	runs, _ := counted("dispatch", 20*time.Second, 0, nil, func() any { return nil })
	s := New(Options{Now: time.Now, OnBattery: func() bool { return battery }, Sources: []Source{mrs, runs}})
	for _, c := range []struct {
		on        bool
		mrs, runs time.Duration
	}{{false, 2 * time.Minute, 20 * time.Second}, {true, 4 * time.Minute, 20 * time.Second}} {
		battery = c.on
		if m, r := s.ttl(s.ext["mrs"]), s.ttl(s.ext["dispatch"]); m != c.mrs || r != c.runs {
			t.Errorf("battery %v: mrs %s, dispatch %s", c.on, m, r)
		}
	}
}

// The phone pass reads prompts when their files move and dispatch only for a session it does not know.
func TestPushReadsOnChange(t *testing.T) {
	base, got := pushServer(t)
	clk := &fakeClock{t: clock}
	dir := t.TempDir()
	ledger, pf := filepath.Join(dir, "ledger"), filepath.Join(dir, "prompt")
	agent := func(pid string) map[string]any {
		return map[string]any{"pid": pid, "kind": "session", "provider": "claude", "project": "demo", "state": "working"}
	}
	agents, prompts := []any{agent("42")}, map[string]any{}
	d, dn := counted("dispatch", 20*time.Second, 10*time.Second, []string{ledger}, func() any { return map[string]any{"agents": agents} })
	p, pn := counted(PromptsSection, 20*time.Second, 5*time.Second, []string{pf}, func() any { return map[string]any{"prompts": prompts} })
	s := New(Options{Env: base.o.Env, Push: base.o.Push, Now: clk.Now, Sources: []Source{d, p}})
	pass := func() int {
		*got = nil
		clk.Add(5 * time.Second)
		s.pushOnce(context.Background())
		return len(*got)
	}
	for range 60 { // 5 min
		pass()
	}
	want(t, dn, 1, "dispatch, nothing moved")
	want(t, pn, 1, "prompts, nothing moved")
	if s.Active() {
		t.Error("the phone pass counts as a client")
	}
	prompts = map[string]any{"42": map[string]any{"id": "p1", "tool": "Bash"}}
	touch(t, pf, "p1")
	if k := pass(); k != 1 {
		t.Errorf("a new prompt gave %d notices, want 1", k)
	}
	want(t, dn, 1, "dispatch, prompt of a known session")
	agents = append(agents, agent("43"))
	prompts = map[string]any{"42": prompts["42"], "43": map[string]any{"id": "p2", "tool": "Bash"}}
	touch(t, pf, "p1 p2")
	if k := pass(); k != 1 {
		t.Errorf("the prompt of a new session gave %d notices, want 1", k)
	}
	want(t, dn, 2, "dispatch, prompt of a new session")
}

// Core's own registry reads do not keep the section on its client period.
func TestRegistryIsNotAClientRead(t *testing.T) {
	clk := &fakeClock{t: clock}
	f := filepath.Join(t.TempDir(), "projects.yaml")
	src, n := counted("projects", 5*time.Minute, 10*time.Second, []string{f}, func() any {
		return map[string]any{"projects": []any{map[string]any{"name": "demo", "path": "/demo"}}}
	})
	s := New(Options{Now: clk.Now, Sources: []Source{src}})
	look := func() {
		_, _ = s.RegistryProjects()
		s.tick()
		idle(t, s, "projects")
	}
	look()
	for range 20 { // 20 min
		clk.Add(time.Minute)
		look()
	}
	want(t, n, 1, "20 min of looks")
	touch(t, f, "a new project")
	look()
	want(t, n, 2, "a changed registry")
	if s.Active() {
		t.Error("a registry look counts as a client")
	}
}

// A failing registry waits its TTL between runs. The file that repairs it is read after Gap.
func TestFailingRegistryWaits(t *testing.T) {
	for _, once := range []bool{false, true} { // it never loaded, it loaded once
		clk := &fakeClock{t: clock}
		f := filepath.Join(t.TempDir(), "projects.yaml")
		bad := !once
		n := &atomic.Int32{}
		s := New(Options{Now: clk.Now, Sources: []Source{{Name: "projects", TTL: 5 * time.Minute, Gap: 10 * time.Second, Watch: []string{f}, Fetch: func() (any, error) {
			n.Add(1)
			if bad {
				return nil, errors.New("bad yaml")
			}
			return map[string]any{"projects": []any{map[string]any{"name": "demo", "path": "/demo"}}}, nil
		}}}})
		look := func() {
			_, _ = s.RegistryProjects()
			idle(t, s, "projects")
		}
		look()
		if once {
			bad = true
			touch(t, f, "a broken edit")
			clk.Add(10 * time.Second)
			look()
		}
		first := n.Load()
		for range 149 { // 4 min 58 s at the kick period
			clk.Add(2 * time.Second)
			look()
		}
		want(t, n, first, "inside the TTL")
		clk.Add(2 * time.Second)
		look()
		want(t, n, first+1, "once the TTL passed")
		bad = false
		touch(t, f, "the file is repaired")
		clk.Add(8 * time.Second)
		look()
		want(t, n, first+1, "a repair inside the gap")
		clk.Add(2 * time.Second)
		look()
		want(t, n, first+2, "a repair after the gap")
		if _, err := s.RegistryProjects(); err != nil {
			t.Errorf("after the repair: %v", err)
		}
	}
}

// A failed run is shared by the callers of one tick like a good one.
func TestRecentSharesAFailure(t *testing.T) {
	clk := &fakeClock{t: clock}
	n := &atomic.Int32{}
	s := New(Options{Now: clk.Now, Sources: []Source{{Name: "dispatch", TTL: time.Second, Fetch: func() (any, error) {
		n.Add(1)
		return nil, errors.New("down")
	}}}})
	for range 3 {
		if _, err := s.recent("dispatch"); !errors.Is(err, errStale) {
			t.Fatalf("a failed read gave %v, want stale", err)
		}
	}
	want(t, n, 1, "one tick")
	clk.Add(RecentAge)
	_, _ = s.recent("dispatch")
	want(t, n, 2, "the next tick")
}

// A prompts script that never worked is retried once a minute by the phone pass.
func TestFailingPromptsWait(t *testing.T) {
	base, _ := pushServer(t)
	clk := &fakeClock{t: clock}
	pf := filepath.Join(t.TempDir(), "prompt")
	d, _ := counted("dispatch", 20*time.Second, 0, []string{pf}, func() any { return map[string]any{} })
	n := &atomic.Int32{}
	p := Source{Name: PromptsSection, TTL: 20 * time.Second, Gap: 5 * time.Second, Watch: []string{pf}, Fetch: func() (any, error) {
		n.Add(1)
		return nil, errors.New("down")
	}}
	s := New(Options{Env: base.o.Env, Push: base.o.Push, Now: clk.Now, Sources: []Source{d, p}})
	for range 24 { // 2 min, the first pass at once
		s.pushOnce(context.Background())
		clk.Add(5 * time.Second)
	}
	want(t, n, 2, "2 min of phone passes")
	touch(t, pf, "p1")
	s.pushOnce(context.Background())
	want(t, n, 3, "a moved prompt file")
}

func TestBusyAndActive(t *testing.T) {
	clk := &fakeClock{t: clock}
	state, fail := "working", false
	src := Source{Name: "dispatch", TTL: 20 * time.Second, Fetch: func() (any, error) {
		if fail {
			return nil, errors.New("down")
		}
		return map[string]any{"agents": []any{map[string]any{"state": state}}}, nil
	}}
	s := New(Options{Now: clk.Now, Sources: []Source{src}})
	if !s.Busy() {
		t.Error("an unread dispatch must count as busy")
	}
	for _, c := range []struct {
		state string
		fail  bool
		busy  bool
	}{{"working", false, true}, {"idle", false, false}, {"idle", true, true}} {
		state, fail = c.state, c.fail
		s.Refresh("dispatch")
		if s.Busy() != c.busy {
			t.Errorf("%+v: busy %v", c, s.Busy())
		}
	}
	if s.Active() {
		t.Error("active before any client")
	}
	sectionOf(t, s, "dispatch", nil)
	if !s.Active() {
		t.Error("not active after a client read")
	}
	clk.Add(IdleAfter)
	if s.Active() {
		t.Error("still active after IdleAfter")
	}
}
