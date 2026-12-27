package queue

import (
	"errors"
	"slices"
	"testing"
	"time"
)

func ptr(s string) *string { return &s }

// batchStore holds one daily start, then two tonight starts and one AFK job.
func batchStore(t *testing.T, now time.Time) (Store, []string) {
	t.Helper()
	s := NewStore(t.TempDir() + "/local/state")
	add := func(n New) string {
		t.Helper()
		e, err := s.Add(n, now)
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	a := add(New{Project: "demo", Ref: "item_1", When: Tonight})
	add(New{Project: "demo", Prompt: "checks", When: Daily, At: "09:00"})
	b := add(New{Project: "demo", Prompt: "tidy the docs", When: Tonight})
	if err := s.update(func(all []Entry) ([]Entry, error) {
		return append(all, Entry{ID: "job:x", Type: TypeJob, By: Manual, When: Tonight, Job: "job-x.md"}), nil
	}); err != nil {
		t.Fatal(err)
	}
	return s, []string{a, b, "job:x"}
}

func batchIDs(t *testing.T, s Store) []string {
	t.Helper()
	b, err := s.Batch()
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, e := range b {
		ids = append(ids, e.ID)
	}
	return ids
}

func TestBatchReorder(t *testing.T) {
	now := time.Date(2026, 11, 10, 14, 0, 0, 0, time.UTC)
	s, ids := batchStore(t, now)
	want := []string{ids[2], ids[1], ids[0]}
	if err := s.Reorder(want); err != nil {
		t.Fatal(err)
	}
	if got := batchIDs(t, s); !slices.Equal(got, want) {
		t.Fatalf("order %v, want %v", got, want)
	}
	if all, _ := s.read(); all[1].When != Daily {
		t.Errorf("the daily start moved: %+v", all)
	}
	for _, bad := range [][]string{ids[:2], {ids[0], ids[0], ids[1]}, {ids[0], ids[1], "nope"}} {
		if err := s.Reorder(bad); !errors.Is(err, ErrBatchChanged) {
			t.Errorf("%v: %v", bad, err)
		}
	}
	auto, err := s.Add(New{Project: "demo", Ref: "item_2", When: Tonight, By: Auto}, now)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Reorder(append([]string{auto.ID}, want...)); !errors.Is(err, ErrBatchOrder) {
		t.Errorf("auto first: %v", err)
	}
	if err := s.Reorder(append(want, auto.ID)); err != nil {
		t.Errorf("auto last: %v", err)
	}
}

func TestBatchEdit(t *testing.T) {
	s, ids := batchStore(t, time.Date(2026, 11, 10, 14, 0, 0, 0, time.UTC))
	e, err := s.Edit(ids[1], Edit{Prompt: ptr("sort the docs"), Account: ptr("main")})
	if err != nil || e.Prompt != "sort the docs" || e.Title != "sort the docs" || e.Account != "main" {
		t.Fatalf("edit: %+v %v", e, err)
	}
	if e, err = s.Edit(ids[0], Edit{Title: ptr("first job")}); err != nil || e.Title != "first job" || e.Ref != "item_1" {
		t.Fatalf("title: %+v %v", e, err)
	}
	for id, c := range map[string]struct {
		edit Edit
		want error
	}{
		ids[0]: {Edit{Prompt: ptr("x")}, ErrRefPrompt},
		ids[1]: {Edit{Prompt: ptr(" ")}, ErrEmptyPrompt},
		ids[2]: {Edit{Title: ptr("x")}, ErrNotStart},
		"nope": {Edit{Title: ptr("x")}, ErrNotFound},
	} {
		if _, err := s.Edit(id, c.edit); !errors.Is(err, c.want) {
			t.Errorf("%s: %v, want %v", id, err, c.want)
		}
	}
}

// A started batch leaves on the next tick, in its order; the daily start and the job stay.
func TestBatchStart(t *testing.T) {
	now := time.Date(2026, 11, 10, 14, 0, 0, 0, time.UTC)
	s, ids := batchStore(t, now)
	var got []string
	d := func(st Entry, _, ctx string) (string, error) {
		got = append(got, st.ID+" "+ctx)
		return "run", nil
	}
	if _, err := Tick(s, now, "/hub", d); err != nil || len(got) != 0 {
		t.Fatalf("before the start: %v %v", got, err)
	}
	if _, err := s.StartBatch("25:00", now); !errors.Is(err, ErrClock) {
		t.Errorf("bad clock: %v", err)
	}
	if out, err := s.StartBatch("15:30", now); err != nil || len(out) != 2 {
		t.Fatalf("start at: %v %v", out, err)
	}
	b, _ := s.Batch()
	if at := BatchStart(b); !at.Equal(now.Add(90 * time.Minute)) {
		t.Errorf("starts at %v", at)
	}
	if err := s.Reorder([]string{ids[1], ids[0], ids[2]}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.StartBatch("", now); err != nil {
		t.Fatal(err)
	}
	if _, err := Tick(s, now, "/hub", d); err != nil {
		t.Fatal(err)
	}
	if want := []string{ids[1] + " afk", ids[0] + " afk"}; !slices.Equal(got, want) {
		t.Errorf("handed over %v, want %v", got, want)
	}
	if left := batchIDs(t, s); !slices.Equal(left, ids[2:]) {
		t.Errorf("left %v", left)
	}
	if _, err := s.StartBatch("", now); !errors.Is(err, ErrBatchEmpty) {
		t.Errorf("only a job left: %v", err)
	}
}

// An edit made while a refused dispatch runs is kept with the refusal.
func TestEditDuringADispatchIsKept(t *testing.T) {
	now := time.Date(2026, 11, 10, 14, 0, 0, 0, time.UTC)
	s, ids := batchStore(t, now)
	if _, err := s.StartBatch("", now); err != nil {
		t.Fatal(err)
	}
	if _, err := Tick(s, now, "/hub", func(st Entry, _, _ string) (string, error) {
		if st.ID == ids[1] {
			if _, err := s.Edit(st.ID, Edit{Prompt: ptr("new words")}); err != nil {
				t.Fatal(err)
			}
		}
		return "", errors.New("no room")
	}); err != nil {
		t.Fatal(err)
	}
	b, _ := s.Batch()
	if b[1].Prompt != "new words" || b[1].LastError != "no room" {
		t.Errorf("entry %+v", b[1])
	}
}
