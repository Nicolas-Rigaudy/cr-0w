package api

import (
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"crow-core/internal/mission"
)

// compactSendTimeout bounds one typed /compact: a stuck terminal must not hold the pass.
var compactSendTimeout = 15 * time.Second

// AskSessions reads the live sessions of the dispatch section (crow-runs agents[]) keyed by
// cdx account and launcher pid, the way an ask records its session (item_470).
func (s *Server) AskSessions() (func(mission.AskSession) (mission.SessionCache, bool), error) {
	m, err := s.recent("dispatch")
	if err != nil {
		return nil, err
	}
	agents, _ := m["agents"].([]any)
	by := map[mission.AskSession]mission.SessionCache{}
	for _, x := range agents {
		a, _ := x.(map[string]any)
		pid, _ := a["launcher_pid"].(float64)
		c, _ := a["cache"].(map[string]any)
		if a == nil || pid <= 0 || c == nil {
			continue
		}
		ctx, _ := c["context_tokens"].(float64)
		hot, _ := c["hot"].(bool) // null (TTL unknown) reads as cold
		idle, _ := a["last_activity_s"].(float64)
		agent, _ := strconv.Atoi(str(a, "pid"))
		by[mission.AskSession{Account: str(a, "account"), Pid: int(pid)}] = mission.SessionCache{
			Context: int(ctx), Hot: hot, State: str(a, "state"), Reason: str(a, "state_reason"), Prompt: a["prompt"] != nil,
			Pid: agent, IdleFor: time.Duration(idle) * time.Second}
	}
	return func(k mission.AskSession) (mission.SessionCache, bool) {
		v, ok := by[k]
		return v, ok
	}, nil
}

// typeCompact types the job's /compact into the session's terminal through crow-screen keys
// (the Nest Terminal path), then Enter. It gives up after compactSendTimeout.
func (s *Server) typeCompact(j mission.CompactJob) error {
	if s.o.Script == nil {
		return fmt.Errorf("no script runner (CROW_ENGINE unset)")
	}
	keys, _ := json.Marshal([]map[string]string{{"text": j.Text}, {"key": "Enter"}})
	done := make(chan error, 1)
	go func() {
		out, err := s.o.Script(nil, "crow-screen", "keys", "--pid", strconv.Itoa(j.Pid), "--keys", string(keys))
		var res struct {
			OK      bool   `json:"ok"`
			Message string `json:"message"`
		}
		switch {
		case json.Unmarshal(tailLine(out), &res) == nil && res.OK:
			done <- nil
		case res.Message != "":
			done <- fmt.Errorf("crow-screen: %s", res.Message)
		case err != nil:
			done <- fmt.Errorf("crow-screen: %v", err)
		default:
			done <- fmt.Errorf("crow-screen: no reply")
		}
	}()
	select {
	case err := <-done:
		return err
	case <-time.After(compactSendTimeout):
		return fmt.Errorf("crow-screen: no reply in %s, the keys may still land", compactSendTimeout)
	}
}

// CompactAsks sends one /compact to each session that waits long on an open ask. The plan
// and the record run under the lock; the keystrokes run outside it, each bounded by compactSendTimeout.
func (s *Server) CompactAsks(r mission.AskCompact) ([]string, error) {
	if r.Off {
		return nil, nil
	}
	look, err := s.AskSessions()
	if err != nil {
		return nil, err
	}
	var jobs []mission.CompactJob
	if err := s.Locked(func(env mission.Env) (err error) {
		jobs, err = env.PlanCompactions(r, look)
		return err
	}); err != nil || len(jobs) == 0 {
		return nil, err
	}
	mission.SendCompactions(jobs, s.typeCompact)
	var ids []string
	err = s.Locked(func(env mission.Env) (err error) {
		ids, err = env.RecordCompactions(jobs)
		return err
	})
	return ids, err
}
