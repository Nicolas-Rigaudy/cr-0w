package main

import (
	"errors"
	"testing"

	"crow-core/internal/mission"
	"crow-core/internal/queue"
)

func TestStartRefusal(t *testing.T) {
	for code, final := range map[string]bool{"cwd_busy": false, "too_many_runs": false, "no_allowed_account": false, "unlanded_work": true, "bad_cwd": true} {
		if err := startRefusal(&mission.DispatchError{Code: code, Message: "why"}); errors.Is(err, queue.ErrFinal) != final {
			t.Errorf("%s: %v", code, err)
		}
	}
	if startRefusal(nil) != nil || errors.Is(startRefusal(errors.New("exit 1")), queue.ErrFinal) {
		t.Error("an error without a code is final")
	}
}
