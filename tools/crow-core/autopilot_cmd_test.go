package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestAutopilotCmdFlags(t *testing.T) {
	home := t.TempDir()
	run := func(args ...string) string {
		var b bytes.Buffer
		if err := autopilotCmd(home, args, &b); err != nil {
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
	if err := autopilotCmd(home, []string{"on"}, &bytes.Buffer{}); err == nil {
		t.Fatal("on without a project must fail")
	}
}
