package mission

import (
	"strings"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/work"
)

// item_297: a failed mission carries its cause in the record and in the feed, and the run
// says how it ended: a stopped run is not a failed one.
func TestFailedMissionCarriesItsCause(t *testing.T) {
	for end, want := range map[string]string{"done": "done", "stopped": "stopped", "failed": "failed", "stuck": "stuck"} {
		t.Run(end, func(t *testing.T) {
			env, _ := newEnv(t)
			r := &fakeRunner{ends: map[string]RunState{}}
			id := startResearch(t, env, r)
			m := show(t, env, id)
			if len(m.Runs) != 1 || m.Runs[0].State != "running" {
				t.Fatalf("live run: %+v", m.Runs)
			}
			r.ends[m.Runs[0].Run] = ended(end, 1)
			tick(t, env, r)
			m = show(t, env, id)
			if m.State != "failed" || m.Runs[0].State != want {
				t.Fatalf("mission %s, run %q, want failed, %q", m.State, m.Runs[0].State, want)
			}
			cause := *m.Runs[0].Cause
			if m.Reason == "" || !strings.Contains(m.Incident, "ended "+cause) {
				t.Errorf("reason %q, incident %q, want the cause %s", m.Reason, m.Incident, cause)
			}
			feed := work.Build(work.Input{Now: time.Now(), Missions: []contract.Mission{m}})
			if len(feed) != 1 || feed[0].State != "failed" || feed[0].Why == "" || feed[0].Why == "done" {
				t.Errorf("feed %+v", feed)
			}
		})
	}
}
