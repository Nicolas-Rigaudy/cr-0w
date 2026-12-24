package mission

// Compaction of sessions that wait long on an ask (item_470 S2).
//
// A session that posted an ask idles at its prompt. Its prompt cache cools after its TTL
// (1h for Claude Code sessions), so a late answer re-reads the whole context at full price.
// An ask still open past AskCompact.After on a session whose context holds at least
// AskCompact.MinTokens gets one `/compact` typed into its terminal (tmux keys, `crow-screen
// keys`) while the cache is still hot. A late answer then re-reads the summary. The cdx channel
// is not used: a channel message reaches the model as text, so a slash command there never runs.
// Small sessions, fresh asks, cold, busy or recently active sessions are never touched.

import (
	"fmt"
	"strings"
	"time"
)

// AskCompact holds the thresholds of the long-wait compaction. config.AskCompact reads them
// from core.yaml ask_compact with their defaults; the tick copies them here.
type AskCompact struct {
	Off       bool
	After     time.Duration // ask age before a compaction
	MinTokens int           // session context floor
}

// SessionCache is the live state of an asking session, read from crow-runs agents[].
type SessionCache struct {
	Context int           // context tokens of the last turn
	Hot     bool          // the prompt cache still lives
	State   string        // crow-runs state: idle is at the prompt
	Reason  string        // cdx state reason (idle_prompt: a finished turn at the prompt)
	Prompt  bool          // a permission or question dialog is open
	Pid     int           // agent pid, the one crow-screen finds a terminal for
	IdleFor time.Duration // time since the transcript last moved
}

// CompactQuiet is how long a session must sit unchanged before /compact is typed into it:
// an owner talking to the session between turns is never cut off.
const CompactQuiet = 10 * time.Minute

// atPrompt says whether typed text lands on the session's input line, not in a dialog. A waiting
// session may sit in a permission dialog: /compact would answer it. A draft left in the input
// line is not seen: /compact is appended to it.
func (s SessionCache) atPrompt() bool {
	if s.Prompt {
		return false
	}
	return s.State == "idle" || (s.State == "waiting" && s.Reason == "idle_prompt")
}

// AskCompaction records the one compaction an ask triggered.
type AskCompaction struct {
	At      string `json:"at"`
	Context int    `json:"context_tokens"`
	State   string `json:"state"` // sent, failed, or shared (the /compact of another open ask of the session)
	Error   string `json:"error,omitempty"`
}

// CompactText is the command sent to the session: Claude Code runs a leading /compact
// with the rest as what the summary must keep.
func CompactText(a Ask) string {
	return fmt.Sprintf("/compact Keep the open ask %s (%s) and what it waits on, the plan, decisions, open steps and file paths.", a.ID, strings.Join(strings.Fields(a.Title), " "))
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
	case s.Prompt:
		return false, "dialog" // the text would answer a permission or question dialog
	case !s.atPrompt():
		return false, "busy" // a session at work gets its text queued mid-turn
	case s.IdleFor < CompactQuiet:
		return false, "recent"
	case s.Pid <= 0:
		return false, "no terminal"
	}
	return true, ""
}

// CompactJob is one /compact to type: the session, its agent pid, the text, and every open
// ask of that session it covers. Asks[0] is the due ask that named the text.
type CompactJob struct {
	Session AskSession
	Pid     int
	Text    string
	Context int
	Asks    []string
	Err     error // set by the send
}

// PlanCompactions lists the /compact to send this pass, one per session with a due ask.
// sessions finds the live state of an ask's session. It writes nothing.
func (env Env) PlanCompactions(r AskCompact, sessions func(AskSession) (SessionCache, bool)) ([]CompactJob, error) {
	if r.Off {
		return nil, nil
	}
	all, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	now := env.Now()
	var jobs []CompactJob
	at := map[AskSession]int{}
	for _, a := range all {
		if a.Approval != nil {
			continue // its command is running and waits
		}
		key := AskSession{Account: a.Session.Account, Pid: a.Session.Pid}
		if _, done := at[key]; done {
			continue
		}
		s, ok := sessions(key)
		if due, _ := r.compactDue(a, s, ok, now); due {
			at[key] = len(jobs)
			jobs = append(jobs, CompactJob{Session: a.Session, Pid: s.Pid, Text: CompactText(a), Context: s.Context, Asks: []string{a.ID}})
		}
	}
	// Every other open ask of a compacted session is covered by the same /compact.
	for _, a := range all {
		i, hit := at[AskSession{Account: a.Session.Account, Pid: a.Session.Pid}]
		if hit && a.State == "open" && a.Compacted == nil && a.ID != jobs[i].Asks[0] {
			jobs[i].Asks = append(jobs[i].Asks, a.ID)
		}
	}
	return jobs, nil
}

// CompactSender types one job's text into its session's terminal.
type CompactSender func(CompactJob) error

// SendCompactions sends each job and keeps its error. It takes no lock.
func SendCompactions(jobs []CompactJob, send CompactSender) {
	for i := range jobs {
		jobs[i].Err = send(jobs[i])
	}
}

// RecordCompactions writes the outcome on each ask of the sent jobs: sent or failed on the
// due ask, shared on the others when the send went through, failed on all when it did not. An ask answered or compacted meanwhile is left alone.
// It returns the ids it wrote.
func (env Env) RecordCompactions(jobs []CompactJob) ([]string, error) {
	now := env.Now().Format(time.RFC3339)
	var out []string
	for _, j := range jobs {
		for k, id := range j.Asks {
			a, err := env.FindAsk(id)
			if err != nil || a.State != "open" || a.Compacted != nil {
				continue
			}
			c := &AskCompaction{At: now, Context: j.Context, State: "sent"}
			switch {
			case j.Err != nil:
				c.State, c.Error = "failed", strings.TrimSpace(j.Err.Error())
			case k > 0:
				c.State = "shared"
			}
			a.Compacted = c
			if err := env.writeAsk(a); err != nil {
				return out, err
			}
			out = append(out, a.ID)
		}
	}
	return out, nil
}

// CompactAsks plans, sends and records in one go, for callers that hold no shared lock
// (the server splits the three around its lock).
func (env Env) CompactAsks(r AskCompact, sessions func(AskSession) (SessionCache, bool), send CompactSender) ([]string, error) {
	jobs, err := env.PlanCompactions(r, sessions)
	if err != nil || len(jobs) == 0 {
		return nil, err
	}
	SendCompactions(jobs, send)
	return env.RecordCompactions(jobs)
}
