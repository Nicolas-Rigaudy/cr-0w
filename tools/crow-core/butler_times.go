package main

// The butler's times (item_540): one JSON line per owner message in local/state/butler/times.jsonl
// and one line in the core log. The file rotates to times.jsonl.1 like the state log. No message text: the transcript has it, under conv and seq.

import (
	"encoding/json"
	"fmt"
	"log"
	"os"

	"crow-core/internal/butler"
	"crow-core/internal/ops"
)

// butlerTimes writes each timing with the model and effort that answered it.
func butlerTimes(path, model, effort string) func(butler.Timing) {
	return func(t butler.Timing) {
		log.Print(timingLine(t))
		b, err := json.Marshal(struct {
			butler.Timing
			Model  string `json:"model"`
			Effort string `json:"effort,omitempty"` // empty: the account's default
		}{t, model, effort})
		if err == nil {
			err = ops.Rotate(path, 0)
		}
		if err == nil {
			err = appendLine(path, b)
		}
		if err != nil {
			log.Printf("butler times: %v", err)
		}
	}
}

func appendLine(path string, b []byte) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(append(b, '\n'))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

// timingLine is the core log line of one owner message.
func timingLine(t butler.Timing) string {
	sec := func(ms int64) string {
		if ms == 0 {
			return "none"
		}
		return fmt.Sprintf("%.1fs", float64(ms)/1000)
	}
	line := fmt.Sprintf("butler %s #%d %s: first line %s, full answer %s, %d calls", t.Conv, t.Seq, t.End, sec(t.FirstMS), sec(t.FullMS), t.Tools)
	if t.HandMS > 0 {
		line += ", handed over " + sec(t.HandMS)
	}
	return line
}
