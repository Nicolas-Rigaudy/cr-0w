package main

import (
	"fmt"
	"path/filepath"
	"sync/atomic"
	"time"

	"crow-core/internal/mission"
	"crow-core/internal/scorecard"
)

// kindWatchEvery is the time between two looks at the week's kinds: each one asks cdx for its runs.
const kindWatchEvery = 15 * time.Minute

// kindWatchRun posts one Inbox note when a kind of work turns needs_work this week (item_496).
type kindWatchRun struct {
	watch  scorecard.Watch
	policy string
	card   func(project string, from, to time.Time) (scorecard.Card, error)
	now    func() time.Time
	last   time.Time // written under busy
	busy   atomic.Bool
	logf   func(string, ...any)
}

func newKindWatchRun(home string, env mission.Env, card func(string, time.Time, time.Time) (scorecard.Card, error), logf func(string, ...any)) *kindWatchRun {
	return &kindWatchRun{policy: filepath.Join(home, scorecard.PolicyFile), card: card, now: time.Now, logf: logf,
		watch: scorecard.Watch{StateDir: stateDir(home), Post: func(title, summary, question, project string) error {
			spec := mission.AskSpec{Title: title, Summary: summary, Question: question, Project: project}
			if err := mission.CheckAskStandard(&spec); err != nil {
				return err
			}
			_, err := env.PostAsk(spec)
			return err
		}}}
}

// kick runs one pass in the background when one is due. done is closed when it ends.
func (r *kindWatchRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	now := r.now()
	if now.Sub(r.last) < kindWatchEvery {
		r.busy.Store(false)
		close(ch)
		return ch
	}
	r.last = now
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		if err := r.pass(now); err != nil {
			r.logf("kind scorecard: %v", err)
		}
	}()
	return ch
}

func (r *kindWatchRun) pass(now time.Time) error {
	if rule, _ := scorecard.LoadRule(r.policy); rule.Off {
		return nil
	}
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	monday := day.AddDate(0, 0, -(int(now.Weekday())+6)%7)
	c, err := r.card("", monday, monday.AddDate(0, 0, 7))
	if err != nil {
		return err
	}
	y, w := now.ISOWeek()
	c.Week = fmt.Sprintf("%d-W%02d", y, w)
	told, err := r.watch.Pass(c)
	for _, k := range told {
		r.logf("kind scorecard: %s needs work in %s", k, c.Week)
	}
	return err
}
