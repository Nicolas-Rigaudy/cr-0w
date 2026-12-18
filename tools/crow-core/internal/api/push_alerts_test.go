package api

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeAlerts(t *testing.T, dir, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(dir, AlertsDir), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, AlertsDir, "credentials.json"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

// AC1 (item_386): one notice per new alert, none on repeat or after a restart, again once it came back.
func TestPushAlertsOncePerRef(t *testing.T) {
	s, got := pushServer(t)
	s.o.StateDir = t.TempDir()
	ctx := context.Background()
	if n := s.pushAlerts(ctx); n != 0 {
		t.Fatalf("no file sent %d", n)
	}
	writeAlerts(t, s.o.StateDir, `{"alerts": [{"ref": "gh:broken", "title": "gh: not logged in, run gh auth login", "url": "/"}, {"ref": "", "title": "x"}]}`)
	if n := s.pushAlerts(ctx); n != 1 || len(*got) != 1 || !strings.Contains((*got)[0], "gh auth login") {
		t.Fatalf("sent %d %v", n, *got)
	}
	if n := s.pushAlerts(ctx); n != 0 {
		t.Fatalf("repeat sent %d", n)
	}
	// A restart: a fresh watcher state still knows the ref was sent.
	s.push = pushWatch{}
	if n := s.pushOnce(ctx); n != 0 || len(*got) != 1 {
		t.Fatalf("after restart sent %d %v", n, *got)
	}
	writeAlerts(t, s.o.StateDir, `{"alerts": []}`)
	s.pushAlerts(ctx)
	writeAlerts(t, s.o.StateDir, `{"alerts": [{"ref": "gh:broken", "title": "gh: not logged in, run gh auth login"}]}`)
	if n := s.pushAlerts(ctx); n != 1 || len(*got) != 2 || !strings.HasSuffix((*got)[1], "https://nest/") {
		t.Fatalf("came back: sent %d %v", n, *got)
	}
}

func TestReadAlertsSkipsBadFiles(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "bad.json"), []byte("{"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "w.json"), []byte(`{"alerts": [{"ref": "b", "title": "B"}, {"ref": "a", "title": "A", "url": "/ops"}]}`), 0o644)
	got := readAlerts(dir)
	if len(got) != 2 || got[0].Ref != "w:a" || got[0].URL != "/ops" || got[1].URL != "/" {
		t.Fatalf("%+v", got)
	}
}
