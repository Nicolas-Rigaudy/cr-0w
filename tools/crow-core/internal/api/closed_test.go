package api

import (
	"errors"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"crow-core/contract"
)

func sess(id, state string) contract.WorkItem {
	return contract.WorkItem{ID: id, Kind: contract.WorkSession, State: state, Title: id, Source: contract.WorkSource{Section: "dispatch", Ref: id}}
}

func ids(items []contract.WorkItem) map[string]contract.WorkItem {
	out := map[string]contract.WorkItem{}
	for _, it := range items {
		out[it.ID] = it
	}
	return out
}

// A session that leaves the scan shows as done for a day, survives a restart, and a gap
// in the scan closes nothing (item_376).
func TestClosedSessionsStayDoneForADay(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	c := newClosedSessions(dir)
	c.track([]contract.WorkItem{sess("session:1", "idle"), sess("session:2", "working")}, now, true, nil)

	// A missing scan closes nothing.
	if got := ids(c.track(nil, now, false, nil)); len(got) != 0 {
		t.Fatalf("gap closed %v", got)
	}
	got := ids(c.track([]contract.WorkItem{sess("session:2", "working")}, now.Add(time.Minute), true, nil))
	if it := got["session:1"]; it.State != "done" || it.Why != "closed" || it.Since != "2026-12-07T12:01:00Z" {
		t.Fatalf("session:1 = %+v, want done closed", it)
	}

	// A new core reads the list back; the closed session drops after a day.
	c2 := newClosedSessions(dir)
	if it := ids(c2.track(nil, now.Add(23*time.Hour), false, nil))["session:1"]; it.State != "done" {
		t.Fatalf("after restart session:1 = %+v", it)
	}
	if got := ids(c2.track(nil, now.Add(25*time.Hour), false, nil)); len(got) != 0 {
		t.Fatalf("after a day = %v", got)
	}
}

// A pid back in the scan is live again, not done.
func TestClosedSessionBackInScanIsLive(t *testing.T) {
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	c := newClosedSessions("")
	c.track([]contract.WorkItem{sess("session:1", "idle")}, now, true, nil)
	c.track(nil, now, true, nil)
	got := c.track([]contract.WorkItem{sess("session:1", "working")}, now, true, nil)
	if len(got) != 1 || got[0].State != "working" {
		t.Fatalf("got %+v, want one working session", got)
	}
}

// A session whose process is gone is done on the next feed build, even while the dispatch scan
// still lists it or fails (item_489).
func TestDeadPidIsDoneOnTheNextBuild(t *testing.T) {
	now := time.Date(2026, 12, 21, 15, 0, 0, 0, time.UTC)
	up := map[int]bool{1: true, 2: true}
	fail := false
	srv, _ := newServer(t)
	s := New(Options{Now: func() time.Time { return now }, Alive: func(pid int) bool { return up[pid] },
		Env: srv.o.Env,
		Sources: []Source{{Name: "dispatch", TTL: time.Nanosecond, Fetch: func() (any, error) {
			if fail {
				return nil, errors.New("timed out")
			}
			row := func(pid float64) any {
				return map[string]any{"kind": "session", "pid": pid, "state": "working", "project": "demo", "title": "t", "account": "main"}
			}
			return map[string]any{"agents": []any{row(1), row(2)}}, nil
		}}}})
	state := func() map[string]string {
		s.Refresh("dispatch")
		sec, err := s.work()
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]string{}
		for id, it := range ids(sec.Data.([]contract.WorkItem)) {
			out[id] = it.State
		}
		return out
	}
	if got := state(); got["session:1"] != "working" || got["session:2"] != "working" {
		t.Fatalf("live sessions = %v", got)
	}
	up[1] = false
	fail = true
	if got := state(); got["session:1"] != "done" || got["session:2"] != "working" {
		t.Fatalf("dead pid on a failed scan = %v", got)
	}
	fail = false
	if got := state(); got["session:1"] != "done" || got["session:2"] != "working" {
		t.Fatalf("dead pid still in the scan = %v", got)
	}
}

func TestPidAlive(t *testing.T) {
	if !PidAlive(os.Getpid()) || PidAlive(1<<30) {
		t.Fatal("PidAlive: own pid must run, an impossible one must not")
	}
}

// The ps path is what macOS runs: a zombie and a gone pid are not alive, a parent is found.
func TestPsStat(t *testing.T) {
	if st, parent, ok := psStat(os.Getpid()); !ok || st == "" || parent != os.Getppid() {
		t.Fatalf("own pid: %q %d %v", st, parent, ok)
	}
	if _, _, ok := psStat(1 << 30); ok {
		t.Fatal("an impossible pid is known")
	}
	cmd := exec.Command("true")
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = cmd.Wait() }()
	for range 100 {
		if st, _, _ := psStat(cmd.Process.Pid); strings.HasPrefix(st, "Z") {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("an unreaped child never reads as a zombie")
}
