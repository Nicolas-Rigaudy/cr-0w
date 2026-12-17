package mission

// Compaction of sessions that wait long on an ask (item_470 S2).
//
// A session that posted an ask idles at its prompt. Its prompt cache cools after its TTL
// (1h for Claude Code sessions), so a late answer re-reads the whole context at full price.
// An ask still open past AskCompact.After on a session whose context holds at least
// AskCompact.MinTokens gets one `/compact` sent through the ask Deliverer (`cdx send`, the
// way an answer reaches the session) while the cache is still hot. A late answer then
// re-reads the summary. Small sessions, fresh asks, cold or busy sessions are never touched.

import (
	"fmt"
	"strings"
	"time"
)

// AskCompact holds the thresholds of the long-wait compaction (core.yaml ask_compact).
type AskCompact struct {
	Off       bool          `json:"off" yaml:"off"`
	After     time.Duration `json:"after" yaml:"after"`           // ask age before a compaction
	MinTokens int           `json:"min_tokens" yaml:"min_tokens"` // session context floor
}

// DefaultAskCompact is 45 minutes and 60k tokens: inside a 1h cache, past a quick answer.
var DefaultAskCompact = AskCompact{After: 45 * time.Minute, MinTokens: 60_000}

// SessionCache is the live state of an asking session, read from crow-runs (agents[].cache).
type SessionCache struct {
	Context int    // context tokens of the last turn
	Hot     bool   // the prompt cache still lives
	State   string // crow-runs state: waiting and idle are at the prompt
}

// AskCompaction records the one compaction an ask triggered.
type AskCompaction struct {
	At      string `json:"at"`
	Context int    `json:"context_tokens"`
	State   string `json:"state"` // sent or failed
	Error   string `json:"error,omitempty"`
}

// CompactText is the command sent to the session: Claude Code runs a leading /compact
// with the rest as what the summary must keep.
func CompactText(a Ask) string {
	return fmt.Sprintf("/compact Keep the open ask %s (%s) and what it waits on, the plan, decisions, open steps and file paths.", a.ID, a.Title)
}

// compactDue says whether ask a gets a compaction now, and why not.
func (r AskCompact) compactDue(a Ask, s SessionCache, ok bool, now time.Time) (bool, string) {
	switch {
	case r.Off:
		return false, "off"
	case a.State != "open" || a.Compacted != nil:
		return false, "done"
	case a.Session.Account == "" || a.Session.Pid <= 0:
		return false, "no session"
	}
	created, err := time.Parse(time.RFC3339, a.Created)
	if err != nil || now.Sub(created) < r.After {
		return false, "fresh"
	}
	switch {
	case !ok:
		return false, "session gone"
	case s.Context < r.MinTokens:
		return false, "small"
	case !s.Hot:
		return false, "cold" // a compaction past the TTL re-reads it all anyway
	case s.State != "waiting" && s.State != "idle":
		return false, "busy" // a session at work gets its text queued mid-turn
	}
	return true, ""
}

// CompactAsks sends one /compact to each session whose open ask is due. sessions finds the
// live state of an ask's session. It returns the ids of the asks it compacted (sent or failed).
func (env Env) CompactAsks(r AskCompact, sessions func(AskSession) (SessionCache, bool)) ([]string, error) {
	if r.Off || env.Deliver == nil {
		return nil, nil
	}
	all, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	now := env.Now()
	var out []string
	seen := map[AskSession]bool{} // one compaction per session per pass, however many asks it has open
	for _, a := range all {
		key := AskSession{Account: a.Session.Account, Pid: a.Session.Pid}
		s, ok := sessions(key)
		due, _ := r.compactDue(a, s, ok, now)
		if !due {
			continue
		}
		c := &AskCompaction{At: now.Format(time.RFC3339), Context: s.Context, State: "sent"}
		if !seen[key] { // a second ask of the same session shares the /compact sent this pass
			if err := env.Deliver(a.Session, CompactText(a)); err != nil {
				c.State, c.Error = "failed", strings.TrimSpace(err.Error())
			}
		}
		seen[key] = true
		a.Compacted = c
		if err := env.writeAsk(a); err != nil {
			return out, err
		}
		out = append(out, a.ID)
	}
	return out, nil
}
