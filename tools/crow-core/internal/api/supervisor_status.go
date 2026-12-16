package api

// The supervisor's status for the Desk card (item_416): what it is doing, its recent
// fixes and its usage limit. Read only. The fix log is the one the supervisor writes
// (bin/crow_supervise.py log_fix); the limit comes from the supervisor's own manager.

import (
	"bufio"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"crow-core/internal/butler"
)

// FixLog is the supervisor's fix log under StateDir, one JSON line per action.
const FixLog = "supervisor/fixes.jsonl"

// fixTail is how many fix-log entries the status carries, newest first.
const fixTail = 20

// SupervisorStatus is the reply of GET /api/supervisor/status.
type SupervisorStatus struct {
	State    string    `json:"state"`            // idle, supervising, waiting, failed, limit
	Children int       `json:"children"`         // live children
	Asks     int       `json:"asks"`             // open supervisor asks waiting for the owner
	Failed   string    `json:"failed,omitempty"` // why the session is down
	Limit    *SupLimit `json:"limit,omitempty"`  // the session's account hit its usage limit
	Fixes    []SupFix  `json:"fixes"`            // newest first
}

// SupLimit is a usage limit on the supervisor's account.
type SupLimit struct {
	Account string `json:"account"`
	At      string `json:"at"`
	Until   string `json:"until,omitempty"`
}

// SupFix is one fix-log line.
type SupFix struct {
	At      string `json:"at"`
	Child   string `json:"child,omitempty"`
	Project string `json:"project,omitempty"`
	Cause   string `json:"cause,omitempty"`
	Action  string `json:"action"`
}

func (s *Server) supervisorStatus(w http.ResponseWriter, r *http.Request) {
	if s.o.Supervisor == nil {
		fail(w, http.StatusNotFound, "supervisor disabled on this core")
		return
	}
	writeJSON(w, http.StatusOK, s.supStatus())
}

func (s *Server) supStatus() SupervisorStatus {
	st := SupervisorStatus{Fixes: readFixes(s.o.StateDir, fixTail)}
	if asks, err := s.o.Env.ListAsks(); err == nil {
		for _, a := range asks {
			if a.State == "open" && a.Child != "" {
				st.Asks++
			}
		}
	}
	if e := s.ext["children"]; e != nil {
		if m, ok := s.extSection(e, false).Data.(map[string]any); ok {
			if n, ok := m["live"].(float64); ok {
				st.Children = int(n)
			}
		}
	}
	if s.o.SupervisorFailure != nil {
		st.Failed = s.o.SupervisorFailure()
	}
	st.Limit = s.supLimit(st.Failed)
	switch {
	case st.Limit != nil:
		st.State = "limit"
	case st.Failed != "":
		st.State = "failed"
	case st.Asks > 0:
		st.State = "waiting"
	case st.Children > 0:
		st.State = "supervising"
	default:
		st.State = "idle"
	}
	return st
}

// supLimit is the latest limit still on the session's account. A session that moved
// to a spare account is no longer limited; a session that failed on a limit text is.
func (s *Server) supLimit(failed string) *SupLimit {
	ls, err := s.o.Supervisor.Limits(supervisorConv)
	if err != nil {
		return nil
	}
	cur, _ := s.o.Supervisor.State(supervisorConv)
	for _, l := range ls {
		if l.Account == cur.Account || cur.Account == "" {
			return &SupLimit{Account: l.Account, At: stamp(l.At), Until: stamp(l.Until)}
		}
	}
	if failed != "" && butler.LimitText(failed) {
		return &SupLimit{At: stamp(s.o.Now())}
	}
	return nil
}

func stamp(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.RFC3339)
}

// readFixes returns the last n fix-log entries, newest first. A missing log is empty.
func readFixes(stateDir string, n int) []SupFix {
	out := []SupFix{}
	if stateDir == "" {
		return out
	}
	f, err := os.Open(filepath.Join(stateDir, FixLog))
	if err != nil {
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	for sc.Scan() {
		var fx SupFix
		if json.Unmarshal(sc.Bytes(), &fx) != nil || fx.Action == "" {
			continue
		}
		out = append(out, fx)
		if len(out) > n {
			out = out[1:]
		}
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}
