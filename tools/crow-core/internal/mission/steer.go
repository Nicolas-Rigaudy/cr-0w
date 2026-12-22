package mission

import (
	"path/filepath"
	"slices"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/brief"
)

// SteerResult is what one steer call wrote: the file, its notes and how many are unread.
type SteerResult struct {
	Mission string `json:"mission"`
	File    string `json:"file"`
	Notes   int    `json:"notes"`
	Unread  int    `json:"unread"`
}

// Steer leaves an owner note a mission run reads once (item_495): in the brief or resume
// prompt of the next round, or mid-run through crow-run-guard. Note stays in every brief.
func (env Env) Steer(ref, text, surface string) (SteerResult, error) {
	var res SteerResult
	m, err := env.find(ref)
	if err != nil {
		return res, err
	}
	if err := checkSurface(surface); err != nil {
		return res, err
	}
	words := strings.Join(strings.Fields(text), " ")
	if words == "" {
		return res, failf(ErrInvalid, "%s: empty steer note", m.ID)
	}
	if slices.Contains([]string{"done", "failed", "cancelled"}, m.State) {
		return res, failf(ErrConflict, "%s is %s; a finished mission takes no steer note", m.ID, m.State)
	}
	if m.Kind == LinkKind && m.State == "running" && lastRun(m) == nil {
		return res, failf(ErrConflict, "%s is linked work with no core run; steer its session or run instead", m.ID)
	}
	dir, at := env.dir(m.ID), env.Now().Format(time.RFC3339)
	if err := brief.AppendSteer(dir, at, words); err != nil {
		return res, err
	}
	if err := env.append(m.ID, "owner", "steer", at, contract.SteerData{Text: words, Surface: surface}); err != nil {
		return res, err
	}
	notes, err := brief.ReadSteer(dir)
	res = SteerResult{Mission: m.ID, File: brief.SteerFile, Notes: len(notes)}
	for _, n := range notes {
		if !n.Read {
			res.Unread++
		}
	}
	return res, err
}

// SteerNotes lists the steer notes of a mission, oldest first.
func (env Env) SteerNotes(id string) ([]brief.Steer, error) {
	return brief.ReadSteer(env.dir(id))
}

func (env Env) dir(id string) string { return filepath.Join(env.Store.Root(), id) }

// markSteer marks the notes a started round was given.
func markSteer(dir string, notes []brief.Steer) error {
	if len(notes) == 0 || notes[len(notes)-1].Read {
		return nil
	}
	return brief.MarkSteer(dir, len(notes))
}
