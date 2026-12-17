package api

import (
	"crow-core/internal/mission"
)

// AskSessions reads the live sessions of the dispatch section (crow-runs agents[]) keyed by
// cdx account and launcher pid, the way an ask records its session (item_470).
func (s *Server) AskSessions() (func(mission.AskSession) (mission.SessionCache, bool), error) {
	m, err := s.live("dispatch")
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
		hot, _ := c["hot"].(bool)
		by[mission.AskSession{Account: str(a, "account"), Pid: int(pid)}] = mission.SessionCache{
			Context: int(ctx), Hot: hot, State: str(a, "state")}
	}
	return func(k mission.AskSession) (mission.SessionCache, bool) {
		v, ok := by[mission.AskSession{Account: k.Account, Pid: k.Pid}]
		return v, ok
	}, nil
}

// CompactAsks sends one /compact to each session that waits long on an open ask.
func (s *Server) CompactAsks(r mission.AskCompact) ([]string, error) {
	if r.Off {
		return nil, nil
	}
	look, err := s.AskSessions()
	if err != nil {
		return nil, err
	}
	var ids []string
	err = s.Locked(func(env mission.Env) error {
		ids, err = env.CompactAsks(r, look)
		return err
	})
	return ids, err
}
