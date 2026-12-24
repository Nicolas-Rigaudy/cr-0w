package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
)

// sessionFile finds the live session pid in the cdx profiles: Claude keeps
// <profile>/claude-home/.claude/sessions/<pid>.json current (the id changes on /clear). The account
// is the profile's folder name. A file left by a dead process names no session: proc is /proc, and
// alive answers on a system without it (macOS).
func sessionFile(profiles, proc, pid string, alive func(int) bool) (account, conversation string, ok bool) {
	n, err := strconv.Atoi(pid)
	if err != nil || n <= 0 || strconv.Itoa(n) != pid {
		return "", "", false
	}
	if _, err := os.Stat(proc); err != nil {
		if !alive(n) {
			return "", "", false
		}
	} else if _, err := os.Stat(filepath.Join(proc, pid)); err != nil {
		return "", "", false
	}
	files, _ := filepath.Glob(filepath.Join(profiles, "*", "claude-home", ".claude", "sessions", pid+".json"))
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var s struct {
			SessionID string `json:"sessionId"`
		}
		if json.Unmarshal(b, &s) != nil || s.SessionID == "" {
			continue
		}
		rel, _ := filepath.Rel(profiles, f)
		return filepath.Dir(filepath.Dir(filepath.Dir(filepath.Dir(rel)))), s.SessionID, true
	}
	return "", "", false
}
