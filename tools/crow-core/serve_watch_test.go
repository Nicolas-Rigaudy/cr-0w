package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"crow-core/internal/api"
)

// The prompts section watches the prompt files and every profile's Claude status files.
func TestScriptWatchCoversPrompts(t *testing.T) {
	cdx := t.TempDir()
	sessions := filepath.Join(cdx, "profiles", "a", "claude-home", ".claude", "sessions")
	if err := os.MkdirAll(sessions, 0o755); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{"CDX_HOME": cdx, "HOME": "/h"}
	w := scriptWatch("/crow", func(k string) string { return env[k] })[api.PromptsSection]
	for _, p := range []string{"/crow/local/state/prompts", "/h/.claude/sessions", sessions} {
		if !slices.Contains(w, p) {
			t.Fatalf("watch %v misses %s", w, p)
		}
	}
	env = map[string]string{"CDX_PROFILES": filepath.Join(cdx, "profiles"), "HOME": "/h"}
	if w := scriptWatch("/crow", func(k string) string { return env[k] }); !slices.Contains(w[api.PromptsSection], sessions) || !slices.Contains(w["sessions"], filepath.Join(cdx, "state", "agents")) {
		t.Fatalf("CDX_PROFILES watch %v", w)
	}
}
