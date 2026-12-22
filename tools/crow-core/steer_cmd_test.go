package main

import (
	"io"
	"testing"

	"crow-core/internal/mission"
)

func TestSteerCmdNeedsAnIDAndAText(t *testing.T) {
	for _, args := range [][]string{nil, {"id"}, {"id", "--json"}} {
		if err := steerCmd(mission.Env{}, args, io.Discard); err == nil {
			t.Errorf("%v: want a usage error", args)
		}
	}
}
