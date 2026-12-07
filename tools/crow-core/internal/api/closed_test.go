package api

import (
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
	c.track([]contract.WorkItem{sess("session:1", "idle"), sess("session:2", "working")}, now, true)

	// A missing scan closes nothing.
	if got := ids(c.track(nil, now, false)); len(got) != 0 {
		t.Fatalf("gap closed %v", got)
	}
	got := ids(c.track([]contract.WorkItem{sess("session:2", "working")}, now.Add(time.Minute), true))
	if it := got["session:1"]; it.State != "done" || it.Why != "closed" || it.Since != "2026-12-07T12:01:00Z" {
		t.Fatalf("session:1 = %+v, want done closed", it)
	}

	// A new core reads the list back; the closed session drops after a day.
	c2 := newClosedSessions(dir)
	if it := ids(c2.track(nil, now.Add(23*time.Hour), false))["session:1"]; it.State != "done" {
		t.Fatalf("after restart session:1 = %+v", it)
	}
	if got := ids(c2.track(nil, now.Add(25*time.Hour), false)); len(got) != 0 {
		t.Fatalf("after a day = %v", got)
	}
}

// A pid back in the scan is live again, not done.
func TestClosedSessionBackInScanIsLive(t *testing.T) {
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	c := newClosedSessions("")
	c.track([]contract.WorkItem{sess("session:1", "idle")}, now, true)
	c.track(nil, now, true)
	got := c.track([]contract.WorkItem{sess("session:1", "working")}, now, true)
	if len(got) != 1 || got[0].State != "working" {
		t.Fatalf("got %+v, want one working session", got)
	}
}
