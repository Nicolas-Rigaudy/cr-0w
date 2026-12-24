package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/config"
)

var startsFor = flag.Duration("starts", 0, "TestScriptStarts: count script starts for this long (75s)")

// scriptCost is the wall and CPU seconds of one real run, measured 2026-12-24 with scripts/script-cost.py
// and scripts/script-starts.py on the live core.
var scriptCost = map[string][2]float64{
	"crow-prompt json": {0.10, 0.10}, "crow-sessions list": {0.51, 0.50}, "crow-runs json": {3.13, 5.40},
	"crow-children json": {0.37, 0.37}, "crow-accounts json": {0.41, 0.41}, "crow-accounts plan": {0.71, 0.71},
	"crow-accounts slots": {0.24, 0.24}, "crow-usage --json": {3.46, 4.34}, "crow-today json": {2.16, 0.21},
	"crow-mrs json": {24.36, 4.08}, "crow-checks json": {0.15, 0.15}, "crow-registry json": {1.35, 1.98},
	"crow-portfolio json": {3.15, 9.29}, "crow-ready json": {0.95, 4.57}, "crow-pending inbox": {0.18, 0.37},
	"crow-runs fit": {1.5, 1.49}, "crow-runs sweeps": {0.8, 0.84}, "crow-children drain": {0.1, 0.10}, "crow-supervise tick": {0.1, 0.11},
}

// TestScriptStarts counts the bin/ scripts core's own loops start, on a scratch home with stub scripts
// that take the measured time: `go test -run TestScriptStarts -v -starts 75s .`
// The tick runs every 30 s here, a quarter of its real period: its starts are divided by 4.
func TestScriptStarts(t *testing.T) {
	if *startsFor == 0 {
		t.Skip("a measurement: pass -starts 75s")
	}
	t.Setenv("CROW_TICK_INTERVAL", "30s")
	for _, k := range []string{"CROW_CDX_PROFILES", "CDX_PROFILES"} {
		t.Setenv(k, "")
	}
	cdx := t.TempDir()
	t.Setenv("CDX_HOME", cdx)
	t.Setenv("HOME", cdx)
	t.Run("loops", func(t *testing.T) {
		for _, name := range []string{"idle", "open"} {
			t.Run(name, func(t *testing.T) {
				t.Parallel()
				measureStarts(t, name == "open")
			})
		}
	})
}

// warmup covers the first tick pass (30 s) and the scripts it starts.
const warmup = 40 * time.Second

func measureStarts(t *testing.T, open bool) {
	env, root := liveEnv(t)
	if !open { // no mission under way
		ms, err := env.List()
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range ms {
			if m.State == "running" || m.State == "queued" {
				if err := os.RemoveAll(filepath.Join(root, m.ID)); err != nil {
					t.Fatal(err)
				}
			}
		}
		if _, err := env.Store.Rebuild(); err != nil {
			t.Fatal(err)
		}
	}
	home, engine := t.TempDir(), t.TempDir()
	log := filepath.Join(engine, "starts.log")
	agents := `[]`
	if open {
		agents = `[{"kind":"run","state":"working","run_id":"r1","pid":1,"project":"demo"}]`
	}
	bodies := map[string]string{
		"crow-runs json":     `{"agents":` + agents + `,"finished":[],"slots":{"busy":0,"max":2}}`,
		"crow-registry json": `{"projects":[{"name":"demo","path":"` + home + `","scope":"personal"}]}`,
		"crow-prompt json":   `{"prompts":{}}`, "crow-accounts slots": `{"max":2}`, "crow-pending inbox": `[]`,
	}
	if err := os.MkdirAll(filepath.Join(engine, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	cases := map[string]string{}
	for k, c := range scriptCost {
		name, arg, _ := strings.Cut(k, " ")
		body := bodies[k]
		if body == "" {
			body = "{}"
		}
		cases[name] += fmt.Sprintf("%s) sleep %.2f; echo '%s';;\n", arg, c[0], body)
	}
	for name, c := range cases {
		sh := fmt.Sprintf("#!/bin/sh\necho \"$(date +%%s) %s $1\" >> '%s'\ncase \"$1\" in\n%sesac\n", name, log, c)
		if err := os.WriteFile(filepath.Join(engine, "bin", name), []byte(sh), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	ledger := filepath.Join(home, "local", "state", api.RunsLedger)
	if err := os.MkdirAll(filepath.Dir(ledger), 0o755); err != nil {
		t.Fatal(err)
	}
	touch := func() { _ = os.WriteFile(ledger, []byte(fmt.Sprintf("{\"n\":%d}\n", time.Now().UnixNano())), 0o644) }
	touch()
	if err := autopilot.NewStore(home).Set("demo", true); err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{Home: home, Engine: engine, AskCompact: config.DefaultAskCompact, Serve: config.Serve{TTL: maps.Clone(config.DefaultTTL)}}
	env.Followups, env.SettleFollowup = followups(engine, func() bool { return !open })
	srv := api.New(api.Options{Env: env, Home: home, Engine: engine, StateDir: filepath.Join(home, "local", "state"),
		Sources: sources(cfg), MaxRuns: runSlots(engine, time.Now), Push: pushSender(cfg, t.TempDir()), Logf: t.Logf})
	begun := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), *startsFor)
	defer cancel()
	go srv.Run(ctx)
	go srv.PushOwner(ctx, 5*time.Second)
	quiet := func(string, ...any) {}
	startTicker(ctx, srv, env, cfg, nil, nil, newLoopWatchRun(home, srv.SessionName, func(string) {}, quiet),
		newProgressRun(home, env, srv.DispatchRows, func(string, string) {}, quiet),
		newKindWatchRun(home, env, srv.KindCard, quiet), newAwayRun(home, engine, nil, srv.RecentRuns))
	if open {
		l, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		hs := &http.Server{Handler: srv.Handler(true)}
		go hs.Serve(l)
		defer hs.Close()
		req, _ := http.NewRequestWithContext(ctx, "GET", "http://"+l.Addr().String()+"/api/stream", nil)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		go io.Copy(io.Discard, res.Body)
		go func() { // a run event every 20 s
			for ctx.Err() == nil {
				time.Sleep(20 * time.Second)
				touch()
			}
		}()
	}
	<-ctx.Done()
	b, _ := os.ReadFile(log)
	n, late := map[string]float64{}, 0
	for _, l := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		at, k, _ := strings.Cut(l, " ")
		n[k]++
		if sec, _ := strconv.ParseInt(at, 10, 64); sec > begun.Add(warmup).Unix() {
			late++
		}
	}
	t.Logf("open=%v: %d starts in the %s after the first pass", open, late, *startsFor-warmup)
	if !open && late > 0 {
		t.Errorf("idle core started %d scripts", late)
	}
	tick := []string{"crow-runs fit", "crow-runs sweeps", "crow-children drain", "crow-supervise tick", "crow-ready json", "crow-accounts slots"}
	var total, cpu float64
	for _, k := range slices.Sorted(maps.Keys(n)) {
		h := n[k] * 3600 / startsFor.Seconds()
		if slices.Contains(tick, k) {
			h /= 4
		}
		total, cpu = total+h, cpu+h*scriptCost[k][1]
		t.Logf("%-22s %3.0f starts %6.0f/h %7.0f cpu s/h", k, n[k], h, h*scriptCost[k][1])
	}
	t.Logf("open=%v: %.0f starts/h, %.0f cpu s/h", open, total, cpu)
}
