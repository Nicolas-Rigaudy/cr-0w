package land

import (
	"cmp"
	"errors"
	"time"
)

// A landing that meets a dirty main checkout waits in the stage and is tried again at each tick, until
// Item.WaitUntil (item_554). The stage file keeps the end of the wait across a core restart.

// ErrDirty is a tap that waits for the main checkout to be clean.
var ErrDirty = errors.New("the main checkout is not clean yet")

func now(d Deps) time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

// waitDirty keeps w in the stage when o stopped at a dirty main checkout and its window is still open.
func (s Store) waitDirty(w *Item, o Outcome, at time.Time) (bool, error) {
	if o.State != "needs" || o.Step != StepMainDirty {
		return false, nil
	}
	if w.WaitUntil == "" {
		d, err := s.DirtyWait()
		if err != nil {
			return false, err
		}
		w.WaitUntil = at.Add(d).UTC().Format(time.RFC3339Nano)
	}
	if until, err := time.Parse(time.RFC3339, w.WaitUntil); err != nil || !at.Before(until) {
		return false, nil
	}
	w.WaitFor = o.files
	if o.tip != "" {
		w.Cleared = o.tip // the landing rebased it: no second review for the commits of main
	}
	return true, s.save(*w)
}

// WaitWords say what a landing kept out by a dirty main checkout waits for, empty when it does not.
func (w Item) WaitWords() string {
	until, err := time.Parse(time.RFC3339, w.WaitUntil)
	if err != nil {
		return ""
	}
	what := "a merge is open there or it cannot be read"
	if w.WaitFor != "" {
		what = "not committed there: " + w.WaitFor
	}
	return "for a clean " + cmp.Or(w.Main, "main") + " checkout (" + what + ") until " + until.Local().Format("15:04")
}
