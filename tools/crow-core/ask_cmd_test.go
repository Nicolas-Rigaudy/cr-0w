package main

import "testing"

func TestParseAskSession(t *testing.T) {
	s, err := parseAskSession("acct:4242")
	if err != nil || s.Account != "acct" || s.Pid != 4242 {
		t.Fatalf("%+v %v", s, err)
	}
	for _, bad := range []string{"acct", ":12", "acct:", "acct:x", "acct:0"} {
		if _, err := parseAskSession(bad); err == nil {
			t.Errorf("%q: want an error", bad)
		}
	}
}
