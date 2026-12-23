package main

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// One notice reaches both routes: notify-send (a stub on PATH) and the Butler note.
func TestLoopWatchRunNotifiesOnce(t *testing.T) {
	home, profiles, bin := t.TempDir(), t.TempDir(), t.TempDir()
	sent := filepath.Join(bin, "sent")
	stub := "#!/bin/sh\nprintf '%s|' \"$@\" >> '" + sent + "'\n"
	if err := os.WriteFile(filepath.Join(bin, "notify-send"), []byte(stub), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin)
	t.Setenv("CROW_CDX_PROFILES", profiles)
	dir := filepath.Join(profiles, "main", "claude-home", ".claude", "projects", "-w-app")
	for _, d := range []string{dir, stateDir(home)} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	var b strings.Builder
	for i := 3; i > 0; i-- {
		fmt.Fprintf(&b, `{"type":"system","subtype":"compact_boundary","timestamp":%q}`+"\n",
			time.Now().Add(-time.Duration(i)*time.Minute).UTC().Format(time.RFC3339Nano))
	}
	if err := os.WriteFile(filepath.Join(dir, "0a1b2c3d-x.jsonl"), []byte(b.String()), 0o600); err != nil {
		t.Fatal(err)
	}
	var notes []string
	note := func(s string) error { notes = append(notes, s); return nil }
	r := newLoopWatchRun(home, func(string) string { return "app (night)" }, loopNotice(note, t.Logf), t.Logf)
	<-r.kick()
	<-r.kick()
	text := "app (night), session 0a1b2c3d on main: 3 summaries in 2 minutes."
	if want := []string{"Session in a summary loop: " + text}; !reflect.DeepEqual(notes, want) {
		t.Errorf("notes = %q, want %q", notes, want)
	}
	got, err := os.ReadFile(sent)
	if want := "-a|crow|-u|normal|Session in a summary loop|" + text + "|"; err != nil || string(got) != want {
		t.Errorf("notify-send got %q (%v), want %q", got, err, want)
	}
}
