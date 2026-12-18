package api

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/mission"
)

// TestCompactAsksMatchesTheDispatchAgent finds the asking session in the dispatch section by
// account and launcher pid and compacts it once its ask waited past the threshold (item_470).
func TestCompactAsksMatchesTheDispatchAgent(t *testing.T) {
	s, _, _ := actionServer(t)
	var sent []mission.AskSession
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	s.o.Env.Deliver = func(to mission.AskSession, text string) error {
		if !strings.HasPrefix(text, "/compact ") {
			t.Errorf("text %q", text)
		}
		// The send runs outside the server lock: taking it here must not deadlock.
		if !s.mu.TryLock() {
			t.Error("send ran under the server lock")
		} else {
			s.mu.Unlock()
		}
		sent = append(sent, to)
		return nil
	}
	s.ext["dispatch"].src.Fetch = func() (any, error) {
		var v any
		return v, json.Unmarshal([]byte(`{"slots":{"busy":2,"max":2},"agents":[
			{"pid":"900","account":"acct","launcher_pid":7,"state":"idle","cache":{"hot":true,"context_tokens":95000}},
			{"pid":"901","account":"acct","launcher_pid":8,"state":"waiting","cache":{"hot":true,"context_tokens":20000}},
			{"pid":"903","account":"acct","launcher_pid":9,"state":"waiting","state_reason":"idle_prompt","prompt":{"kind":"permission"},"cache":{"hot":true,"context_tokens":150000}},
			{"pid":"902","account":"other","launcher_pid":7,"state":"working","cache":{"hot":true,"context_tokens":200000}}]}`), &v)
	}
	s.Refresh("dispatch")
	for _, pid := range []int{7, 8, 9} {
		if _, err := s.o.Env.PostAsk(mission.AskSpec{Title: "Theme", Question: "Which?",
			Session: mission.AskSession{Account: "acct", Pid: pid}}); err != nil {
			t.Fatal(err)
		}
	}
	rule := mission.AskCompact{After: 45 * time.Minute, MinTokens: 60_000}
	if ids, err := s.CompactAsks(rule); err != nil || len(ids) != 0 {
		t.Fatalf("fresh asks compacted: %v %v", ids, err)
	}
	later := clock.Add(time.Hour)
	s.o.Env.Now = func() time.Time { return later }
	ids, err := s.CompactAsks(rule)
	if err != nil || len(ids) != 1 || len(sent) != 1 || sent[0] != (mission.AskSession{Account: "acct", Pid: 7}) {
		t.Fatalf("ids %v err %v sent %+v", ids, err, sent)
	}
}
