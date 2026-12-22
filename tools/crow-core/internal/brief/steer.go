package brief

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

// Files of the steer channel in a mission dir (item_495). bin/crow-run-guard --steer reads
// and marks the same files while a run works: keep both sides in step.
const (
	SteerFile = "steer.jsonl" // one {at, text} line per owner note, append only
	SteerRead = "steer.read"  // how many lines a run has been shown
	SteerLock = "steer.lock"  // flock held while notes are shown and marked
)

// Steer is one owner note for a running mission. A run sees it once.
type Steer struct {
	At   string `json:"at"`
	Text string `json:"text"`
	Read bool   `json:"read"`
}

// AppendSteer adds a note to the mission dir.
func AppendSteer(dir, at, text string) error {
	b, err := json.Marshal(map[string]string{"at": at, "text": text})
	if err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(dir, SteerFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(append(b, '\n'))
	return errors.Join(err, f.Close())
}

// ReadSteer reads every steer note of a mission dir, oldest first.
func ReadSteer(dir string) ([]Steer, error) {
	b, err := os.ReadFile(filepath.Join(dir, SteerFile))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c, err := os.ReadFile(filepath.Join(dir, SteerRead))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	read, _ := strconv.Atoi(strings.TrimSpace(string(c))) // missing or damaged: nothing read yet
	var out []Steer
	lines := strings.Split(string(b), "\n")
	for i, l := range lines[:len(lines)-1] { // text after the last newline is a line still being written
		var s Steer
		if err := json.Unmarshal([]byte(l), &s); err != nil {
			s = Steer{Text: l} // a damaged line shows as it is and never blocks a round
		}
		s.Read = i < read
		out = append(out, s)
	}
	return out, nil
}

// MarkSteer records that a run has been shown the first n notes.
func MarkSteer(dir string, n int) error {
	tmp := filepath.Join(dir, "."+SteerRead+".tmp")
	if err := os.WriteFile(tmp, []byte(strconv.Itoa(n)+"\n"), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(dir, SteerRead))
}

// LockSteer waits for the steer lock of a mission dir and returns its release.
func LockSteer(dir string) (func(), error) {
	f, err := os.OpenFile(filepath.Join(dir, SteerLock), os.O_CREATE|os.O_RDWR|syscall.O_CLOEXEC, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil
}

// SteerSection is the Owner steer section with the unread notes, or empty when there are none.
func SteerSection(notes []Steer) string {
	var b strings.Builder
	for _, s := range notes {
		if !s.Read {
			fmt.Fprintf(&b, "- %s %s\n", s.At, s.Text)
		}
	}
	if b.Len() == 0 {
		return ""
	}
	return "## Owner steer\nThe owner steers the mission with these new notes. Follow them first.\n" + b.String() + "\n"
}
