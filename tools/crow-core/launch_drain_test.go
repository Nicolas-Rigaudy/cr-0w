package main

import (
	"context"
	"sync/atomic"
	"testing"
)

func TestLaunchDrainSkipsWhileOneRuns(t *testing.T) {
	var calls atomic.Int32
	release := make(chan struct{})
	d := &launchDrain{
		run: func(context.Context) ([]byte, error) {
			calls.Add(1)
			<-release
			return []byte(`{"ok":true,"ran":[]}`), nil
		},
		logf: func(string, ...any) {},
	}
	first := d.kick()
	<-d.kick() // busy: returns at once
	close(release)
	<-first
	<-d.kick()
	if n := calls.Load(); n != 2 {
		t.Fatalf("drain ran %d times, want 2", n)
	}
}
