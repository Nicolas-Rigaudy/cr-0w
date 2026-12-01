package project

import (
	"encoding/json"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"crow-core/contract"
	"crow-core/internal/eventlog"
	"crow-core/internal/testfix"
)

func fold(t *testing.T, mission string, kinds Kinds) View {
	t.Helper()
	recs, err := eventlog.Read(eventlog.Path(testfix.MissionsRoot(t), mission), 0)
	if err != nil {
		t.Fatal(err)
	}
	var v View
	for _, r := range recs {
		if err := Apply(&v, r.Event, kinds); err != nil {
			t.Fatal(err)
		}
	}
	return v
}

func records[T any](t *testing.T, name string) []T {
	t.Helper()
	var out []T
	if err := json.Unmarshal(testfix.Read(t, filepath.Join(testfix.Records, name)), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func asJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// eventFields is what an inbox row takes from the events; item_134 fills the rest.
type eventFields struct {
	ID, Mission, Kind, Project, Type, Source, File, State, Created string
	Version                                                        int
	Verbs                                                          []string
	Answered                                                       *string
}

func fields(it contract.InboxItem) eventFields {
	return eventFields{it.ID, it.Mission, it.Kind, it.Project, it.Type, it.Source, it.File, it.State, it.Created, it.Version, it.Verbs, it.Answered}
}

func TestResearchFixtureGivesTheRecords(t *testing.T) {
	v := fold(t, "20261109-research-android-push-options", nil)
	want := records[contract.Mission](t, "missions.json")[0]
	if got, w := asJSON(t, v.Mission), asJSON(t, want); got != w {
		t.Errorf("mission\n got %s\nwant %s", got, w)
	}
	if got, w := asJSON(t, v.Mission.Runs[0]), asJSON(t, records[contract.Run](t, "runs.json")[0]); got != w {
		t.Errorf("run\n got %s\nwant %s", got, w)
	}
	inbox := records[contract.InboxItem](t, "inbox.json")[:2]
	if len(v.Inbox) != len(inbox) {
		t.Fatalf("%d inbox rows, want %d", len(v.Inbox), len(inbox))
	}
	for i := range inbox {
		if got, w := fields(v.Inbox[i]), fields(inbox[i]); !reflect.DeepEqual(got, w) {
			t.Errorf("inbox row %d\n got %+v\nwant %+v", i, got, w)
		}
	}
}

func TestBuildFixtureTakesKindDefaults(t *testing.T) {
	v := fold(t, "20261109-build-item-095", KindDirs(testfix.KindsDir, ""))
	m := v.Mission
	if !reflect.DeepEqual(m.Gates, []string{"plan", "report"}) {
		t.Errorf("gates %v, want the build kind's [plan report]", m.Gates)
	}
	if m.State != "done" || m.Version != 3 || len(m.Runs) != 3 {
		t.Errorf("state %s version %d runs %d, want done 3 3", m.State, m.Version, len(m.Runs))
	}
	if m.Validation == nil || *m.Validation != "2026-11-09T11:02:02+01:00" {
		t.Errorf("validation %v", m.Validation)
	}
	rows := map[string]contract.InboxItem{}
	for _, it := range v.Inbox {
		rows[it.ID] = it
	}
	id := "20261109-build-item-095"
	if it, ok := rows[id+"/v2"]; !ok || it.Type != "approval" || it.State != "answered" {
		t.Errorf("v2: %+v", it)
	}
	if it, ok := rows[id+"/v3"]; !ok || it.Type != "review" || it.State != "answered" {
		t.Errorf("v3: %+v", it)
	}
	// v1 needs input: a row the owner answers in words (the fixture digs), never validates.
	if it, ok := rows[id+"/v1"]; !ok || it.Type != "needs-input" || it.State != "answered" || slices.Contains(it.Verbs, "go") {
		t.Errorf("v1: %+v", it)
	}
}

func TestApplyRefusesBrokenSequences(t *testing.T) {
	ev := func(typ, data string) contract.Event {
		return contract.Event{TS: "2026-11-09T14:00:00+01:00", Mission: "20261109-research-x", Type: typ, Actor: "core", Data: json.RawMessage(data)}
	}
	created := ev("created", `{"kind":"research","batch":null}`)
	for name, seq := range map[string][]contract.Event{
		"no created first": {ev("state", `{"from":"preflight","to":"queued"}`)},
		"created twice":    {created, created},
		"wrong from":       {created, ev("state", `{"from":"running","to":"done"}`)},
		"unknown run end":  {created, ev("run_end", `{"run":"aaaa1111","cause":"done","exit":0}`)},
		"illegal move":     {created, ev("state", `{"from":"preflight","to":"running"}`)},
	} {
		var v View
		var err error
		for _, e := range seq {
			if err = Apply(&v, e, nil); err != nil {
				break
			}
		}
		if err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestIllegalMoveNamesTheCurrentState(t *testing.T) {
	var v View
	for _, e := range []contract.Event{
		{TS: "2026-11-09T14:00:00+01:00", Mission: "20261109-research-x", Type: "created", Actor: "core", Data: json.RawMessage(`{"kind":"research","batch":null}`)},
		{TS: "2026-11-09T14:00:00+01:00", Mission: "20261109-research-x", Type: "state", Actor: "core", Data: json.RawMessage(`{"from":"preflight","to":"done"}`)},
	} {
		if err := Apply(&v, e, nil); err != nil {
			if !strings.Contains(err.Error(), "illegal move preflight -> done (from preflight") {
				t.Errorf("error = %v", err)
			}
			return
		}
	}
	t.Error("preflight -> done accepted")
}

// item_290: the last incident's detail stays on the record until a move to queued.
func TestIncidentDetailStaysUntilRequeued(t *testing.T) {
	ev := func(typ, data string) contract.Event {
		return contract.Event{TS: "2026-11-25T14:17:43+01:00", Mission: "20261125-plan-x", Type: typ, Actor: "core", Data: json.RawMessage(data)}
	}
	var v View
	for _, e := range []contract.Event{
		ev("created", `{"kind":"plan","batch":null,"gates":[],"autonomy":"auto","budget":{"budget_usd":1,"resumes":1,"time_min":1}}`),
		ev("state", `{"from":"preflight","to":"queued"}`),
		ev("state", `{"from":"queued","to":"running"}`),
		ev("incident", `{"cause":"no_version_file","detail":"plan.v2.md: v2 responses miss q1, q2, q3"}`),
		ev("state", `{"from":"running","to":"failed","reason":"no version file"}`),
	} {
		if err := Apply(&v, e, nil); err != nil {
			t.Fatal(err)
		}
	}
	if got := v.Mission.Incident; got != "plan.v2.md: v2 responses miss q1, q2, q3" {
		t.Errorf("incident = %q", got)
	}
	if err := Apply(&v, ev("state", `{"from":"failed","to":"queued"}`), nil); err != nil {
		t.Fatal(err)
	}
	if v.Mission.Incident != "" {
		t.Errorf("incident %q kept after the retry", v.Mission.Incident)
	}
}
