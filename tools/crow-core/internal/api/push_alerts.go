package api

// Watcher alerts (item_386). A watcher script (bin/crow-credwatch) writes what it found
// broken to <state>/alerts/<watcher>.json: {"alerts": [{ref, title, url, urgent}]}.
// Core sends one notice per new ref. Unlike inbox rows, alerts skip the seed pass: the
// refs already sent live in <state>/push/alerts-sent.json, so a restart neither drops an
// alert written while core was down nor sends one twice. A ref no file lists any more is
// forgotten, so the same problem coming back later notifies again.

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"crow-core/internal/push"
)

// AlertsDir is where watchers write their alert files, under the state dir.
const AlertsDir = "alerts"

const alertsSentName = "alerts-sent.json"

// Alert is one row of a watcher alert file. The title is what the phone shows: the watcher
// keeps it free of secrets and work text.
type Alert struct {
	Ref    string `json:"ref"`
	Title  string `json:"title"`
	URL    string `json:"url"`
	Urgent bool   `json:"urgent,omitempty"`
}

// readAlerts lists the alerts of every watcher file, sorted by ref. Unreadable files are skipped.
func readAlerts(dir string) []Alert {
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	var out []Alert
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var doc struct {
			Alerts []Alert `json:"alerts"`
		}
		if json.Unmarshal(b, &doc) != nil {
			continue
		}
		watcher := strings.TrimSuffix(filepath.Base(f), ".json")
		for _, a := range doc.Alerts {
			if strings.TrimSpace(a.Ref) == "" || strings.TrimSpace(a.Title) == "" {
				continue
			}
			a.Ref = watcher + ":" + a.Ref
			if a.URL == "" {
				a.URL = "/"
			}
			out = append(out, a)
		}
	}
	slices.SortFunc(out, func(a, b Alert) int { return strings.Compare(a.Ref, b.Ref) })
	return out
}

// pushAlerts sends the alerts not sent yet and reports how many it sent.
func (s *Server) pushAlerts(ctx context.Context) int {
	if s.o.StateDir == "" || s.o.Push == nil {
		return 0
	}
	alerts := readAlerts(filepath.Join(s.o.StateDir, AlertsDir))
	sentPath := filepath.Join(s.o.StateDir, "push", alertsSentName)
	var sent []string
	if b, err := os.ReadFile(sentPath); err == nil {
		_ = json.Unmarshal(b, &sent)
	}
	keep, n := []string{}, 0
	for _, a := range alerts {
		if slices.Contains(sent, a.Ref) {
			keep = append(keep, a.Ref)
			continue
		}
		ev := push.Event{Kind: push.KindAlert, Title: a.Title, Ref: "alert:" + a.Ref, URL: a.URL, Urgent: a.Urgent}
		if err := s.o.Push.Notify(ctx, ev); err != nil {
			if s.o.Logf != nil {
				s.o.Logf("push alert %s: %v", a.Ref, err)
			}
			continue
		}
		keep = append(keep, a.Ref)
		n++
	}
	if slices.Equal(keep, sent) {
		return 0
	}
	if b, err := json.Marshal(keep); err == nil {
		_ = os.MkdirAll(filepath.Dir(sentPath), 0o755)
		if err := os.WriteFile(sentPath+".tmp", b, 0o644); err == nil {
			_ = os.Rename(sentPath+".tmp", sentPath)
		}
	}
	return n
}
