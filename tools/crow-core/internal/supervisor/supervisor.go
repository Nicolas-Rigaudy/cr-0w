// Package supervisor runs the supervisor agent (item_412): one long-lived headless session
// on the butler manager, up in work hours and while the owner is active in Nest, down
// otherwise. A turn in flight is never cut: stops and core restarts wait for it.
package supervisor

import (
	"context"
	"fmt"
	"sync"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/hubfeed"
)

// Conv is the supervisor's conversation id in its manager.
const Conv = "supervisor"

// Agent is the part of butler.Manager the controller drives.
type Agent interface {
	Say(id, text, surface, view string) (butler.Msg, error)
	State(id string) (butler.State, error)
	Stop(id string) (bool, error)
}

// Controller starts and stops the supervisor.
type Controller struct {
	Agent  Agent
	Hours  hubfeed.Hours
	Window time.Duration // owner activity keeps the supervisor up this long (default 30 min)
	Now    func() time.Time
	Open   string // opening turn of a session (default OpenPrompt)
	// Started runs after a session starts: serve hands it the waiting events.
	Started func()

	mu     sync.Mutex
	seen   time.Time     // last owner activity in Nest
	held   bool          // a core restart waits: start no turn
	starts int           // launches in flight
	failed bool          // the last start failed: events go to the vision fallback
	reason string        // why the last start failed
	retry  time.Time     // after a failed start, no new try before this
	wait   time.Duration // current backoff; doubles per failed start, reset on success
}

// Backoff after a failed start: each try writes to the supervisor thread, so a refused
// account (quota floor, limit) must not retry every tick.
const (
	firstWait = 2 * time.Minute
	maxWait   = 30 * time.Minute
)

// Status says what the supervisor can do with an event now (hubfeed.Agent).
func (c *Controller) Status() hubfeed.AgentState {
	want := c.Want(c.now())
	c.mu.Lock()
	held, failed := c.held, c.failed
	c.mu.Unlock()
	if !want || failed {
		return hubfeed.AgentDown
	}
	if held {
		return hubfeed.AgentStarting // a core restart waits: the queue survives it
	}
	st, err := c.Agent.State(Conv)
	if err != nil {
		return hubfeed.AgentDown
	}
	if st.Running {
		return hubfeed.AgentUp
	}
	return hubfeed.AgentStarting
}

// Take hands one event to the supervisor; it reads "[<label>] text" (hubfeed.Agent).
func (c *Controller) Take(label, text string) error {
	_, err := c.Agent.Say(Conv, text, label, "")
	return err
}

// Failure says why the last start failed; empty when it did not.
func (c *Controller) Failure() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.reason
}

// Touch records owner activity in Nest.
func (c *Controller) Touch(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if t.After(c.seen) {
		c.seen = t
	}
}

func (c *Controller) now() time.Time {
	if c.Now != nil {
		return c.Now()
	}
	return time.Now()
}

// Want reports whether the supervisor should be up at t: work hours, or the owner active.
func (c *Controller) Want(t time.Time) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	w := c.Window
	if w <= 0 {
		w = 30 * time.Minute
	}
	return c.Hours.Open(t) || (!c.seen.IsZero() && t.Sub(c.seen) < w)
}

// Tick starts or stops the supervisor once and says what it did: "start", "stop", or "".
func (c *Controller) Tick() (string, error) {
	st, err := c.Agent.State(Conv)
	if err != nil {
		return "", err
	}
	want := c.Want(c.now())
	switch {
	case want && !st.Running && !st.Busy:
		c.mu.Lock()
		if c.held || c.now().Before(c.retry) {
			c.mu.Unlock()
			return "", nil
		}
		c.starts++
		c.mu.Unlock()
		defer func() { c.mu.Lock(); c.starts--; c.mu.Unlock() }()
		open := c.Open
		if open == "" {
			open = OpenPrompt
		}
		_, err := c.Agent.Say(Conv, open, "core", "start")
		c.mu.Lock()
		c.failed, c.reason = err != nil, ""
		if err != nil {
			c.reason = err.Error()
			c.wait = min(max(c.wait*2, firstWait), maxWait)
			c.retry = c.now().Add(c.wait)
		} else {
			c.wait, c.retry = 0, time.Time{}
		}
		c.mu.Unlock()
		if err != nil {
			return "", fmt.Errorf("supervisor start: %w", err)
		}
		return "start", nil
	case !want && st.Running:
		down, err := c.Agent.Stop(Conv)
		if err != nil || !down {
			return "", err // a turn runs: the next tick stops it
		}
		return "stop", nil
	}
	return "", nil
}

// Run ticks every `every` until ctx ends.
func (c *Controller) Run(ctx context.Context, every time.Duration, logf func(string, ...any)) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		if did, err := c.Tick(); err != nil {
			logf("supervisor: %v", err)
		} else if did != "" {
			logf("supervisor: %s", did)
			if did == "start" && c.Started != nil {
				c.Started()
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// Busy reports whether a supervisor turn or launch is running.
func (c *Controller) Busy() bool {
	c.mu.Lock()
	starting := c.starts > 0
	c.mu.Unlock()
	if starting {
		return true
	}
	st, err := c.Agent.State(Conv)
	return err == nil && (st.Busy || st.Queued > 0)
}

// Hold stops new sessions from starting (a core restart is waiting) or lifts the hold.
func (c *Controller) Hold(on bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.held = on
}

// Drain holds new sessions and waits until no turn or launch runs, up to max.
// It reports whether the supervisor went idle.
func (c *Controller) Drain(ctx context.Context, max, poll time.Duration) bool {
	c.Hold(true)
	end := time.Now().Add(max)
	for c.Busy() {
		if time.Now().After(end) {
			return false
		}
		select {
		case <-ctx.Done():
			return false
		case <-time.After(poll):
		}
	}
	return true
}

// OpenPrompt is the first turn of a supervisor session.
const OpenPrompt = "Start your shift: read your hand-off note if there is one, then check the runs, " +
	"stalls and reviews you supervise. Act within your role and reply in a few lines: what you saw, what you did."

// WrapPrompt closes a session past the context cap: the supervisor writes its hand-off note.
func WrapPrompt(note string) func(ctx, cap int) string {
	return func(ctx, cap int) string {
		return fmt.Sprintf("Your context is at %dk tokens, past the %dk cap: this session ends after this turn. "+
			"Write your hand-off note to `%s` now, replacing what is there: what you are watching, where each "+
			"item stands, the next step for each. Start no work, then reply in one line.", ctx/1000, cap/1000, note)
	}
}

// FreshPrompt opens the session that follows a wrap.
func FreshPrompt(note string) func() string {
	return func() string {
		return "[fresh session: the last one wrapped. Before anything else, Read `" + note +
			"` and pick up from there.]\n"
	}
}
