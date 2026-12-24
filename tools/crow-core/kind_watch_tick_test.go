package main

import (
	"testing"
	"time"

	"crow-core/internal/scorecard"
)

// Two passes in one week with the same failing kind post one Inbox note.
func TestKindWatchPostsOneNote(t *testing.T) {
	now := time.Date(2026, 12, 20, 23, 0, 0, 0, time.UTC) // a Sunday
	posts := 0
	r := &kindWatchRun{policy: t.TempDir() + "/none", now: func() time.Time { return now }, logf: t.Logf,
		watch: scorecard.Watch{StateDir: t.TempDir(), Post: func(title, _, _, _ string) error { posts++; return nil }},
		card: func(project string, from, to time.Time) (scorecard.Card, error) {
			if project != "" || from.Format(time.DateOnly) != "2026-12-14" || to.Format(time.DateOnly) != "2026-12-21" {
				t.Errorf("asked for %q %s to %s", project, from, to)
			}
			return scorecard.Card{Kinds: []scorecard.Kind{{Project: "hub", Kind: "design", NeedsWork: true, Why: "failing"}}}, nil
		}}
	<-r.kick()
	now = now.Add(kindWatchEvery)
	<-r.kick()
	if posts != 1 {
		t.Errorf("%d notes, want 1", posts)
	}
}
