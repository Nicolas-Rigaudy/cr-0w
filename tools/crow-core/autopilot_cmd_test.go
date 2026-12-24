package main

import (
	"bytes"
	"crow-core/internal/mission"
	"os"
	"path/filepath"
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
		Dispatch: func(autopilot.Item, string, string, string) (autopilot.Result, error) {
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

func TestAutopilotWeightCmd(t *testing.T) { // item_527
	home := t.TempDir()
	var b bytes.Buffer
	if err := autopilotCmd(home, "", mission.Env{}, []string{"weight", "alpha", "3"}, &b); err != nil {
		t.Fatal(err)
	}
	if w, err := autopilot.NewStore(home).Weights(); err != nil || w["alpha"] != 3 {
		t.Fatal(w, err)
	}
	for _, bad := range []string{"0", "-1", "x", "NaN"} {
		if err := autopilotCmd(home, "", mission.Env{}, []string{"weight", "alpha", bad}, &b); err == nil {
			t.Errorf("weight %s must fail", bad)
		}
	}
}

// fitEngine is an engine whose crow-runs keeps its arguments and input, and prints answer.
func fitEngine(t *testing.T, answer string) (engine string, read func(name string) string) {
	t.Helper()
	engine = t.TempDir()
	script := "#!/bin/sh\necho \"$*\" > '" + engine + "/args'\ncat > '" + engine + "/in'\necho '" + answer + "'\n"
	if err := os.MkdirAll(filepath.Join(engine, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(engine, "bin", "crow-runs"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return engine, func(name string) string {
		b, err := os.ReadFile(filepath.Join(engine, name))
		if err != nil {
			t.Fatal(err)
		}
		return strings.TrimSpace(string(b))
	}
}

func TestCrowRunsFitAsksForEachItem(t *testing.T) { // item_527
	engine, read := fitEngine(t, `{"schema":1,"fits":[{"project":"a","ref":"item_1","ok":false,"why":"no room","at":"2026-12-21T10:00:00+00:00"}]}`)
	got, err := crowRunsFit(engine)([]autopilot.Item{{Project: "a", Ref: "item_1", Kind: "mech", Touches: []string{"bin/x"}}})
	if err != nil || len(got) != 1 || got[0].OK || got[0].Why != "no room" || got[0].At == "" {
		t.Fatal(got, err)
	}
	if read("args") != "fit" || read("in") != `{"items":[{"project":"a","ref":"item_1","kind":"mech","touches":["bin/x"]}]}` {
		t.Fatal(read("args"), read("in"))
	}
}

func TestASweepItemNamesItsAccount(t *testing.T) { // item_528
	engine, read := fitEngine(t, `{"sweeps":[{"account":"shared","policy":"ask-first","kind":"weekly","until":"2026-12-21T10:00:00+01:00","left":60,"slots":3,"ask":true}]}`)
	got, err := crowRunsSweeps(engine)()
	if err != nil || len(got) != 1 || got[0].Account != "shared" || !got[0].Ask || got[0].Until.IsZero() || read("args") != "sweeps --log" {
		t.Fatal(got, err)
	}
	it := autopilot.Item{Project: "a", Ref: "item_1_x", Account: "shared"}
	if _, err := crowRunsFit(engine)([]autopilot.Item{it}); err != nil || !strings.Contains(read("in"), `"account":"shared"`) {
		t.Fatal(read("in"), err)
	}
	engine, read = fitEngine(t, `{"ok":true,"run_id":"r1"}`)
	d := autopilotDeps(t.TempDir(), engine, mission.Env{}, nil)
	if _, err := d.Dispatch(it, "l", "p", "w"); err != nil || !strings.Contains(read("args"), "--account shared") {
		t.Fatal(read("args"), err)
	}
}

func TestAutopilotDispatchFlags(t *testing.T) { // item_527
	engine, read := fitEngine(t, `{"ok":true,"run_id":"r1"}`)
	d := autopilotDeps(t.TempDir(), engine, mission.Env{}, nil)
	for kind, mech := range map[string]bool{"": false, "mech": true} {
		if _, err := d.Dispatch(autopilot.Item{Project: "a", Ref: "item_1_x", Kind: kind}, "l", "p", "w"); err != nil {
			t.Fatal(err)
		}
		args := read("args")
		if !strings.Contains(args, "--logics item_1_x") || !strings.Contains(args, "--no-queue") || strings.Contains(args, "--profile mech") != mech {
			t.Errorf("kind %q: %s", kind, args)
		}
	}
}
