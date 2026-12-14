package main

import (
	"strings"
	"testing"

	"crow-core/internal/hubfeed"
)

// item_436: Butler shows a child report as one short line.
func TestReportLineIsOneShortLine(t *testing.T) {
	e := hubfeed.Event{Kind: hubfeed.ChildReport, Project: "demo", Text: "Report from demo: done: weekly drafted\nsecond line"}
	if got := reportLine(e); got != "demo reported: done: weekly drafted" {
		t.Fatalf("line: %q", got)
	}
	e.Text = "Report from demo: " + strings.Repeat("x", 300)
	if got := []rune(reportLine(e)); len(got) > len("demo reported: ")+140 {
		t.Fatalf("too long: %d", len(got))
	}
}
