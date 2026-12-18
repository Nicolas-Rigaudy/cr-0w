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
	var sent []string
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")
	s.o.Script = func(_ []string, name string, args ...string) ([]byte, error) {
		if name != "crow-screen" || len(args) != 5 || args[0] != "keys" || args[1] != "--pid" {
			t.Errorf("script %s %v", name, args)
			return nil, nil
		}
		var keys []map[string]string
		if err := json.Unmarshal([]byte(args[4]), &keys); err != nil || len(keys) != 2 ||
			!strings.HasPrefix(keys[0]["text"], "/compact ") || keys[1]["key"] != "Enter" {
			t.Errorf("keys %s", args[4])
		}
		// The keystrokes run outside the server lock.
		if !s.mu.TryLock() {
			t.Error("send ran under the server lock")
		} else {
			s.mu.Unlock()
		}
		sent = append(sent, args[2])
		return []byte(`{"ok":true,"code":0,"message":"sent"}` + "\n"), nil
	}
	s.ext["dispatch"].src.Fetch = func() (any, error) {
		var v any
		return v, json.Unmarshal([]byte(`{"slots":{"busy":2,"max":2},"agents":[
			{"pid":"900","account":"acct","launcher_pid":7,"state":"idle","last_activity_s":1800,"cache":{"hot":true,"context_tokens":95000}},
			{"pid":"901","account":"acct","launcher_pid":8,"state":"idle","last_activity_s":1800,"cache":{"hot":true,"context_tokens":20000}},
			{"pid":"903","account":"acct","launcher_pid":9,"state":"waiting","state_reason":"idle_prompt","last_activity_s":1800,"prompt":{"kind":"permission"},"cache":{"hot":true,"context_tokens":150000}},
			{"pid":"904","account":"acct","launcher_pid":10,"state":"idle","last_activity_s":60,"cache":{"hot":true,"context_tokens":150000}},
			{"pid":"902","account":"other","launcher_pid":7,"state":"working","cache":{"hot":true,"context_tokens":200000}}]}`), &v)
	}
	s.Refresh("dispatch")
	for _, pid := range []int{7, 8, 9, 10} {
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
	if err != nil || len(ids) != 1 || len(sent) != 1 || sent[0] != "900" {
		t.Fatalf("ids %v err %v sent %+v", ids, err, sent)
	}
}
