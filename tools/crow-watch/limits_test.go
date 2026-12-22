package main

import (
	"strings"
	"testing"
)

func TestOffLimitsAccount(t *testing.T) {
	no, left := false, 80
	u := &usage{Limits: []limit{{Account: "locked", Remaining5hPct: &left, InPolicy: &no}, {Account: "main", Remaining5hPct: &left}}}
	if c := u.current(); c == nil || c.Account != "main" {
		t.Fatalf("current %+v", c)
	}
	var text []string
	for _, l := range u.limitLines(100) {
		s := ""
		for _, g := range l {
			s += g.text
		}
		text = append(text, s)
	}
	all := strings.Join(text, "\n")
	if strings.Count(all, "off limits") != 1 || strings.Count(all, "80%") != 2 {
		t.Fatalf("limits:\n%s", all)
	}
	u.Limits = u.Limits[:1]
	if u.current() != nil {
		t.Fatal("an off-limits account became the current one")
	}
}
