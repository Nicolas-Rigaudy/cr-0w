package api

import (
	"testing"
)

func TestSessionName(t *testing.T) {
	s, _ := newServer(t)
	s.ext["dispatch"].data = map[string]any{"agents": []any{
		map[string]any{"session_id": "a", "project": "app", "label": "night", "title": "other"},
		map[string]any{"session_id": "b", "project": "app", "title": "Fix it"},
		map[string]any{"session_id": "c", "project": "app"},
	}}
	s.ext["dispatch"].have = true
	for id, want := range map[string]string{"a": "app (night)", "b": "app (Fix it)", "c": "app", "z": "", "": ""} {
		if got := s.SessionName(id); got != want {
			t.Errorf("SessionName(%q) = %q, want %q", id, got, want)
		}
	}
}
