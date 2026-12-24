package scorecard

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// NotesName is the file of kinds already told to the owner, under the state dir.
const NotesName = "kind-notes.json"

// Watch posts one Inbox note when a kind turns needs_work, once per kind and week.
type Watch struct {
	StateDir string
	Post     func(title, summary, question, project string) error
}

// Pass posts what the card of a week flags and was not told yet, and returns the kinds told.
func (w Watch) Pass(c Card) ([]string, error) {
	path := filepath.Join(w.StateDir, NotesName)
	told := map[string][]string{} // kinds by week
	b, err := os.ReadFile(path)
	if err == nil {
		err = json.Unmarshal(b, &told)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	flagged := map[string][]Kind{}
	var kinds []string
	for _, k := range c.Kinds {
		if !k.NeedsWork || slices.Contains(told[c.Week], k.Kind) {
			continue
		}
		if flagged[k.Kind] == nil {
			kinds = append(kinds, k.Kind)
		}
		flagged[k.Kind] = append(flagged[k.Kind], k)
	}
	var out []string
	var errs []error
	for _, kind := range kinds {
		before := slices.Clone(told[c.Week])
		told[c.Week] = append(told[c.Week], kind)
		// Saved first: a restart between the two loses a note, never repeats one.
		if err := save(path, told); err != nil {
			return out, errors.Join(append(errs, err)...)
		}
		title, summary, project := note(kind, flagged[kind])
		if err := w.Post(title, summary, "What should change in how this kind of work is done?", project); err != nil {
			told[c.Week] = before
			errs = append(errs, err, save(path, told))
			continue
		}
		out = append(out, kind)
	}
	return out, errors.Join(errs...)
}

// note names the kind, its projects and why. project is empty when there are several.
func note(kind string, ks []Kind) (title, summary, project string) {
	var names, lines []string
	for _, k := range ks {
		names = append(names, k.Project)
		lines = append(lines, fmt.Sprintf("%s: %s. %d this week, %d owner corrections, $%.2f.", k.Project, k.Why, k.Count, k.Corrections, k.CostUSD))
	}
	title = fmt.Sprintf("%s work needs attention on %s", kind, strings.Join(names, ", "))
	if len(ks) > 1 {
		return fmt.Sprintf("%s work needs attention on %d projects", kind, len(ks)), strings.Join(lines, "\n"), ""
	}
	return title, strings.Join(lines, "\n"), ks[0].Project
}

func save(path string, v any) error {
	b, err := json.MarshalIndent(v, "", " ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
