package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/autopilot"
	"crow-core/internal/config"
	"crow-core/internal/queuelog"
)

// The collector reads every record of a home: ledger, dispatch rows, landings, asks, waits, queue.
func TestQueueInputsReadEveryRecord(t *testing.T) { // item_532 AC1
	home := t.TempDir()
	write := func(rel, body string) {
		p := filepath.Join(home, "local", "state", rel)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("runs.jsonl", `{"run_id":"r1","project":"demo","label":"tonight-item-1","started_at":"2026-12-22T01:00:00+00:00","branch":"main","kind":"build","logics_ref":"item_1"}
{"run_id":"r1","work":{"cwd":"/w/a","branch":"mission/a"}}
{"run_id":"r1","end_sha":"abc"}
{"run_id":"r2","project":"demo","label":"item-2-autopilot","started_at":"2026-12-22T01:10:00+00:00"}
{"run_id":"old","project":"demo","label":"x","started_at":"2026-11-01T01:00:00+00:00"}
`)
	write("autopilot/decisions.jsonl", `{"ts":"2026-12-22T01:10:00Z","project":"demo","ref":"item_2","run_id":"r2","reason":"ready","source":"audit"}`+"\n")
	write("autopilot/landings.jsonl", `{"ts":"2026-12-22T02:30:00Z","run_id":"r1","project":"demo","branch":"mission/a","state":"landed"}
{"ts":"2026-12-22T02:40:00Z","run_id":"branch:demo:mission/a","project":"demo","branch":"mission/a","state":"landed"}`+"\n")
	write("autopilot/parked.json", `{"demo/item_3":{"project":"demo","ref":"item_3","gate":"prep","state":"asked","ask":"ask-1","asked":"2026-12-22T02:00:00Z"},"demo/item_4":{"project":"demo","ref":"item_4","gate":"prep","state":"running"}}`)
	write("autopilot/waits.json", `{"ts":"2026-12-22T02:00:00Z","items":[{"project":"demo","ref":"item_5","why":"all 3 run slots are busy"}]}`)
	pilot := autopilot.NewStore(home)
	if err := pilot.Set("demo", true); err != nil { // waits only count where autopilot is on
		t.Fatal(err)
	}
	var dispatch map[string]any
	if err := json.Unmarshal([]byte(`{"agents":[{"run_id":"r2"}],"finished":[{"run_id":"r1","status":"done","duration_s":600,"ended_at":"2026-12-22T02:00:00+00:00","cost_usd":1.5}]}`), &dispatch); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 22, 3, 0, 0, 0, time.UTC)
	in, err := queueInputs(home, func() (map[string]any, error) { return dispatch, nil }, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(in.Runs) != 2 || in.Runs[0].CostUSD == nil || *in.Runs[0].CostUSD != 1.5 || in.Runs[0].Seconds != 600 || in.Runs[1].Status != "running" || !in.Runs[1].Auto {
		t.Fatalf("runs = %+v", in.Runs)
	}
	rows, err := queuelog.NewStore(filepath.Join(home, "local", "state"), "").Collect(in, now)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, r := range rows {
		got = append(got, r.Action+" "+r.Ref+" "+r.Source)
	}
	want := "start item_1 tonight,start item_2 audit,end item_1 tonight,park item_3 autopilot,land item_1 tonight,land item_1 tonight,skip item_5 autopilot"
	if strings.Join(got, ",") != want {
		t.Errorf("rows = %s\nwant   %s", strings.Join(got, ","), want)
	}
	if err := pilot.Set("demo", false); err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	cfg := config.Config{Home: home}
	if err := queueReportCmd(cfg, autopilot.Deps{}, []string{"--since", "2026-12-22T00:00:00Z", "--until", "2026-12-22T04:00:00Z"}, &b); err != nil || !strings.Contains(b.String(), "1 run, 2 landed, 1 waiting for you, 0 failed, $1.50.") {
		t.Errorf("report: %v\n%s", err, b.String())
	}
}

func TestWeekUsageReadsTheWindow(t *testing.T) {
	p := filepath.Join(t.TempDir(), "s.jsonl")
	if err := os.WriteFile(p, []byte(`{"t":10,"a":"main","wk":90}
{"t":100,"a":"main","wk":80}
{"t":200,"a":"main","wk":60}
{"t":900,"a":"main","wk":10}
`), 0o644); err != nil {
		t.Fatal(err)
	}
	got := weekUsage(p, time.Unix(50, 0), time.Unix(300, 0))
	if len(got) != 1 || got[0].WeekBefore != 80 || got[0].WeekAfter != 60 {
		t.Errorf("usage = %+v", got)
	}
}
