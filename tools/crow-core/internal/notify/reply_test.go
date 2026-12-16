package notify

import (
	"encoding/json"
	"testing"

	"crow-core/contract"
)

func row(mod func(*contract.InboxItem)) contract.InboxItem {
	it := contract.InboxItem{ID: "m1/v2/plan", Mission: "m1", Type: "approval", Source: "plan",
		Version: 2, Ask: "Build the inbox filters?", Verbs: []string{"go", "dig", "no"}, State: "open"}
	if mod != nil {
		mod(&it)
	}
	return it
}

func TestReplyOfSafeRow(t *testing.T) {
	r := ReplyOf(row(nil), "personal", "")
	if r.Hard || len(r.Verbs) != 1 || r.Verbs[0] != "go" || r.Version != 2 || r.Mission != "m1" || r.Item != "m1/v2/plan" {
		t.Fatalf("got %+v", r)
	}
}

func TestReplyOfHardRows(t *testing.T) {
	cases := map[string]struct {
		it    contract.InboxItem
		scope string
		text  string
	}{
		"work approval": {row(nil), "work", ""},
		"push in ask":   {row(func(i *contract.InboxItem) { i.Ask = "Push the branch to origin?" }), "personal", ""},
		"mail in text":  {row(nil), "personal", "Send the mail to Alex"},
		"teams in text": {row(nil), "personal", "post on Teams"},
		"MR in ask":     {row(func(i *contract.InboxItem) { i.Ask = "Open the MR?" }), "personal", ""},
		"prod in ask":   {row(func(i *contract.InboxItem) { i.Ask = "Deploy to prod" }), "personal", ""},
		"ask source":    {row(func(i *contract.InboxItem) { i.Source = "ask"; i.Mission = "" }), "personal", ""},
		"signal source": {row(func(i *contract.InboxItem) { i.Source = "signal" }), "personal", ""},
		"answered":      {row(func(i *contract.InboxItem) { i.State = "answered" }), "personal", ""},
		"no reply verb": {row(func(i *contract.InboxItem) { i.Verbs = []string{"pick", "dig"} }), "personal", ""},
		"no version":    {row(func(i *contract.InboxItem) { i.Version = 0 }), "personal", ""},
		"unknown scope": {row(nil), "", ""},
	}
	for name, c := range cases {
		r := ReplyOf(c.it, c.scope, c.text)
		if !r.Hard || r.Verbs != nil {
			t.Errorf("%s: want hard with no verbs, got %+v", name, r)
		}
	}
}

func TestReplyOfWorkQuestionIsSafe(t *testing.T) {
	it := row(func(i *contract.InboxItem) {
		i.Type, i.Source, i.Ask, i.Verbs = "choice", "questions", "Which fixture set?", []string{"answer"}
	})
	if r := ReplyOf(it, "work", ""); r.Hard || len(r.Verbs) != 1 {
		t.Fatalf("got %+v", r)
	}
}

func TestReplyOfWordsAreWhole(t *testing.T) {
	it := row(func(i *contract.InboxItem) { i.Ask = "Print the interim report and pick a promotion" })
	if r := ReplyOf(it, "personal", ""); r.Hard {
		t.Fatalf("partial words must not match: %+v", r)
	}
}

func TestReplyJSONMatchesServiceWorker(t *testing.T) {
	b, _ := json.Marshal(ReplyOf(row(nil), "personal", ""))
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	for _, k := range []string{"item", "mission", "version", "verbs", "hard"} {
		if _, ok := m[k]; !ok {
			t.Errorf("payload misses %q: %s", k, b)
		}
	}
	if m["hard"] != false {
		t.Errorf("hard must be an explicit false: %s", b)
	}
}
