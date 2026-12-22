package main

import (
	"bytes"
	"crow-core/internal/mission"
	"strings"
	"testing"

	"crow-core/internal/autopilot"
)

func TestAutopilotCmdFlags(t *testing.T) {
	home := t.TempDir()
	run := func(args ...string) string {
		var b bytes.Buffer
		if err := autopilotCmd(home, "", mission.Env{}, args, &b); err != nil {
			t.Fatal(err)
		}
		return b.String()
	}
	if got := run(); !strings.Contains(got, "off for every project") {
		t.Fatalf("default: %q", got)
	}
	run("on", "alpha")
	if got := run("list"); !strings.Contains(got, "alpha") {
		t.Fatalf("on: %q", got)
	}
	run("off", "alpha")
	if got := run("list"); !strings.Contains(got, "off for every project") {
		t.Fatalf("off: %q", got)
	}
	if err := autopilotCmd(home, "", mission.Env{}, []string{"on"}, &bytes.Buffer{}); err == nil {
		t.Fatal("on without a project must fail")
	}
}

func TestAutopilotPlanPrintsNextAndHeld(t *testing.T) { // item_498
	st := autopilot.NewStore(t.TempDir())
	d := autopilot.Deps{
		Ready: func() ([]autopilot.Item, error) {
			return []autopilot.Item{
				{Project: "p", Ref: "item_491_x", Held: []string{"needs item_490: unlanded branch item-490-kind-files"}},
				{Project: "p", Ref: "item_494_y", Order: "req_090 backlog 5"},
				{Project: "p", Ref: "item_495_z"},
			}, nil
		},
		Dispatch: func(_, _, _, _, _ string) (autopilot.Result, error) {
			t.Fatal("plan must not dispatch")
			return autopilot.Result{}, nil
		},
	}
	var b bytes.Buffer
	if err := autopilotPlan(st, d, []string{"p"}, &b); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"plan only, nothing started", "next: item_494_y (req_090 backlog 5), worktree item-494-autopilot",
		"held item_491_x: needs item_490: unlanded branch item-490-kind-files", "held item_495_z: after item_494_y"} {
		if !strings.Contains(b.String(), want) {
			t.Fatalf("missing %q in:\n%s", want, b.String())
		}
	}
	if err := autopilotPlan(st, d, nil, &b); err == nil {
		t.Fatal("plan without a project must fail")
	}
}
