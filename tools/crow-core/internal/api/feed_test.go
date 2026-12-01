package api

import (
	"encoding/json"
	"path/filepath"
	"testing"
)

// item_290 AC5: a linked mission whose work has ended reads done in the missions section
// and the mission detail, as in the work feed, while its record stays running.
func TestLinkedMissionReadsTheFeedState(t *testing.T) {
	s, root := newServer(t)
	id := "20261109-build-demo-es-0123456789"
	writeFile(t, filepath.Join(root, id, "events.jsonl"), []byte(
		`{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"created","actor":"owner","data":{"kind":"build","batch":null,"project":"demo","goal":"plan","end_state":"plan committed","gates":[]}}
{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"state","actor":"core","data":{"from":"preflight","to":"queued"}}
{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"state","actor":"core","data":{"from":"queued","to":"running","reason":"linked work"}}
`))
	var sec struct {
		Data []struct {
			ID, State string
			Linked    bool   `json:"linked"`
			FeedState string `json:"feed_state"`
		} `json:"data"`
	}
	w := do(t, s, call{path: "/api/state/missions"})
	if err := json.Unmarshal(w.Body.Bytes(), &sec); err != nil {
		t.Fatal(err, w.Body.String())
	}
	found := false
	for _, m := range sec.Data {
		if m.ID == id {
			found = true
			if m.State != "running" || !m.Linked || m.FeedState != "done" {
				t.Errorf("section: state %s linked %v feed %q, want running, linked, done", m.State, m.Linked, m.FeedState)
			}
		} else if m.FeedState != "" {
			t.Errorf("%s: feed_state %q on a mission that is not linked", m.ID, m.FeedState)
		}
	}
	if !found {
		t.Fatal("linked mission missing from the section")
	}
	var d struct {
		Mission struct {
			FeedState string `json:"feed_state"`
		} `json:"mission"`
	}
	w = do(t, s, call{path: "/api/missions/" + id})
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err, w.Body.String())
	}
	if d.Mission.FeedState != "done" {
		t.Errorf("detail feed_state %q, want done", d.Mission.FeedState)
	}
}
