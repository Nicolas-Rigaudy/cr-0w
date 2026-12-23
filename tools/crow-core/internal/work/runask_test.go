package work

import (
	"testing"

	"crow-core/contract"
)

// AC4 (item_553): a run with an open question and commits off main shows both on its row.
func TestRunQuestionStandsNextToTheLanding(t *testing.T) {
	ask := func(state string) contract.WorkAsk {
		return contract.WorkAsk{ID: "ask/1", Title: "Send it?", State: state, Reason: "refused", Since: "2026-11-13T11:00:00Z"}
	}
	in := Input{Projects: testRegistry, Now: now,
		Dispatch: map[string]any{"finished": []any{
			finishedRun("r1", "cr-0w", shipBlock("item-220", 0, 3)),
			finishedRun("r2", "cr-0w", nil),
			finishedRun("r3", "cr-0w", nil),
			finishedRun("r4", "cr-0w", nil, "dismissed"),
		}},
		Questions: map[string]contract.WorkAsk{"r1": ask("open"), "r2": ask("open"), "r3": ask("failed"), "r4": ask("failed")}}
	want := map[string][2]string{
		"run:r1": {"needs", "Ready to land: 3 commits on item-220; asks you in the Inbox: Send it?"},
		"run:r2": {"needs", "asks you in the Inbox: Send it?"},
		"run:r3": {"needs", "your answer could not start a run: refused"},
		"run:r4": {"done", "run done"},
	}
	for _, it := range Build(in) {
		w := want[it.ID]
		if it.State != w[0] || it.Why != w[1] || (it.Ask != nil) != (it.State == "needs") {
			t.Errorf("%s: %s %q ask %v, want %v", it.ID, it.State, it.Why, it.Ask, w)
		}
		if it.ID == "run:r1" && it.Land == nil {
			t.Error("r1 lost its Land action")
		}
	}
}
