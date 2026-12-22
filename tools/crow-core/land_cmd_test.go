package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestLandCmdOffByDefault(t *testing.T) {
	home := t.TempDir()
	var out bytes.Buffer
	if err := landCmd(home, nil, &out); err != nil || !strings.Contains(out.String(), "off for every project") {
		t.Fatalf("list: %q %v", out.String(), err)
	}
	out.Reset()
	if err := landCmd(home, []string{"on", "cr-0w"}, &out); err != nil {
		t.Fatal(err)
	}
	out.Reset()
	if err := landCmd(home, []string{"list"}, &out); err != nil || out.String() != "landing on: cr-0w\n" {
		t.Fatalf("list after on: %q %v", out.String(), err)
	}
	if err := landCmd(home, []string{"maybe"}, &out); err == nil {
		t.Fatal("bad args accepted")
	}
}

func TestFailLine(t *testing.T) {
	if got := failLine("pytest   ok\nruff     FAIL 3 errors\nleak ok\n"); got != "ruff     FAIL 3 errors" {
		t.Fatalf("%q", got)
	}
	if got := failLine("one\nlast\n"); got != "last" {
		t.Fatalf("%q", got)
	}
}
