package work

import (
	"testing"
	"time"
)

// item_439: a live session or run stopped by a usage limit sleeps with its reset time, never works.
func TestLimitAgentSleeps(t *testing.T) {
	reset := time.Date(2026, 12, 16, 15, 0, 0, 0, time.UTC)
	agents := []any{
		map[string]any{"kind": "session", "pid": float64(11), "project": "p", "title": "s", "state": "limit", "reset_at": float64(reset.Unix())},
		map[string]any{"kind": "run", "pid": float64(12), "run_id": "r1", "project": "p", "label": "r", "state": "limit"},
		map[string]any{"kind": "session", "pid": float64(13), "project": "p", "title": "w", "state": "working"},
	}
	got := map[string]string{}
	resets := map[string]string{}
	for _, it := range Build(Input{Dispatch: map[string]any{"agents": agents}, Now: reset.Add(-time.Hour)}) {
		got[it.ID], resets[it.ID] = it.State+"/"+it.Why, it.ResetsAt
	}
	if got["session:11"] != "sleeping/usage limit" || resets["session:11"] != "2026-12-16T15:00:00Z" {
		t.Errorf("limit session = %q resets %q", got["session:11"], resets["session:11"])
	}
	if got["run:r1"] != "sleeping/usage limit" || resets["run:r1"] != "" {
		t.Errorf("limit run without reset = %q resets %q", got["run:r1"], resets["run:r1"])
	}
	if got["session:13"] != "working/" {
		t.Errorf("working session = %q", got["session:13"])
	}
}
