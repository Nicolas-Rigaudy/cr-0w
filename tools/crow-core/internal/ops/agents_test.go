package ops

import (
	"strconv"
	"testing"
	"time"

	"crow-core/lanes"
)

type plainNames struct{}

func (plainNames) ShortName(s string) string      { return s }
func (plainNames) PathOf(s string) (string, bool) { return "", false }

// cdx states from crow-runs map to lanes: done stays a live idle-like row, failed asks the owner,
// limit pauses like an interrupted session and hides the registry row of the same session.
func TestAgentsCdxStates(t *testing.T) {
	reset := time.Date(2026, 11, 10, 15, 20, 0, 0, zone).Unix()
	dispatch := decode(t, `{"slots":{"busy":0,"max":2},"agents":[
		{"kind":"session","session_id":"s-work","project":"atlas","state":"working"},
		{"kind":"session","session_id":"s-own","project":"atlas","state":"working","state_reason":"waiting on its own agent","last_activity_s":18000},
		{"kind":"session","session_id":"s-wait","project":"atlas","state":"waiting","state_reason":"idle_prompt"},
		{"kind":"session","session_id":"s-perm","project":"atlas","state":"waiting","state_reason":"permission (Bash)"},
		{"kind":"session","session_id":"s-done","project":"atlas","state":"done"},
		{"kind":"session","session_id":"s-fail","project":"atlas","state":"failed","state_reason":"server_error"},
		{"kind":"session","session_id":"s-limit","project":"atlas","state":"limit","reset_at":`+strconv.FormatInt(reset, 10)+`}]}`)
	sessions := decode(t, `{"sessions":[{"conversation_id":"s-limit","project":"atlas","last_event":"2026-11-10T07:00:00Z"}]}`)
	got, _ := Agents(now, dispatch, sessions, plainNames{})
	if len(got) != 7 {
		t.Fatalf("agents = %d, want 7 (the registry row of s-limit folds into the live one)", len(got))
	}
	want := map[string]struct {
		group       int
		state, lane string
	}{
		"s-work":  {lanes.GroupRunning, "working", lanes.Working},
		"s-own":   {lanes.GroupRunning, "working", lanes.Working},
		"s-wait":  {lanes.GroupRunning, "idle", lanes.Idle},
		"s-perm":  {lanes.GroupNeeds, "needs", lanes.Needs},
		"s-done":  {lanes.GroupRunning, "done", lanes.Idle},
		"s-fail":  {lanes.GroupNeeds, "needs", lanes.Needs},
		"s-limit": {lanes.GroupRuns, "waiting", lanes.Paused},
	}
	for _, a := range got {
		w := want[a.Session]
		if a.Group != w.group || a.State != w.state {
			t.Errorf("%s: group %d state %q, want %d %q", a.Session, a.Group, a.State, w.group, w.state)
		}
	}
	byKey := map[string]lanes.Lane{}
	for _, l := range lanes.Build(nil, got, [2]int{0, 2}, plainNames{}) {
		byKey[l.Key] = l
	}
	for id, w := range want {
		if byKey[id].State != w.lane {
			t.Errorf("%s: lane %q, want %q", id, byKey[id].State, w.lane)
		}
	}
	if l := byKey["s-limit"]; l.Next != "15:20" {
		t.Errorf("limit lane next = %q, want the reset clock", l.Next)
	}
	for _, a := range got {
		if a.Session == "s-fail" && a.Doing != "failed: server_error" {
			t.Errorf("failed doing = %q", a.Doing)
		}
	}
}
