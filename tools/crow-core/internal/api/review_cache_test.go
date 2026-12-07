package api

import (
	"encoding/json"
	"reflect"
	"testing"
)

func callArgs(calls []scriptCall) [][]string {
	out := [][]string{}
	for _, c := range calls {
		out = append(out, c.Args)
	}
	return out
}

// cacheServer answers crow-mrs show with a forge part that counts its reads, and lists
// grp/demo !12 in the mrs section with the head *head.
func cacheServer(t *testing.T, head *string) (*Server, *[]scriptCall, *int) {
	t.Helper()
	reads := 0
	s, calls, _ := liveServer(t, func(c scriptCall) ([]byte, error) {
		switch {
		case c.Name == "crow-mrs" && c.Args[len(c.Args)-1] == "--forge":
			reads++
			b, _ := json.Marshal(map[string]any{"files": []any{}, "threads": []any{}, "history": []any{}, "read": reads})
			return b, nil
		case c.Name == "crow-mrs":
			return []byte(`{"findings":[],"review":null,"apply":null,"findings_file":"","end":null}`), nil
		}
		return []byte("posted\n"), nil
	})
	s.ext["mrs"].src.Fetch = func() (any, error) {
		return map[string]any{"mrs": []any{
			map[string]any{"repo": "grp/demo", "number": float64(12), "head": *head, "updated": "2026-12-07T10:00:00Z"},
		}}, nil
	}
	s.Refresh("mrs")
	return s, calls, &reads
}

func openReview(t *testing.T, s *Server) float64 {
	t.Helper()
	w := do(t, s, call{path: "/api/reviews?repo=grp/demo&number=12"})
	var got map[string]any
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil {
		t.Fatalf("show: status %d %s", w.Code, w.Body)
	}
	n, _ := got["read"].(float64)
	return n
}

// A second open of an unchanged MR reads only the local part.
func TestReviewCacheHit(t *testing.T) {
	head := "aaa"
	s, calls, reads := cacheServer(t, &head)
	if openReview(t, s) != 1 || openReview(t, s) != 1 || *reads != 1 {
		t.Fatalf("forge reads %d", *reads)
	}
	want := [][]string{{"show", "grp/demo", "12", "--forge"}, {"show", "grp/demo", "12", "--local"}, {"show", "grp/demo", "12", "--local"}}
	if got := callArgs(*calls); !reflect.DeepEqual(got, want) {
		t.Errorf("calls %v", got)
	}
}

// A new head in the mrs section reads the forge again.
func TestReviewCacheMissOnHeadChange(t *testing.T) {
	head := "aaa"
	s, _, reads := cacheServer(t, &head)
	openReview(t, s)
	head = "bbb"
	s.Refresh("mrs")
	if openReview(t, s) != 2 || openReview(t, s) != 2 || *reads != 2 {
		t.Fatalf("forge reads %d", *reads)
	}
}

// An act drops the MR's forge part, whatever its result; the other MRs keep theirs.
func TestReviewCacheInvalidateOnAct(t *testing.T) {
	head := "aaa"
	s, _, reads := cacheServer(t, &head)
	openReview(t, s)
	s.forge.put("grp/other!3", "k", 0, map[string]any{})
	w := do(t, s, post("/api/reviews/act", `{"repo":"grp/demo","number":12,"id":"post-f1","hash":"0a1b2c3d4e5f"}`))
	if w.Code != 200 {
		t.Fatalf("act: status %d %s", w.Code, w.Body)
	}
	if openReview(t, s) != 2 || *reads != 2 {
		t.Fatalf("forge reads after act %d", *reads)
	}
	if _, _, ok := s.forge.get("grp/other!3", "k"); !ok {
		t.Error("act dropped another MR")
	}
}

// A read that started before a drop is not stored.
func TestReviewCacheDropBeatsReadInFlight(t *testing.T) {
	var c forgeCache
	_, gen, _ := c.get("grp/demo!12", "k")
	c.drop("grp/demo!12")
	c.put("grp/demo!12", "k", gen, map[string]any{})
	if _, _, ok := c.get("grp/demo!12", "k"); ok {
		t.Error("stale read stored after drop")
	}
}

// An MR the mrs section does not list is never cached.
func TestReviewCacheSkipsUnlistedMR(t *testing.T) {
	head := ""
	s, _, reads := cacheServer(t, &head)
	s.ext["mrs"].src.Fetch = func() (any, error) { return map[string]any{"mrs": []any{}}, nil }
	s.Refresh("mrs")
	openReview(t, s)
	openReview(t, s)
	if *reads != 2 {
		t.Errorf("forge reads %d", *reads)
	}
}
