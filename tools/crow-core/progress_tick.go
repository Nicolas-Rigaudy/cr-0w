package main

import (
	"context"
	"errors"
	"os/exec"
	"sync/atomic"
	"time"

	"crow-core/internal/mission"
	"crow-core/internal/progress"
)

// progressRun runs the progress watch once per core tick (item_531). A pass still running skips the
// next one.
type progressRun struct {
	watch progress.Watch
	rows  func() (map[string]any, error)
	busy  atomic.Bool
	logf  func(string, ...any)
}

func newProgressRun(home string, env mission.Env, rows func() (map[string]any, error), notice func(title, text string), logf func(string, ...any)) *progressRun {
	return &progressRun{rows: rows, logf: logf, watch: progress.Watch{StateDir: stateDir(home), Now: time.Now, Notice: notice,
		Post: func(title, summary, question, project, prompt string) (string, error) {
			// No session on the ask: an answer typed into an open permission prompt could approve it.
			spec := mission.AskSpec{Title: title, Summary: summary, Question: question, Project: project, Prompt: prompt}
			if err := mission.CheckAskStandard(&spec); err != nil {
				return "", err
			}
			a, err := env.PostAsk(spec)
			return a.ID, err
		},
		Drop: func(id string) error {
			_, err := env.CancelAsk(id, "cli")
			if errors.Is(err, mission.ErrConflict) || errors.Is(err, mission.ErrNotFound) {
				return nil // answered or removed already
			}
			return err
		}}}
}

// kick runs one pass in the background. done is closed when it ends.
func (r *progressRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		rows, err := r.rows()
		if err != nil {
			r.logf("progress watch: %v", err)
			return
		}
		found, err := r.watch.Pass(rows)
		for _, f := range found {
			r.logf("progress watch: %s", f.Text)
		}
		if err != nil {
			r.logf("progress watch: %v", err)
		}
	}()
	return ch
}

// ownerNotice sends a notice to the desktop and to Butler's conversation (note is nil without a butler).
func ownerNotice(note func(string) error, logf func(string, ...any)) func(title, text string) {
	return func(title, text string) {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := exec.CommandContext(ctx, "notify-send", "-a", "crow", "-u", "normal", title, text).Run(); err != nil {
			logf("%s: notify-send: %v", title, err)
		}
		if note == nil {
			return
		}
		if err := note(title + ": " + text); err != nil {
			logf("%s: butler note: %v", title, err)
		}
	}
}
